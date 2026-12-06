# OpenFit

OpenFit tracks body weight and strength training on Android and the web.

## Features

- **Start from Training.** See today’s exercises, set targets and suggested starting weights, start the scheduled workout or train without a plan. Tap **Log body weight** to record a measurement from the same screen.
- **Pick up where you left off.** After a restart, Training reopens the active exercise and set, even if you only entered the weight or reps. The encrypted draft stays on that device. In the self-hosted edition, unlock the same account to resume. Tap **Finish** to end the workout and keep completed sets in your history.
- **Plan your training.** In **Plans & exercises**, search 12 training plans and 3 CrossFit benchmark workouts. Filter plans by days per week, then preview the schedule and exercises before choosing. Change the plan or start date in Settings.
- **Customize each day.** Reorder exercises, set targets for sets, reps and rest, or build your own training days. On a planned rest day, preview the next workout or train without shifting the schedule.
- **Find exercises.** Browse 222 exercises and activities by illustrated muscle group, search by name or muscle, or add your own exercises and assign their target muscles.
- **Log sets.** For the first working set, tap **Last match** to reuse the latest working weight in your planned rep range or **Estimate** to use a weight based on your one-rep max. Check the rep target, reserve and equipment increment under **Calculation**. Only the weight is filled in. Enter the reps you completed and reuse the previous weight in later sets. Completed sets save automatically and remain editable.
- **Mark warm-ups.** Tap **Warm-up** on a set to log it separately. Only working sets count toward the plan, starting weights and progress charts. Older sets count as working sets until you mark them.
- **Open a finished workout.** On **Training**, tap **View sets** next to a workout on the selected date. Under **Progress → Overall**, the workout history includes all dates. Choose **Add or edit sets** to update that workout. Older records without a workout ID are grouped by exact timestamp where possible and shown as recorded.
- **Review your history.** In **Progress → Overall**, see training days, volume (weight × reps), reps and sets across all exercises for the selected period. Tap a total to chart it by day. Use **By exercise** to track your heaviest set or edit past workouts. **Body weight** includes a rolling 7-day average. Export any chart and date range as a PNG.
- **Set your preferences.** Switch between kilograms and pounds or light and dark mode. Log measurements and workouts for today or a past date.
- **Work offline.** The offline Android edition needs no account or internet connection, even on first launch. The self-hosted edition supports offline logging, encrypted sync across devices, password changes in Settings and account recovery with a recovery code.

## Screenshots

The training and workout screenshots show the OpenFit Offline 0.2.14 frontend in a mobile browser viewport. The plan and exercise browser screenshots were taken in an Android emulator running OpenFit Offline 0.2.13. The desktop screenshots show the same frontend in a browser. All screenshots use sample data.

### Training and quick weight entry

| Today’s workout | Log body weight |
| --- | --- |
| <img src="docs/screenshots/training.png" width="300" alt="Upper Body A with a 70 kg last match for bench press, a 45 kg estimate for cable rows and manual entry for pulldowns"> | <img src="docs/screenshots/log-weight.png" width="300" alt="Body weight entry open over the Training screen with 74.0 kg ready to save"> |

### Logging and resuming a workout

| Starting weight · Dark mode | Resumed set · Light mode |
| --- | --- |
| <img src="docs/screenshots/android-dark.png" width="300" alt="First bench press set with a 70 kg last match and a selected 75 kg estimate based on a 100 kg one-rep max"> | <img src="docs/screenshots/android-light.png" width="300" alt="After reopening OpenFit, the first bench press set is saved at 75 kg for 8 reps and set two shows 75 kg with reps left blank"> |

### Choosing a plan and finding exercises

| Weekly plan preview | Muscle group filters |
| --- | --- |
| <img src="docs/screenshots/plan-preview.png" width="300" alt="Upper / Lower Split schedule with Monday’s five exercises expanded and rest days marked"> | <img src="docs/screenshots/muscle-groups.png" width="300" alt="Illustrated muscle groups with exercise counts and a search field"> |

### Body weight over 30 days

![Light mode showing seven body weight measurements and a change of −0.3 kg](docs/screenshots/web-light.png)

![Dark mode showing the rolling 7-day average for the same measurements](docs/screenshots/web-dark.png)

The [illustrated interface review](output/pdf/openfit-designreview.pdf) documents earlier design changes.

## Build and deploy

- **Offline for Google Play** opens directly to tracking and keeps entries on the device. [Build the signed Android App Bundle](docs/operations.md#sign-the-google-play-bundle)
- **Self-hosted web and Android** use your server for accounts and encrypted sync. Build the web client with `npm ci` and `npm run build`. For Android, run `npm run build:android` and `dotnet build android/OpenFit.Android.csproj`. [Local setup](docs/operations.md#run-locally)
- **Deploy** on Linux with Docker Compose. Set `OPENFIT_HOSTNAME`, run `sh deploy/openfit.sh init` once, then `sh deploy/openfit.sh up`. [Server deployment](docs/operations.md#linux-server) · [Self-hosted APK signing](docs/operations.md#sign-the-android-apk)

## License and third-party components

OpenFit is available under the [MIT License](LICENSE), copyright (c) 2026 ValiOff8.

See [third-party components and notices](THIRD-PARTY-NOTICES.md) for dependencies, their licenses and external content sources.
