# OpenFit

OpenFit tracks body weight and strength training on Android and the web.

**Training** opens the scheduled workout or lets you train without a plan. Tap **Log body weight** for a quick measurement. Use **Plans & exercises** to organize training days and **Progress** to review workouts and measurements.

An active workout opens at the same exercise and set, including partially typed values, even after a restart. The encrypted draft stays on the device. Select **Finish** to end the session. Completed sets remain in your history. In the self-hosted edition, unlock the same account to resume.

## Features

- **Plan your training.** Search 12 training plans and 3 CrossFit benchmark workouts. Filter plans by days per week, then preview the schedule and exercises before choosing. Change the plan or start date in Settings.
- **Customize each day.** Reorder exercises, set targets for sets, reps and rest, or build your own training days. On a planned rest day, preview the next workout or train without shifting the schedule.
- **Find exercises.** Browse 222 exercises and activities by illustrated muscle group, search by name or muscle, or add your own exercises and assign their target muscles.
- **Log sets.** Reuse a recorded weight or estimate a starting weight from your one-rep max, rep target, reps in reserve and equipment increments. Completed sets save automatically. Resume a workout or edit a saved set.
- **Review progress.** Track body weight and its rolling 7-day average. Chart your heaviest set, training volume or total reps by exercise. Edit past entries or export the selected chart and date range as a PNG.
- **Set your preferences.** Switch between kilograms and pounds or light and dark mode. Log measurements and workouts for today or a past date.
- **Work offline.** The offline Android edition needs no account or internet connection, even on first launch. The self-hosted edition supports offline logging, encrypted sync across devices, password changes in Settings and account recovery with a recovery code.

## Screenshots

The offline interface is shown at phone and desktop sizes with sample data.

### Choosing a plan and finding exercises

| Weekly plan preview | Muscle group filters |
| --- | --- |
| <img src="docs/screenshots/plan-preview.png" width="300" alt="Upper / Lower Split schedule with Monday’s five exercises expanded and rest days marked"> | <img src="docs/screenshots/muscle-groups.png" width="300" alt="Illustrated muscle groups with exercise counts and a search field"> |

### Starting and resuming a workout

| Training | Starting weight · Dark mode | Saved sets · Light mode |
| --- | --- | --- |
| <img src="docs/screenshots/training.png" width="270" alt="Upper Body A with a Start workout button and a shortcut to log body weight"> | <img src="docs/screenshots/android-dark.png" width="270" alt="First bench press set with a suggested 60 kg for 10 reps"> | <img src="docs/screenshots/android-light.png" width="270" alt="Two saved bench press sets and the option to reuse 60 kg for set three"> |

### Body weight over 30 days

![Light mode showing seven body weight measurements and a change of −0.3 kg](docs/screenshots/web-light.png)

![Dark mode showing the rolling 7-day average for the same measurements](docs/screenshots/web-dark.png)

The [illustrated interface review](output/pdf/openfit-designreview.pdf) documents earlier design changes.

## Build and deploy

- **Offline for Google Play** opens directly to tracking and keeps entries on the device. [Build the signed Android App Bundle](docs/operations.md#sign-the-google-play-bundle)
- **Self-hosted web and Android** use your server for accounts and encrypted sync. Build the web client with `npm ci` and `npm run build`. For Android, run `npm run build:android` and `dotnet build android/OpenFit.Android.csproj`. [Local setup](docs/operations.md#run-locally)
- **Deploy** on Linux with Docker Compose. Set `OPENFIT_HOSTNAME`, run `sh deploy/openfit.sh init` once, then `sh deploy/openfit.sh up`. [Server deployment](docs/operations.md#linux-server) · [Self-hosted APK signing](docs/operations.md#sign-the-android-apk)
