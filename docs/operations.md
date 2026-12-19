# OpenFit operations

Both editions build from the same source. The Offline Android edition (`org.openfit.offline`) offers an optional practice workout on first launch and stores entries on the device. The self-hosted edition provides accounts and encrypted sync on the web and through the Android APK (`org.openfit.prototype`). Android can install both editions side by side, with separate local data.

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

## Sign the Google Play bundle

Run these commands from the repository root with the Android tools in [Run locally](#run-locally) installed. Set `OPENFIT_PLAY_KEYSTORE` to the absolute path of your Play upload keystore and `OPENFIT_PLAY_ALIAS` to its key alias. Set `OPENFIT_PLAY_STORE_PASS_FILE` and `OPENFIT_PLAY_KEY_PASS_FILE` to the absolute paths of password files outside the repository. The bundle signer reads passwords via the `file:` prefix. [Publish for Google Play with .NET MAUI](https://learn.microsoft.com/dotnet/maui/android/deployment/publish-cli?view=net-maui-10.0#build-and-sign-your-app)

```powershell
npm ci
npm run build:android:offline
dotnet publish android/OpenFit.Android.csproj -c Release -f net10.0-android `
  '-p:OpenFitEdition=Offline' '-p:AndroidKeyStore=true' `
  "-p:AndroidSigningKeyStore=$env:OPENFIT_PLAY_KEYSTORE" `
  "-p:AndroidSigningKeyAlias=$env:OPENFIT_PLAY_ALIAS" `
  "-p:AndroidSigningStorePass=file:$env:OPENFIT_PLAY_STORE_PASS_FILE" `
  "-p:AndroidSigningKeyPass=file:$env:OPENFIT_PLAY_KEY_PASS_FILE"
```

Upload `org.openfit.offline-Signed.aab` from `android/bin/Offline/Release/net10.0-android/` to Play Console. Keep the package ID for updates and increase `ApplicationVersion` for each published bundle. [Play App Signing](https://developer.android.com/studio/publish/app-signing)

## Test updates

Browser data belongs to the origin (scheme, host and port). The service worker downloads the new build in the background and activates it once all tabs using the old build close. Android keeps local data during updates installed with the same signing key. The self-hosted web and Android builds continue to read the existing version 1 local queue.

For the automated tests, build `client/dist` and a debug APK from the previous commit in a separate checkout. Build both current versions in the current checkout using the [local setup](#run-locally). Use a dedicated test emulator. If it already has the newer debug app installed, the test can install the older APK with `adb install -r -d` to set up the baseline. The update itself uses `adb install -r`.

```powershell
$env:OPENFIT_TEST_BASELINE_WEB = 'C:/path/to/previous/client/dist'
npm test -- tests/browser-upgrade.spec.ts

$env:OPENFIT_TEST_BASELINE_APK = 'C:/path/to/previous-Signed.apk'
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
npm test -- tests/android-weight-prototype.spec.ts
```

## Run locally

Use .NET 10 and Node.js 24. For either Android edition, install the .NET MAUI Android workload, Android SDK 36 and JDK 21. Use an emulator or USB-connected device with USB debugging enabled and a current WebView.

### Self-hosted web and Android

The local server uses PostgreSQL 17. Run these commands in PowerShell with Docker Compose installed.

```powershell
npm ci
npm run build
docker compose up -d
$keyFile = 'openfit-keys.local.json'
if (-not (Test-Path -LiteralPath $keyFile)) {
    node server/opaque-worker.mjs --setup | Set-Content -LiteralPath $keyFile
}
$keys = Get-Content -Raw -LiteralPath $keyFile | ConvertFrom-Json
$env:OPENFIT_PAKE_SETUP = $keys.serverSetup
$env:OPENFIT_LOOKUP_KEY = $keys.lookupKey
dotnet run --project server/OpenFit.Api.csproj --no-launch-profile -- --urls http://127.0.0.1:5080
```

Open [the web app](http://127.0.0.1:5080). Keep the key file with your local data so the API can reopen existing accounts.

With the API running, build and install the self-hosted Android APK from a second terminal.

```powershell
npm run build:android
dotnet build android/OpenFit.Android.csproj
adb reverse tcp:5080 tcp:5080
adb install -r android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk
```

### Offline Android

Build and install the debug APK on its own. Launch it in airplane mode, save a measurement, then close and reopen the app to check that the entry is still there.

```powershell
npm ci
npm run build:android:offline
dotnet build android/OpenFit.Android.csproj -p:OpenFitEdition=Offline
adb install -r android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk
```

## Test locally

### Self-hosted tests

With PostgreSQL running, create the test database once, then run the Playwright suite.

```powershell
docker compose exec -T db createdb -U openfit openfit_test
npm run build
npx playwright install chromium
npm test
```

To include the Android tests, set `OPENFIT_EMULATOR_SERIAL` to the emulator ID shown by `adb devices`.

### Offline tests

Build the Offline web assets and run the Playwright checks without starting PostgreSQL or the API.

```powershell
npm run build:android:offline
npx playwright install chromium
npx playwright test --config tests/offline.playwright.config.ts
```

For the Android first-launch check, also build the Offline debug APK and set `OPENFIT_EMULATOR_SERIAL` to a test emulator that has no Offline installation.
