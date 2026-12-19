# OpenFit

OpenFit tracks strength training, body weight and calories on Android. It works offline from the first launch and keeps your entries encrypted on your device. No account is required.

## First workout

Choose **Take a quick tour** to try a sample training day or pick an exercise by muscle group. Practise logging a set, finishing the exercise and reviewing the workout summary. Practice sets stay out of your history and backups.

OpenFit remembers your place in the tour on this device. If you restart the app, the example weights and reps reset. A real workout in progress always takes priority.

Choose **Skip for now** to start training straight away. You can return to the tour under **Settings → General → Replay tutorial**.

## Features

- Choose from 12 training plans, customise your training days or train without a plan.
- Browse 222 exercises and activities by muscle group, or add your own.
- Log sets, reps and weights with starting weight suggestions. Resume an unfinished workout at the same set.
- Track body weight and BMI with a rolling 7-day average.
- Log calories under **Progress → Calories** using a meal group and an optional comment. Set your daily limit and the start of your tracking day in **Settings → General**.
- See training volume, reps, sets and your heaviest lifts over time. Export charts as PNGs.
- In **Settings → General**, use **Export JSON** to save your history, plans, current workout and settings in one readable file. **Import JSON** previews the file before you confirm replacement of your current data.

## Screenshots

The screenshots show the offline app in mobile and desktop browser viewports with sample data.

### Training

| Workout overview | Selected exercise |
| :---: | :---: |
| [<img src="docs/screenshots/training-workout.png" width="280" alt="Upper Body A workout with Seated Cable Row finished and four exercises to choose from">](docs/screenshots/training-workout.png) | [<img src="docs/screenshots/android-dark.png" width="280" alt="Flat Barbell Bench Press with 57.5 kg and 8 reps entered for the first set">](docs/screenshots/android-dark.png) |

### Plans and training days

| Selected plan | Choose a day | Edit a day |
| :---: | :---: | :---: |
| [<img src="docs/screenshots/plan-preview.png" width="250" alt="Upper / Lower Split selected, showing four training days and three rest days">](docs/screenshots/plan-preview.png) | [<img src="docs/screenshots/training.png" width="250" alt="Four training days to choose from, with Upper Body A scheduled for Monday">](docs/screenshots/training.png) | [<img src="docs/screenshots/edit-training-day.png" width="250" alt="Monday’s day editor with the bench press target set to four sets of eight reps">](docs/screenshots/edit-training-day.png) |

### Progress

| Body weight and BMI | Training statistics |
| :---: | :---: |
| [<img src="docs/screenshots/progress-bodyweight.png" width="280" alt="Bodyweight page showing 73.9 kg, a BMI of 23.3 and the 30-day weight trend">](docs/screenshots/progress-bodyweight.png) | [<img src="docs/screenshots/progress-training.png" width="280" alt="Overall training statistics for six training days, with volume, reps, sets and a daily volume chart">](docs/screenshots/progress-training.png) |

### Web view

| Light mode | Dark mode |
| :---: | :---: |
| [<img src="docs/screenshots/web-light.png" width="395" alt="Desktop Bodyweight page in light mode with seven weight measurements over 30 days">](docs/screenshots/web-light.png) | [<img src="docs/screenshots/web-dark.png" width="395" alt="Desktop Bodyweight page in dark mode showing the rolling 7-day average">](docs/screenshots/web-dark.png) |

## Self-hosting

Run the web edition on your own Linux server with Docker Compose. [Deployment guide](docs/operations.md#linux-server) · [Local setup](docs/operations.md#self-hosted-web-and-android)

## Build and deploy

Build the offline debug APK and install it on a connected Android device or emulator. Run these commands from the repository root.

```sh
npm ci
npm run build:android:offline
dotnet build android/OpenFit.Android.csproj -p:OpenFitEdition=Offline
adb install -r android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk
```

## License and third-party components

OpenFit is available under the [MIT License](LICENSE), copyright (c) 2026 ValiOff8.

See [third-party components and notices](THIRD-PARTY-NOTICES.md) for dependencies, their licenses and external content sources.
