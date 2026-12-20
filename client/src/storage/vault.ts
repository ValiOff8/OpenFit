import type { Weight } from '../features/bodyweight/weight';
import type { CalorieRecord } from '../features/calories/calories';
import { editableDay } from '../features/plans/editableDay';
import type { PlanPreferences } from '../features/plans/trainingPlans';
import {
  scheduleId, type DayChange, type Exercise, type TrainingDay, type TrainingRecord, type WeekSchedule, type WorkoutChange,
} from '../features/training/training';
import { resumeWorkout, WorkoutChangedError, type WorkoutAddition, type WorkoutDraft } from '../features/workouts/workout';
import type { SavedRecord } from '../shared/records';
import { makeExport, type BackupData, type DataRow, type DisplaySettings } from './backup';
import { Collection, revision } from './collection';
import { DeviceDatabase, type Change } from './database';
import {
  open, openCalorie, openStoredDay, openTraining, openWeight, seal, sealCalorie, sealDay, sealTraining, sealWeight,
} from './encryption';
import { exportWorkout, restoreWorkout } from './workoutBackup';

function backupRows<T>(rows: SavedRecord<T>[]): DataRow<T>[] {
  return rows.map(({ id, data }) => ({ id, value: data }));
}

export interface WeekOptions {
  initialDayIds?: Map<string, string>;
  tutorialExercises?: Record<string, Exercise>;
}

export class Vault {
  private writes = Promise.resolve();
  private readonly weights: Collection<Weight>;
  private readonly sessions: Collection<TrainingRecord>;
  private readonly planDays: Collection<TrainingDay | WeekSchedule>;
  private readonly calorieLog: Collection<CalorieRecord>;

  private constructor(private readonly db: DeviceDatabase) {
    this.weights = new Collection(db.profile, db.weights, openWeight, sealWeight);
    this.sessions = new Collection(db.profile, db.training, openTraining, sealTraining);
    this.planDays = new Collection(db.profile, db.days, openStoredDay, sealDay);
    this.calorieLog = new Collection(db.profile, db.calories, openCalorie, sealCalorie);
  }

  static async device() {
    const { database, release, firstLaunch } = await DeviceDatabase.open();
    return { vault: new Vault(database), release, firstLaunch };
  }

  get id() { return this.db.profile.vaultId; }

  // Serialise each complete operation, including encryption and revision checks.
  // A failed write must not block a retry.
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.writes.then(work);
    this.writes = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private sealSetting(name: string, value: unknown) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    return seal(this.db.profile.deviceKey, bytes, 'openfit-v1:' + name + ':' + this.id);
  }

  private async openSetting<T>(name: string, cipher: string): Promise<T> {
    const bytes = await open(this.db.profile.deviceKey, cipher, 'openfit-v1:' + name + ':' + this.id);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  async heightCm() {
    const cipher = this.db.profile.heightCipher;
    if (cipher) return this.openSetting<number>('height-cm', cipher);
  }

  saveHeightCm(height?: number) {
    return this.serial(async () => {
      const heightCipher = height === undefined ? undefined : await this.sealSetting('height-cm', height);
      await this.db.save({ profile: { ...this.db.profile, heightCipher } });
    });
  }

  bodyWeight() { return this.weights.view(); }
  training() { return this.sessions.view(); }
  calories() { return this.calorieLog.view(); }

  async days() {
    const records = await this.planDays.view();
    const days: SavedRecord<TrainingDay>[] = [];
    let schedule: SavedRecord<WeekSchedule> | undefined;
    for (const record of records) {
      if ('slots' in record.data) schedule = { ...record, data: record.data };
      else days.push({ ...record, data: editableDay(record.data) });
    }
    return { days, schedule };
  }

  saveWeight(id: string, weight: Weight | null, stamp?: string) {
    return this.serial(async () => {
      const update = await this.weights.change(id, weight, stamp);
      await this.db.save({ weights: [update] });
    });
  }

  saveCalorie(id: string, record: CalorieRecord, stamp: string | null) {
    return this.serial(async () => {
      const update = await this.calorieLog.change(id, record, stamp);
      await this.db.save({ calories: [update] });
    });
  }

  saveTraining(id: string, record: TrainingRecord | null, stamp?: string) {
    return this.serial(async () => {
      const update = await this.sessions.change(id, record, stamp);
      await this.db.save({ training: [update] });
    });
  }

  saveDay(id: string, day: TrainingDay | null, stamp?: string) {
    return this.serial(async () => {
      const update = await this.planDays.change(id, day, stamp);
      await this.db.save({ days: [update] });
    });
  }

  async planPreferences(): Promise<PlanPreferences> {
    const cipher = this.db.profile.planPreferencesCipher;
    if (!cipher) return { activeId: '', startDates: {} };
    return this.openSetting<PlanPreferences>('plan-preferences', cipher);
  }

  savePlanPreferences(preferences: PlanPreferences) {
    return this.serial(async () => {
      const planPreferencesCipher = await this.sealSetting('plan-preferences', preferences);
      await this.db.save({ profile: { ...this.db.profile, planPreferencesCipher } });
    });
  }

  // A local, encrypted checkpoint. It is deliberately excluded from JSON exports.
  async tutorialDraft() {
    const cipher = this.db.profile.tutorialCipher;
    if (cipher) return this.openSetting<unknown>('tutorial', cipher);
  }

  saveTutorialDraft(draft?: unknown) {
    return this.serial(async () => {
      if (!draft && !this.db.profile.tutorialCipher) return;
      const tutorialCipher = draft ? await this.sealSetting('tutorial', draft) : undefined;
      await this.db.save({ profile: { ...this.db.profile, tutorialCipher } });
    });
  }

  saveWeek(layout: WeekSchedule | undefined, stamp: string | null, changes: DayChange[], options: WeekOptions = {}) {
    return this.serial(async () => {
      const { initialDayIds, tutorialExercises } = options;
      const changed = changes.some(day => this.planDays.stamp(day.id) !== day.stamp);
      if (changed || this.planDays.stamp(scheduleId) !== stamp) {
        throw new Error('Your plan changed. Reopen the day and try again.');
      }

      const profile = { ...this.db.profile };
      const days = await Promise.all(changes.map(({ id, day }) => this.planDays.change(id, day)));
      if (layout) {
        days.push(await this.planDays.change(scheduleId, layout));
        const preferences = await this.planPreferences();
        preferences.activeId = layout.planId;
        if (layout.planId) preferences.startDates[layout.planId] = layout.startDate;
        profile.planPreferencesCipher = await this.sealSetting('plan-preferences', preferences);
      }

      // Bind a running template workout to the new day in the same write as its week.
      const workout = initialDayIds && await this.activeWorkout();
      const source = workout?.source;
      const dayId = source && 'dayId' in source ? initialDayIds?.get(source.dayId) : undefined;
      if (workout && dayId) {
        workout.source = { dayId };
        profile.workoutCipher = await this.sealSetting('active-workout', workout);
      }
      // Commit the new exercises and their plan together, or keep the draft intact for retry.
      const training = await Promise.all(Object.entries(tutorialExercises ?? {}).map(([id, exercise]) =>
        this.sessions.change(id, exercise, null)));
      if (tutorialExercises) delete profile.tutorialCipher;
      await this.db.save({ profile, days, training });
      return dayId;
    });
  }

  async activeWorkout() {
    const cipher = this.db.profile.workoutCipher;
    if (!cipher) return;
    const workout = await this.openSetting<WorkoutDraft>('active-workout', cipher);
    return resumeWorkout(workout);
  }

  exportData(settings: DisplaySettings) {
    return this.serial(async () => {
      const days: DataRow<TrainingDay>[] = [];
      let schedule: WeekSchedule | null = null;
      // Preserve legacy targets in exports even when the editor no longer displays them.
      for (const { id, data } of await this.planDays.view()) {
        if ('slots' in data) schedule = data;
        else days.push({ id, value: data });
      }
      const workout = await this.activeWorkout();
      return makeExport({
        settings,
        weights: backupRows(await this.bodyWeight()),
        training: backupRows(await this.training()),
        calories: backupRows(await this.calories()),
        days,
        schedule,
        heightCm: await this.heightCm() ?? null,
        preferences: await this.planPreferences(),
        activeWorkout: workout ? exportWorkout(workout, id => this.sessions.stamp(id)) : null,
      });
    });
  }

  importData(data: BackupData) {
    return this.serial(async () => {
      const days: DataRow<TrainingDay | WeekSchedule>[] = [...data.days];
      if (data.schedule) days.push({ id: scheduleId, value: data.schedule });
      const training = await this.sessions.encryptAll(data.training);
      const workout = restoreWorkout(data, training);
      const profile = {
        ...this.db.profile,
        heightCipher: data.heightCm === null ? undefined : await this.sealSetting('height-cm', data.heightCm),
        planPreferencesCipher: await this.sealSetting('plan-preferences', data.preferences),
        workoutCipher: workout ? await this.sealSetting('active-workout', workout) : undefined,
        tutorialCipher: undefined,
        pendingDisplaySettings: data.settings,
      };
      await this.db.replaceAll({
        profile,
        training,
        weights: await this.weights.encryptAll(data.weights),
        calories: await this.calorieLog.encryptAll(data.calories),
        days: await this.planDays.encryptAll(days),
      });
    });
  }

  applyImportedSettings(apply: (settings: DisplaySettings) => Promise<boolean>) {
    return this.serial(async () => {
      const settings = this.db.profile.pendingDisplaySettings;
      if (!settings) return true;
      if (!await apply(settings)) return false;
      const profile = { ...this.db.profile };
      delete profile.pendingDisplaySettings;
      await this.db.save({ profile });
      return true;
    });
  }

  finishWorkout(nextWorkout?: WorkoutDraft) {
    return this.serial(async () => {
      const draft = await this.activeWorkout();
      if (!draft) return;
      const training: Change[] = [];
      const id = draft.completedId ?? crypto.randomUUID();
      let measuredAt: string | undefined;
      let changed = false;

      for (const [position, exercise] of draft.entries.entries()) {
        const { workoutId, plannedSets, added } = exercise;
        const saved = draft.saved[workoutId];
        if (!saved?.entry) continue;

        // Finish never replaces a newer edit or deletion made in Progress.
        const current = this.sessions.stamp(workoutId);
        if (!current || current !== saved.stamp) {
          changed = true;
          continue;
        }
        measuredAt = saved.entry.measuredAt;
        const workout = { id, name: draft.name, position, plannedSets, added: added ? true as const : undefined };
        const previous = saved.entry.workout;
        if (previous?.id === id && previous.position === position && previous.name === workout.name &&
            previous.plannedSets === plannedSets && previous.added === workout.added) continue;
        training.push(await this.sessions.change(workoutId, { ...saved.entry, workout }));
      }

      const workoutCipher = nextWorkout ? await this.sealSetting('active-workout', nextWorkout) : undefined;
      await this.db.save({ profile: { ...this.db.profile, workoutCipher }, training });
      return { measuredAt, changed };
    });
  }

  saveWorkout(changes: WorkoutChange[], workout: WorkoutDraft, addition?: WorkoutAddition) {
    // Capture Vue inputs before awaiting a previous write. Save history and cursor together.
    const draft: WorkoutDraft = JSON.parse(JSON.stringify(workout));
    return this.serial(async () => {
      const training: Change[] = [];
      const stamps: Record<string, string | null> = {};
      for (const { id, entry, stamp } of changes) {
        if (this.sessions.stamp(id) !== stamp) {
          throw new WorkoutChangedError('This workout changed. Review it under Progress before finishing.');
        }
        const update = await this.sessions.change(id, entry);
        training.push(update);
        stamps[id] = revision(update.cipher);
        draft.saved[id].stamp = stamps[id];
      }
      if (addition?.custom) {
        training.push(await this.sessions.change(draft.selected, addition.custom));
      }
      const workoutCipher = await this.sealSetting('active-workout', draft);
      await this.db.save({ profile: { ...this.db.profile, workoutCipher }, training });
      return stamps;
    });
  }
}
