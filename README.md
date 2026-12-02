# OpenFit

OpenFit tracks body weight and training on Android and in the browser. Both apps show charts and entry histories, encrypt entries locally and sync with the same API. A recovery code restores access to your history on a new device.

Use **Dark mode** in the header to switch the appearance. Each browser profile remembers its own choice. On Android, the choice is saved in the app's settings and survives offline restarts and APK updates. When updating from an older version, the app imports the previous choice if it is still available.

In the **weight chart**, switch between individual measurements and the rolling **7-day average**. **30 days** and **90 days** show the period ending at the latest measurement. **All time** shows the full history. The chart reports the change from the first to the latest displayed value. Tap a point or use the arrow keys to select it. Hollow points include pending changes.

Use **History** to edit or delete any measurement. The sync status shows pending changes, conflicts and the last sync since unlocking the app. You can log or edit measurements when the connection is unavailable. Deletions sync the next time the app connects.

Under **Training**, you can create and rename exercises. Select an exercise and log up to 30 sets with weight and repetitions in each workout. Enter 0 kg for sets without added weight. The set history lists every set. For the selected exercise, switch between the heaviest set, training volume, total reps and number of sets per workout. Training volume adds up the weight multiplied by repetitions for each set. You can edit workouts or delete them after confirming.

Under **Training days**, choose **New training day**, give it a name such as **Legday** and select existing exercises. When you open that day to train, use the exercise selector or arrows to switch exercises. Enter weight and reps in the last row to reveal the next set. Long set lists scroll within the editor. Complete sets save automatically on your device after a short pause, including when you are offline. All exercises use the workout date and time at the top. You can leave an exercise blank to skip it. Choose **New workout** when you want to start another session. Below the input, **Completed exercises** shows how often you have trained each exercise in the selected day, including workouts logged under **Training** or another training day. Each saved workout counts once per exercise, regardless of its number of sets. Choose **History** next to an exercise to view its workout dates, weights and repetitions. The history stays closed until you open it. You can also view charts and edit or delete workouts under **Training**. Use **Edit day** to rename the template, change its exercises or delete it. Earlier workouts stay in your history.

You can create and edit training days, exercises and workouts offline. If two devices change the same item, OpenFit shows the server version next to the local one. You can use the server version or save your changes as a new version.

## Run locally

You need .NET 10, Node.js 24 and PostgreSQL 17 (for example, through Docker Compose). Building and running the Android app also requires the .NET MAUI Android workload, Android SDK 36, JDK 21 and a device with a current version of Android System WebView.

Run these commands in PowerShell from the repository root.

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

Open the web app at [127.0.0.1:5080](http://127.0.0.1:5080). Git ignores the key file. Keep it with your local data so the API can reopen the same accounts after a restart. The default database connection matches the local Compose setup. Set `ConnectionStrings__OpenFit` to use a different database.

With the API running, connect an Android device with USB debugging enabled or start an emulator. Run these commands in a second terminal.

```powershell
npm run build:android
dotnet build android/OpenFit.Android.csproj
adb reverse tcp:5080 tcp:5080
adb install -r android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk
```

Set `-p:AndroidSdkDirectory=…` and `-p:JavaSdkDirectory=…` if the Android build needs explicit SDK paths. ADB reverse forwarding connects the debug app to the API on your computer. For a release build, set the API's HTTPS origin with `-p:OpenFitApiOrigin=https://…`.

The API allows 100 account requests per minute per directly connected IP by default. Change this limit with `OpenFit__Auth__RequestsPerMinute`. The endpoints that initiate registration, sign-in or recovery also limit each username and operation to 12 requests per minute. Requests above these limits receive HTTP 429. The API deletes expired sessions at startup and every 15 minutes thereafter. For public deployments, configure an appropriate limit at the reverse proxy or configure the API to trust forwarded client addresses from the proxy. The API's default IP limit uses the address of its immediate connection. [ASP.NET Core rate limiting](https://learn.microsoft.com/aspnet/core/performance/rate-limit?view=aspnetcore-10.0)

## Test the full flow

1. Create an account in the Android app, save the recovery code and log a weight measurement.
2. Sign in through the browser and open the measurement in the history.
3. Remove forwarding with `adb reverse --remove tcp:5080`. Stop the app with `adb shell am force-stop org.openfit.prototype`, reopen it and unlock it with the same password. Edit the measurement while the status reads **Offline**. Force the app to restart again and check that the edit is still marked **Pending**. Restore forwarding with `adb reverse tcp:5080 tcp:5080` and check the change in the browser.
4. Choose **Recover account** in a fresh browser profile. Enter the original code and set a new password. Save the new code and confirm. Check that the history reappears and that earlier sessions lose server access.

The browser and acceptance tests use separate browser profiles and a test database. Create the database once, build the web app and run the tests.

```powershell
docker compose exec -T db createdb -U openfit openfit_test
npm run build
npx playwright install chromium
npm test
```

Set `OPENFIT_TEST_BROWSER=chrome` to use an existing Chrome installation. The tests generate accounts with random usernames.

To run the tests that use both a browser and an Android emulator, build the debug APK first. Select the emulator's serial number from `adb devices` and run the tests in PowerShell.

```powershell
$env:OPENFIT_EMULATOR_SERIAL = 'emulator-5554'
npm test -- tests/android-weight-prototype.spec.ts
```

If `adb` is outside your PATH, set `OPENFIT_TEST_ADB` to the executable's path. The test installs the APK and connects it to the test API through the emulator's port 5080. It disconnects that tunnel during the offline test and removes it during cleanup. Playwright controls the debug app's WebView and two separate desktop browser profiles. The browser suite also checks date filters, keyboard navigation in the chart, pending changes and saving during an active upload. [Playwright for Android](https://playwright.dev/docs/api/class-android)

The emulator training test creates an exercise and a workout offline, restarts the app, checks sync with Chrome in both directions and checks deletion confirmation. The [browser training test](tests/training.spec.ts) also checks the heaviest sets across workouts, encrypted transfers, exercise and workout conflicts, and offline deletion.

The training day tests log multiple exercises offline in one workout and verify the sets in the other client after reconnecting. The [browser tests](tests/training-days.spec.ts) also cover template conflicts and changes from another device while a workout is in progress.

To test Android DNS failures, build an APK for your HTTPS test deployment. Set `OPENFIT_TEST_HTTPS_ORIGIN`, `OPENFIT_TEST_HTTPS_APK` (the APK path), `OPENFIT_TEST_ACCOUNT` and `OPENFIT_TEST_PASSWORD` in the test environment. Use a test account with at least two exercises in a training day named **Legday**. With the emulator online, run `npm test -- --grep "unlocked workout"`. The test switches the emulator into airplane mode with the account open, checks automatic and manual sync, then reconnects and verifies one new workout for each of the first two exercises in a fresh browser profile.

## Operations and updates

The [operations guide](docs/operations.md) covers the Linux stack with HTTPS, backing up and restoring the database and server secrets, and signing the Android APK. PostgreSQL and the API are available on Docker networks. The API applies numbered database migrations when it starts.

The [browser](tests/browser-upgrade.spec.ts) and [Android](tests/android-weight-prototype.spec.ts) update tests verify that pending changes survive the switch from a previous build and sync afterward. The operations guide shows how to run them against a built copy of the previous release.

## Prototype architecture

The [prototype acceptance report](docs/prototype-acceptance.md) documents the checks, the OPAQUE configuration, the encrypted formats and the recovery flow.

- Android bundles the same Vue interface as the browser. MAUI connects it to the configured API. A browser service worker caches the app interface for offline startup and passes API requests through to the network. [MAUI HybridWebView](https://learn.microsoft.com/dotnet/maui/user-interface/controls/hybridwebview)
- Passwords and recovery codes use separate OPAQUE credentials with `@serenity-kit/opaque 1.1.0` and Argon2id (64 MiB, 3 iterations, parallelism of 1). The ASP.NET API calls the same library through a local Node process. Two keys derived with HKDF-SHA-256 independently wrap the random data key. A recovery code contains 256 bits of randomness. [RFC 9807](https://www.rfc-editor.org/rfc/rfc9807.html) · [OPAQUE library](https://github.com/serenity-kit/opaque)
- Entries and key envelopes use AES-256-GCM with a random 96-bit nonce. The `1.<nonce>.<ciphertext+tag>` format encodes the binary parts in Base64url. The entry's additional authenticated data includes the account and entry IDs. PostgreSQL can read technical metadata and stores the entry contents as ciphertext. The API looks up accounts by an HMAC of the normalized username.
- For offline startup, PBKDF2-SHA-256 with 600,000 iterations and a random local salt protects the local key envelope. Entries, deletions and pending changes remain in the local WebView or browser storage. Locking clears the unlocked state from memory. After an offline unlock, the app keeps the entered password in memory until it can sign in or the user locks the app. If the server rejects the sign-in, the user must enter the password again.
- Sync downloads the complete history. Stable change IDs prevent duplicate uploads. Base versions detect concurrent edits, and tombstones prevent silent recreation of deleted entries. The user can use the server version or save an update based on the displayed version. Changes to account credentials and session revocation run in one database transaction.
- The apps confirm local edits only after the IndexedDB transaction completes. Transactions use `strict` durability so confirmed edits survive an abrupt process stop. Opening an account migrates encrypted data from the earlier local store. [IndexedDB durability](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed)
- Training data uses the same keys and sync process. The authenticated label `openfit-v1:training:<account-uuid>:<entry-uuid>` binds the ciphertext to the account and entry. The ciphertext contains the exercise name, exercise association, timestamp, sets and record type. `/api/training` serves training data and `/api/entries` continues to serve body weight. Update the API first, then deploy the browser and Android builds.
- Training day templates use `/api/training-days` and the authenticated label `openfit-v1:training-day:<account-uuid>:<entry-uuid>`. Names and exercise lists are encrypted. The client queues each batch of automatic changes in one local transaction and syncs each workout using the existing training format. Earlier clients can still read these workouts.

The prototype requires a current WebView or browser. Local data belongs to a particular browser profile or Android installation. Previously saved local copies survive server-side session revocation. Both clients trust the application code they run. Review the operational and security setup before public deployment.
