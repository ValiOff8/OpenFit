#!/bin/sh
set -eu
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
usage() { fail 'Usage: sh deploy/openfit.sh init | up | backup <new.tar> | restore <backup.tar>'; }
case "${1:-}" in
  init|up) [ "$#" -eq 1 ] || usage ;;
  backup|restore) [ "$#" -eq 2 ] || usage ;;
  *) usage ;;
esac

deploy=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
state=${OPENFIT_STATE_DIR:-"$deploy/../.openfit.local"}
mkdir -p -- "$state"
state=$(CDPATH= cd -- "$state" && pwd)
env_file="$state/server.env"
export COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-openfit}
unset OPENFIT_PAKE_SETUP OPENFIT_LOOKUP_KEY POSTGRES_PASSWORD

compose() { docker compose -f "$deploy/compose.yaml" --env-file "$env_file" "$@"; }
check_secrets() {
  [ -f "$1" ] &&
    [ "$(grep -Ec '^(OPENFIT_PAKE_SETUP=[a-zA-Z0-9_+/=-]+|OPENFIT_LOOKUP_KEY=[a-zA-Z0-9+/]{43}=|POSTGRES_PASSWORD=[a-f0-9]{64})$' "$1")" -eq 3 ] &&
    [ "$(wc -l < "$1")" -eq 3 ] &&
    grep -q '^OPENFIT_PAKE_SETUP=' "$1" && grep -q '^OPENFIT_LOOKUP_KEY=' "$1" && grep -q '^POSTGRES_PASSWORD=' "$1" ||
    fail 'OpenFit server.env is missing or invalid.'
}

lock="$state/.lock"
mkdir -- "$lock" || fail "OpenFit operations are locked in $state."
work=''
cleanup() {
  if [ -n "$work" ]; then
    rm -f -- "$work/server.env" "$work/database.dump" "$work/SHA256SUMS" "$work/expected" "$work/backup.tar"
    rmdir -- "$work"
  fi
  rmdir -- "$lock"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
case "$1" in
  init)
    [ ! -e "$env_file" ] || fail 'OpenFit is already initialized.'
    volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" --filter label=com.docker.compose.volume=db)
    [ -z "$volumes" ] || fail 'An OpenFit database volume already exists. Recover server.env instead of creating new keys.'
    work=$(mktemp -d "$state/.init.XXXXXXXX")
    touch "$work/server.env"
    (env_file="$work/server.env"; compose build api)
    docker run --rm --network none --entrypoint node "${COMPOSE_PROJECT_NAME}-api" opaque-worker.mjs --setup-env > "$work/server.env"
    check_secrets "$work/server.env"
    mv -- "$work/server.env" "$env_file"
    ;;
  up)
    check_secrets "$env_file"
    : "${OPENFIT_HOSTNAME:?Set OPENFIT_HOSTNAME to the HTTPS hostname.}"
    compose up -d --build --wait --wait-timeout 90
    ;;
  backup)
    check_secrets "$env_file"
    [ ! -e "$2" ] || fail 'The backup file already exists.'
    destination=$(CDPATH= cd -- "$(dirname -- "$2")" && pwd)/$(basename -- "$2")
    work=$(mktemp -d "$(dirname -- "$destination")/.openfit-backup.XXXXXXXX")
    cp -- "$env_file" "$work/server.env"
    compose exec -T db pg_dump -U openfit -d openfit -Fc --no-owner --no-acl > "$work/database.dump"
    (cd -- "$work"; sha256sum server.env database.dump > SHA256SUMS; tar -cf backup.tar server.env database.dump SHA256SUMS)
    ln -- "$work/backup.tar" "$destination"
    ;;
  restore)
    work=$(mktemp -d "$state/.restore.XXXXXXXX")
    for member in server.env database.dump SHA256SUMS; do
      tar -xOf "$2" -- "$member" > "$work/$member"
    done
    (cd -- "$work"; sha256sum server.env database.dump > expected && cmp -s SHA256SUMS expected) ||
      fail 'The backup checksum does not match.'
    check_secrets "$work/server.env"
    if [ -e "$env_file" ]; then
      cmp -s -- "$env_file" "$work/server.env" || fail 'The target already has different server secrets.'
    else
      (env_file="$work/server.env"; services=$(compose ps --all --services); [ -z "$services" ]) || fail 'Use an unused Compose project for restoration.'
      cp -- "$work/server.env" "$env_file"
    fi
    services=$(compose ps --all --services)
    [ -z "$services" ] || [ "$services" = db ] || fail 'Restore requires an isolated Compose project with only PostgreSQL.'
    compose up -d --wait --wait-timeout 90 db
    empty=$(compose exec -T db psql -X -U openfit -d openfit -Atv ON_ERROR_STOP=1 -c \
      "SELECT NOT EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')")
    [ "$empty" = t ] || fail 'Restore requires an empty target database.'
    compose exec -T db pg_restore -U openfit -d openfit --single-transaction --no-owner --no-acl < "$work/database.dump"
    ;;
esac
