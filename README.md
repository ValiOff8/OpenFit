# OpenFit

OpenFit tracks body weight and strength training on Android and the web.

## Features

- **Start from Training.** Choose any day in your active plan or personal training days. The scheduled day is labelled. Choose exercises in any order, or train without a plan. **Log body weight** is also available here.
- **Pick up where you left off.** After a restart, Training reopens the active exercise and set, even if you only entered the weight or reps. The encrypted draft stays on that device. In the self-hosted edition, unlock the same account to resume. **Switch exercise** leaves the set open so you can come back to it.
- **Plan your training.** Under **Plans & exercises → Plans**, choose a starting template to fill your week. Expand a weekday to see its exercises and targets. Hold and drag a day, or select **Move day**, to change the order.
- **Edit a day.** Choose **Edit day** to change its name and icon, add or remove exercises, and edit sets and reps. Hold and drag an exercise to change its position, then tap **Save day**. Confirm **Make rest day** to take the day off. Switching it back to a training day restores its exercises.
- **Find exercises.** Browse 222 exercises and activities by illustrated muscle group, search by name or muscle, or add your own exercises and assign their target muscles.
- **Log sets.** If you have a saved one-rep max, **Estimated working weight** appears above the inputs. Tap **Use** to apply just the weight or tap **One-rep max** to see the calculation. **Last match** shows a previous weight in your rep range. Enter the actual reps and tap **Log set**. The next set starts with the previous weight and blank reps. Use **Edit** to change a logged set.
- **Finish at your own pace.** Tap **Finish exercise** even if you do fewer sets, or **Add extra set** when you reach the target. Use **Skip exercise** if you leave one out. **Add exercise** applies only to this workout. Once all exercises are finished or skipped, add another exercise or tap **Finish workout** to see the summary. Permanent changes belong in **Plans & exercises**.
- **Keep earlier records.** Warm-ups from older versions stay in history and remain excluded from working-set totals and estimates. There is no warm-up control for new sets.
- **Open a finished workout.** On **Training**, tap **View sets** next to a workout on the selected date. Under **Progress → Training → Overall**, the workout history includes all dates. Choose **Add or edit sets** to update that workout. Older records without a workout ID are grouped by exact timestamp where possible and shown as recorded.
- **Track weight and BMI.** **Progress** opens on **Bodyweight**. Enter your weight and tap **Log body weight**. Add your height in **Settings → Personal data** to see your latest BMI on the scale. Expand **Adult BMI ranges** for the legend, or switch the trend between **Weight** and **BMI**. Both include a rolling 7-day average. Your height stays on this device. Changing it recalculates BMI for earlier measurements. [Adult BMI categories used for the scale](https://digital.nhs.uk/data-and-information/publications/statistical/health-survey-for-england/2024/adults-overweight-and-obesity)
- **Review your training history.** In **Progress → Training → Overall**, see training days, volume (weight × reps), reps and sets across all exercises for the selected period. Tap a total to chart it by day. Use **By exercise** to track your heaviest set or edit past workouts. Export any chart and date range as a PNG.
- **Set your preferences.** Switch between kilograms and pounds or light and dark mode. Log measurements and workouts for today or a past date.
- **Work offline.** The offline Android edition needs no account or internet connection, even on first launch. The self-hosted edition supports offline logging, encrypted sync across devices, password changes in Settings and account recovery with a recovery code.

## Screenshots

The training and workout screenshots show the OpenFit Offline frontend in a mobile browser viewport. The plan and exercise browser screenshots were taken in an Android emulator running OpenFit Offline 0.2.13. The desktop screenshots show the same frontend in a browser. All screenshots use sample data.

### Training and quick weight entry

| Choose a training day | Log body weight |
| --- | --- |
| <img src="docs/screenshots/training.png" width="300" alt="Five training days with exercise and set counts. Chest is scheduled and Back can be selected today."> | <img src="docs/screenshots/log-weight.png" width="300" alt="Body weight entry open over the Training screen with 74.0 kg ready to save"> |

### Logging and resuming a workout

| Starting weight · Dark mode | Resumed set · Light mode |
| --- | --- |
| <img src="docs/screenshots/android-dark.png" width="300" alt="Overhand lat pulldown with an estimated 60 kg for 10 reps based on an 80 kg one-rep max"> | <img src="docs/screenshots/android-light.png" width="300" alt="After reopening OpenFit, the first pulldown set is logged at 60 kg for 10 reps and set two shows 60 kg with reps left blank"> |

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
