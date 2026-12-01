# Deploy and restore OpenFit

## Linux server

The server needs Docker with Compose and a DNS name that points to it. Caddy uses TCP ports 80 and 443 to obtain and renew the TLS certificate. Account for any existing reverse proxy already using those ports. The supplied Compose configuration exposes only Caddy. The API trusts forwarded client addresses from the configured Caddy host on the Docker network. If the subnet overlaps an existing network, adjust `OPENFIT_PROXY_SUBNET`, `OPENFIT_PROXY_RANGE` and `OPENFIT_PROXY_IP` together. Choose a static proxy IP inside the subnet and outside the dynamic address range. [Automatic HTTPS in Caddy](https://caddyserver.com/docs/automatic-https) · [Trusted proxies in ASP.NET Core](https://learn.microsoft.com/aspnet/core/host-and-deploy/proxy-load-balancer)

Copy the release source to the server. You can export a local commit with `git archive`. Run these commands in the extracted directory.

```sh
export OPENFIT_HOSTNAME=fit.example.org
export OPENFIT_STATE_DIR="$HOME/.local/state/openfit"
sh deploy/openfit.sh init
sh deploy/openfit.sh up
curl --fail "https://$OPENFIT_HOSTNAME/api/health"
```

Run `init` once to create the PostgreSQL password, the OPAQUE setup and the HMAC key for account lookups. Keep the state directory between releases. Before an update, create a backup, then run `up` with the new source and the same `OPENFIT_STATE_DIR`, hostname and Compose project name. The API starts after its database migrations finish in a transaction. If a migration fails, the transaction preserves the previous data and schema version.

## Back up and restore

```sh
mkdir -p "$HOME/openfit-backups"
sh deploy/openfit.sh backup "$HOME/openfit-backups/openfit-$(date -u +%Y%m%dT%H%M%SZ).tar"
```

The archive contains a consistent PostgreSQL dump, the matching `server.env` and checksums. The dump captures changes synced by the time it was taken. The archive is unencrypted and contains server secrets. Copy it to encrypted, access-controlled storage separate from the server. Restore the OPAQUE setup and HMAC key from the same backup as the database. [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)

Restore on a fresh host or in a separate Compose project with its own state directory. For a drill on the same host, use a different hostname or port and an unused proxy subnet. `restore` starts only PostgreSQL, verifies the archive and restores it into an empty database. `up` then starts the API and Caddy. During a real cutover, browsers and APKs can keep using the original HTTPS domain. Caddy on the new host obtains a certificate for that domain. [PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

```sh
export OPENFIT_HOSTNAME=fit.example.org
export OPENFIT_STATE_DIR="$HOME/.local/state/openfit-restored"
export COMPOSE_PROJECT_NAME=openfit-restored
sh deploy/openfit.sh restore /path/to/openfit-backup.tar
sh deploy/openfit.sh up
curl --fail "https://$OPENFIT_HOSTNAME/api/health"
```

To test recovery, use a test account to sync a weight measurement and a workout with multiple sets. After the restore, sign in through a fresh browser profile and check both histories. In another fresh profile, check account recovery with the saved code. Record the backup used, the test time and the result.

## Sign the Android APK

For updates, keep the same package ID (`org.openfit.prototype`), signing key and API domain. Increase `ApplicationVersion` for each published update. Back up the keystore and its password separately from the server. Use a local test key for emulator-only builds. Android blocks installing a release APK over an existing debug APK because their signatures differ. [Android app signing](https://developer.android.com/studio/publish/app-signing)

The PowerShell example uses `OPENFIT_RELEASE_KEYSTORE` (an absolute path), `OPENFIT_RELEASE_ALIAS`, `OPENFIT_RELEASE_STORE_PASS` and `OPENFIT_RELEASE_KEY_PASS`. Load the passwords into the environment from your local secret store.

```powershell
npm run build:android
dotnet publish android/OpenFit.Android.csproj -c Release -f net10.0-android `
  '-p:OpenFitApiOrigin=https://fit.example.org' '-p:AndroidKeyStore=true' `
  "-p:AndroidSigningKeyStore=$env:OPENFIT_RELEASE_KEYSTORE" `
  "-p:AndroidSigningKeyAlias=$env:OPENFIT_RELEASE_ALIAS" `
  '-p:AndroidSigningStorePass=env:OPENFIT_RELEASE_STORE_PASS' `
  '-p:AndroidSigningKeyPass=env:OPENFIT_RELEASE_KEY_PASS'
```

Run `apksigner verify --print-certs` on the `*-Signed.apk` in `android/bin/Release/net10.0-android/publish/`. Install an update over the existing installation to keep its app data. [Publish a MAUI app from the command line](https://learn.microsoft.com/dotnet/maui/android/deployment/publish-cli?view=net-maui-10.0)

## Test updates

Browser data belongs to the origin (scheme, host and port). The service worker downloads the new build in the background and activates it once all tabs using the old build close. Android keeps local data during updates installed with the same signing key. The encrypted format is still version 1 and both builds can read the existing local queue.

For the automated tests, build `client/dist` and a debug APK from the previous commit in a separate checkout. Build both current versions in the current checkout as described in the README. Use a dedicated test emulator. If it already has the newer debug app installed, the test can install the older APK with `adb install -r -d` to set up the baseline. The update itself uses `adb install -r`.

```powershell
$env:OPENFIT_TEST_BASELINE_WEB = 'C:/path/to/previous/client/dist'
npm test -- tests/browser-upgrade.spec.ts

$env:OPENFIT_TEST_BASELINE_APK = 'C:/path/to/previous-Signed.apk'
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
npm test -- tests/android-weight-prototype.spec.ts
```
