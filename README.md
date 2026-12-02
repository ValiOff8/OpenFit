# OpenFit

OpenFit tracks body weight and strength training on Android and the web.

## Features

- Track body weight with progress charts, a rolling 7-day average, and an editable history.
- Log weight and reps for each set and chart your progress by exercise.
- Group exercises into reusable training days that save completed sets automatically.
- Use the current time or log past measurements and workouts.
- Log offline, sync encrypted entries across devices, and recover access with a recovery code.

## Screenshots

### Android · Training days

| Light mode | Dark mode |
| --- | --- |
| <img src="docs/screenshots/android-light.png" width="300" alt="Android light mode showing a Lower Body training day with three Barbell Squat sets"> | <img src="docs/screenshots/android-dark.png" width="300" alt="Android dark mode showing a Lower Body training day with three Barbell Squat sets"> |

### Web · Body weight

![Web light mode showing a draft weight entry with a past date, a 30-day chart, and recent measurements](docs/screenshots/web-light.png)

![Web dark mode showing a draft weight entry with a past date, a 30-day chart, and recent measurements](docs/screenshots/web-dark.png)

## Build and deploy

- **Build** the web client with `npm ci` and `npm run build`. For Android, run `npm run build:android` and `dotnet build android/OpenFit.Android.csproj`. [Local setup](docs/operations.md#run-locally)
- **Deploy** on Linux with Docker Compose. Set `OPENFIT_HOSTNAME`, run `sh deploy/openfit.sh init` once, then `sh deploy/openfit.sh up`. [Deployment and APK signing](docs/operations.md)
