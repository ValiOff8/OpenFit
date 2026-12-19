# Build and test OpenFit

## Run locally

Use Node.js 24 and .NET 10 with the MAUI Android workload, Android SDK 36 and JDK 21. Run the commands from the repository root. To install the app, connect a test device with USB debugging enabled or start an Android emulator with a current WebView.

```powershell
npm ci
npm run build
dotnet build android/OpenFit.Android.csproj -p:OpenFitEdition=Offline
adb install -r android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk
```

The Android project packages the offline frontend from `client/offline/dist`. Run `npm run build` after changing the frontend. The app stores encrypted entries on the device. Use **Settings → General → Export JSON** to make a readable backup before clearing app data or uninstalling.

## Test locally

Run the browser checks against the packaged frontend using a local Vite preview.

```powershell
npm run build
npx playwright install chromium
npm test
```

To use an installed Chrome browser, set `$env:OPENFIT_TEST_BROWSER = 'chrome'` before running the tests. For interactive development, run `npx vite --host 127.0.0.1`. The browser has its own local storage.

For Android checks, build the debug APK first. Use a dedicated test emulator without OpenFit installed. Set the serial shown by `adb devices` and run both checks in sequence.

```powershell
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
$env:OPENFIT_TRANSFER_EMULATOR_SERIAL = $env:OPENFIT_EMULATOR_SERIAL
npm test -- --workers 1 --grep "offline APK|Android saves and restores"
```

One test launches OpenFit in airplane mode, checks the installed permissions and verifies that entries survive a restart. The other exercises JSON export and import with the Android document picker. Both tests remove their test installation afterwards.

To check the packaged manifest directly, run this command with the Android SDK build tools on your path. The permission list must exclude `android.permission.INTERNET`.

```powershell
aapt2 dump permissions android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk
```

## Test an update

Before updating an existing installation, use **Export JSON** to keep a separate backup. The first launch upgrades the local IndexedDB database to version 2. It moves the encrypted entries into separate stores and retains the device key. If the upgrade fails, the transaction rolls back and **Retry opening local storage** starts it again. Earlier builds that request database version 1 cannot open the upgraded database.

Use the same package ID (`org.openfit.offline`) and signing key for both builds. Install the earlier APK, log a measurement and start a workout. Install the new APK with `adb install -r`. Check that the measurement and the unfinished workout are still available, then finish the workout and check the saved sets in **Progress → Training**.

## Sign the Google Play bundle

Run these commands from the repository root with the Android tools in [Run locally](#run-locally) installed. Set `OPENFIT_PLAY_KEYSTORE` to the absolute path of your Play upload keystore and `OPENFIT_PLAY_ALIAS` to its key alias. Set `OPENFIT_PLAY_STORE_PASS_FILE` and `OPENFIT_PLAY_KEY_PASS_FILE` to the absolute paths of password files outside the repository. The bundle signer reads passwords via the `file:` prefix. [Publish for Google Play with .NET MAUI](https://learn.microsoft.com/dotnet/maui/android/deployment/publish-cli?view=net-maui-10.0#build-and-sign-your-app)

```powershell
npm ci
npm run build
dotnet publish android/OpenFit.Android.csproj -c Release -f net10.0-android `
  '-p:OpenFitEdition=Offline' '-p:AndroidKeyStore=true' `
  "-p:AndroidSigningKeyStore=$env:OPENFIT_PLAY_KEYSTORE" `
  "-p:AndroidSigningKeyAlias=$env:OPENFIT_PLAY_ALIAS" `
  "-p:AndroidSigningStorePass=file:$env:OPENFIT_PLAY_STORE_PASS_FILE" `
  "-p:AndroidSigningKeyPass=file:$env:OPENFIT_PLAY_KEY_PASS_FILE"
```

Upload `org.openfit.offline-Signed.aab` from `android/bin/Offline/Release/net10.0-android/` to Play Console. Keep the package ID for updates and increase `ApplicationVersion` for each published bundle. [Play App Signing](https://developer.android.com/studio/publish/app-signing)
