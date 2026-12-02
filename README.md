# OpenFit

OpenFit tracks body weight and strength training on Android and the web.

## Features

- Track body weight with progress charts, a rolling 7-day average, and an editable history.
- Log weight and reps for each set and chart your progress by exercise.
- Search 222 exercises and activities by name or muscle group, browse the catalog or add your own.
- Use **Export PNG** on a weight or exercise chart to save the selected metric and date range.
- Choose from 12 training plans or 3 CrossFit benchmarks. Customize the suggested day or create your own, then save the exercise order, sets, reps and rest for each exercise. Completed sets save automatically.
- Use the current time or log past measurements and workouts.
- Log offline in both editions. The self-hosted edition also syncs encrypted entries across devices and supports account recovery with a recovery code.

## Screenshots

See the before-and-after workout screens and the weight and search changes in the [illustrated interface review](output/pdf/openfit-designreview.pdf).

### Android · Training days

| Light mode | Dark mode |
| --- | --- |
| <img src="docs/screenshots/android-light.png" width="300" alt="Sled Leg Press on Android with two saved sets and the third set ready to enter"> | <img src="docs/screenshots/android-dark.png" width="300" alt="The same training day in dark mode"> |

### Web · Body weight

![Web light mode showing a draft weight entry with a past date, a 30-day chart, and recent measurements](docs/screenshots/web-light.png)

![Web dark mode showing a draft weight entry with a past date, a 30-day chart, and recent measurements](docs/screenshots/web-dark.png)

## Build and deploy

- **Offline for Google Play** opens directly to tracking and keeps entries on the device. [Build the signed Android App Bundle](docs/operations.md#sign-the-google-play-bundle)
- **Self-hosted web and Android** use your server for accounts and encrypted sync. Build the web client with `npm ci` and `npm run build`. For Android, run `npm run build:android` and `dotnet build android/OpenFit.Android.csproj`. [Local setup](docs/operations.md#run-locally)
- **Deploy** on Linux with Docker Compose. Set `OPENFIT_HOSTNAME`, run `sh deploy/openfit.sh init` once, then `sh deploy/openfit.sh up`. [Server deployment](docs/operations.md#linux-server) · [Self-hosted APK signing](docs/operations.md#sign-the-android-apk)
