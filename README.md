# OpenFit

OpenFit is a body weight and strength training tracker for Android and the web. Both clients encrypt entries on your device and sync them when you’re online. A recovery code restores access to your history on a new device.

- **Body weight** shows measurements, a rolling 7-day average, and an editable history.
- **Training** logs weight and reps for each set and charts your progress by exercise.
- **Training days** group exercises into reusable routines and save complete sets automatically, even offline.

## Run locally

Use .NET 10, Node.js 24 and PostgreSQL 17. The commands below use PowerShell and Docker Compose.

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

For Android, use the .NET MAUI Android workload, Android SDK 36, JDK 21, and an emulator or USB-connected device with a current WebView. With the API running, use a second terminal.

```powershell
npm run build:android
dotnet build android/OpenFit.Android.csproj
adb reverse tcp:5080 tcp:5080
adb install -r android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk
```

## Test the full flow

With PostgreSQL running, create the test database once, then run the Playwright suite.

```powershell
docker compose exec -T db createdb -U openfit openfit_test
npm run build
npx playwright install chromium
npm test
```

To include the Android tests, set `OPENFIT_EMULATOR_SERIAL` to the emulator ID shown by `adb devices`.

See the [operations guide](docs/operations.md) for deployment, backups, APK signing and upgrade tests, and the [architecture and acceptance report](docs/prototype-acceptance.md) for encryption and recovery details.

## Screenshots

### Android · Training days

| Light mode | Dark mode |
| --- | --- |
| <img src="docs/screenshots/android-light.png" width="300" alt="Android light mode showing a Lower Body training day with three Barbell Squat sets"> | <img src="docs/screenshots/android-dark.png" width="300" alt="Android dark mode showing a Lower Body training day with three Barbell Squat sets"> |

### Web · Body weight

![Web light mode showing a 30-day weight chart and recent measurements](docs/screenshots/web-light.png)

![Web dark mode showing a 30-day weight chart and recent measurements](docs/screenshots/web-dark.png)
