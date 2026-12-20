# OpenFit

OpenFit tracks strength training, body weight and calories on Android. It works offline from the first launch and keeps your entries encrypted on your device. No account is required.

## Your first workout

1. **Plan** — Choose how often and where you train. Pick a suggested template, browse all plans, create your own or train without a plan. If your schedule varies, choose **I'm not sure yet**.
2. **Customise** — Tap a rest day to add training. Open a training day to rename it, change exercises and targets, or duplicate it. Choose **Looks good** when your draft is ready.
3. **Practice** — Try two sets each of two exercises. The rest timer starts after a set. If your plan has fewer than two exercises with reps, OpenFit supplies examples for practice. Try choosing a different workout for today, then use **Move day** to change the order in your draft. **Skip practice** takes you straight to the review.
4. **Finish** — Review the schedule and choose **Save my plan**, **Edit my plan**, **Choose another plan** or **Continue without a plan**. Only saving applies the draft and adds its new exercises to your library.

**Pause** keeps your encrypted draft on this device. Choose **Resume tutorial** in Training or Settings to pick up where you left off. Practice sets stay out of your history and backups. Example weights and reps reset after a restart. A real workout in progress always takes priority.

Choose **Skip for now** to start training straight away. To start over later, open **Settings → General → Replay tutorial**.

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

### Desktop preview

| Light mode | Dark mode |
| :---: | :---: |
| [<img src="docs/screenshots/web-light.png" width="395" alt="Desktop Bodyweight page in light mode with seven weight measurements over 30 days">](docs/screenshots/web-light.png) | [<img src="docs/screenshots/web-dark.png" width="395" alt="Desktop Bodyweight page in dark mode showing the rolling 7-day average">](docs/screenshots/web-dark.png) |

## Build and install

Build the offline debug APK and install it on a connected Android device or emulator. Run these commands from the repository root.

```sh
npm ci
npm run build
dotnet build android/OpenFit.Android.csproj -p:OpenFitEdition=Offline
adb install -r android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk
```

See the [build and test guide](docs/operations.md) for prerequisites, local checks and release signing.

## License and third-party components

OpenFit is available under the [MIT License](LICENSE), copyright (c) 2026 ValiOff8.

See [third-party components and notices](THIRD-PARTY-NOTICES.md) for dependencies, their licenses and external content sources.
