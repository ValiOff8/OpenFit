import { open, openCalorie, openDay, openStoredDay, openTraining, openWeight, seal, sealCalorie, sealDay, sealTraining, sealWeight, type Weight } from './encryption';
import type { CalorieRecord } from '../features/calories/calories';
import { scheduleId, type DayChange, type TrainingDay, type TrainingRecord, type WeekSchedule, type WorkoutChange } from '../features/training/training';
import type { PlanPreferences } from '../features/plans/trainingPlans';
import { resumeWorkout, type WorkoutAddition, type WorkoutDraft } from '../features/workouts/workout';
import { makeExport, type BackupData, type DataRow, type DisplaySettings, type PortableWorkout } from './backup';

interface Row { entry: { id: string; version: 1; cipher: string } }
interface State {
  version: 1;
  // The v1 format uses this field for the random device vault ID used in encryption labels.
  accountId: string;
  deviceKey: CryptoKey;
  rows: Record<string, Row>;
  trainingRows?: Record<string, Row>;
  dayRows?: Record<string, Row>;
  calorieRows?: Record<string, Row>;
  planPreferencesCipher?: string;
  heightCipher?: string;
  workoutCipher?: string;
  pendingDisplaySettings?: DisplaySettings;
}
export interface ViewRow<T = Weight> {
  id: string;
  local: T;
  stamp: string;
}
export class WorkoutChangedError extends Error {}
type Collection = 'rows' | 'trainingRows' | 'dayRows' | 'calorieRows';
type Decode<T> = (key: CryptoKey, vaultId: string, id: string, cipher: string) => Promise<T>;

// Keep long histories from scheduling thousands of simultaneous crypto operations on a phone.
async function mapInBatches<T, R>(values: T[], work: (value: T) => Promise<R>) {
  const result: R[] = [];
  for (let i = 0; i < values.length; i += 100) {
    result.push(...await Promise.all(values.slice(i, i + 100).map(work)));
  }
  return result;
}

function backupRows<T>(rows: ViewRow<T>[]): DataRow<T>[] {
  return rows.map(row => ({ id: row.id, value: row.local }));
}

// Optional fields disappear in JSON and object key order has no meaning in a backup.
function sameContent(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const entries = Object.entries(left).filter(([, value]) => value !== undefined);
  const other = right as Record<string, unknown>;
  return entries.length === Object.values(other).filter(value => value !== undefined).length &&
    entries.every(([key, value]) => Object.hasOwn(other, key) && sameContent(value, other[key]));
}

// Active workouts saved by earlier versions compare their stored stamps with this exact pair.
const revision = (row: Row) => JSON.stringify([row.entry.cipher, null]);
const deviceProfile = '@device';
const vaultStore = 'vaults';
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('openfit-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(vaultStore);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

async function write(state: State) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(vaultStore, 'readwrite', { durability: 'strict' });
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Local save was interrupted.'));
    transaction.objectStore(vaultStore).put(state, deviceProfile);
  });
}

async function readSaved() {
  const db = await openDatabase();
  return new Promise<State | undefined>((resolve, reject) => {
    const request = db.transaction(vaultStore).objectStore(vaultStore).get(deviceProfile);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function claimVault(): Promise<() => void> {
  if (!navigator.locks) throw new Error('This browser version lacks support for local storage.');
  return new Promise((resolve, reject) => {
    void navigator.locks.request('openfit-v1:' + deviceProfile, { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error('OpenFit is already open in another window.'));
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}

export class Vault {
  private writes = Promise.resolve();

  private constructor(private state: State) {}

  get id() { return this.state.accountId; }
  private get key() { return this.state.deviceKey; }

  static async device() {
    const release = await claimVault();
    try {
      const saved = await readSaved();
      if (saved && (saved.version !== 1 || !saved.deviceKey)) throw new Error('Unknown local storage version.');
      const state: State = saved ?? {
        version: 1, accountId: crypto.randomUUID(), rows: {},
        deviceKey: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
      };
      const vault = new Vault(state);
      if (!saved) await vault.commit(state);
      return { vault, release, firstLaunch: !saved };
    } catch (reason) {
      release();
      throw reason;
    }
  }

  private async commit(state: State) {
    await write(state);
    this.state = state;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.writes.then(work);
    this.writes = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private setCipher(rows: Record<string, Row>, id: string, cipher: string | null) {
    if (cipher === null) delete rows[id];
    else rows[id] = { entry: { id, version: 1, cipher } };
  }

  private async viewCollection<T>(collection: Collection, decrypt: Decode<T>): Promise<ViewRow<T>[]> {
    return mapInBatches(Object.entries(this.state[collection] ?? {}), async ([id, row]) => ({
      id, local: await decrypt(this.key, this.id, id, row.entry.cipher), stamp: revision(row),
    }));
  }

  view() { return this.viewCollection('rows', openWeight); }

  calories() { return this.viewCollection('calorieRows', openCalorie); }

  async saveCalorie(id: string, record: CalorieRecord, stamp: string | null) {
    const cipher = await sealCalorie(this.key, this.id, id, record);
    await this.saveCipher('calorieRows', id, cipher, stamp);
  }

  private get heightLabel() { return 'openfit-v1:height-cm:' + this.id; }

  async heightCm(): Promise<number | undefined> {
    if (!this.state.heightCipher) return;
    const bytes = await open(this.key, this.state.heightCipher, this.heightLabel);
    return Number(new TextDecoder().decode(bytes));
  }

  saveHeightCm(height?: number) {
    return this.serial(async () => {
      const heightCipher = height === undefined ? undefined
        : await seal(this.key, new TextEncoder().encode(String(height)), this.heightLabel);
      await this.commit({ ...this.state, heightCipher });
    });
  }

  training() { return this.viewCollection('trainingRows', openTraining); }

  async days(decode = openDay) {
    const records = await this.viewCollection('dayRows', decode);
    return {
      days: records.filter(row => row.id !== scheduleId) as ViewRow<TrainingDay>[],
      schedule: records.find(row => row.id === scheduleId) as ViewRow<WeekSchedule> | undefined,
    };
  }

  async planPreferences(): Promise<PlanPreferences> {
    const cipher = this.state.planPreferencesCipher;
    if (!cipher) return { activeId: '', startDates: {} };
    const bytes = await open(this.key, cipher, 'openfit-v1:plan-preferences:' + this.id);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  savePlanPreferences(preferences: PlanPreferences) {
    const bytes = new TextEncoder().encode(JSON.stringify(preferences));
    return this.serial(async () => {
      const cipher = await seal(this.key, bytes, 'openfit-v1:plan-preferences:' + this.id);
      await this.commit({ ...this.state, planPreferencesCipher: cipher });
    });
  }

  async saveDay(id: string, day: TrainingDay | null, stamp?: string) {
    const cipher = day ? await sealDay(this.key, this.id, id, day) : null;
    await this.saveCipher('dayRows', id, cipher, stamp);
  }

  async saveWeek(layout: WeekSchedule | undefined, stamp: string | null, changes: DayChange[], initialDayIds?: Map<string, string>) {
    const records = await Promise.all(changes.map(async ({ id, day, stamp }) => ({
      id, stamp, cipher: day ? await sealDay(this.key, this.id, id, day) : null,
    })));
    if (layout) records.push({ id: scheduleId, stamp, cipher: await sealDay(this.key, this.id, scheduleId, layout) });
    return this.serial(async () => {
      const next = structuredClone(this.state);
      const rows = next.dayRows ??= {};
      const currentStamp = (id: string) => rows[id] ? revision(rows[id]) : null;
      if (currentStamp(scheduleId) !== stamp || records.some(record => currentStamp(record.id) !== record.stamp))
        throw new Error('Your plan changed. Reopen the day and try again.');
      for (const record of records) this.setCipher(rows, record.id, record.cipher);
      if (layout) {
        const preferences = await this.planPreferences();
        preferences.activeId = layout.planId;
        if (layout.planId) preferences.startDates[layout.planId] = layout.startDate;
        next.planPreferencesCipher = await seal(this.key, new TextEncoder().encode(JSON.stringify(preferences)),
          'openfit-v1:plan-preferences:' + this.id);
      }
      // When an implicit template week is first saved, bind its active workout to the new day ID in the same write.
      const workout = initialDayIds && await this.activeWorkout();
      const dayId = workout?.source && 'dayId' in workout.source ? initialDayIds?.get(workout.source.dayId) : undefined;
      if (workout && dayId) {
        workout.source = { dayId };
        next.workoutCipher = await this.sealWorkout(workout);
      }
      await this.commit(next);
      return dayId;
    });
  }

  private get workoutLabel() { return 'openfit-v1:active-workout:' + this.id; }

  private sealWorkout(draft: WorkoutDraft) {
    return seal(this.key, new TextEncoder().encode(JSON.stringify(draft)), this.workoutLabel);
  }

  async activeWorkout(): Promise<WorkoutDraft | undefined> {
    if (!this.state.workoutCipher) return;
    const bytes = await open(this.key, this.state.workoutCipher, this.workoutLabel);
    return resumeWorkout(JSON.parse(new TextDecoder().decode(bytes)));
  }

  exportData(settings: DisplaySettings) {
    return this.serial(async () => {
      const weights = backupRows(await this.view());
      const training = backupRows(await this.training());
      const { days, schedule } = await this.days(openStoredDay);
      const workout = await this.activeWorkout();
      const saved: PortableWorkout['saved'] = {};
      for (const [id, snapshot] of Object.entries(workout?.saved ?? {})) {
        const row = this.state.trainingRows?.[id];
        const changed = snapshot.stamp !== (row ? revision(row) : null);
        saved[id] = { entry: snapshot.entry, setIds: snapshot.setIds, ...(changed ? { changed: true } : {}) };
      }
      return makeExport({ settings, weights, training, calories: backupRows(await this.calories()), days: backupRows(days), schedule: schedule?.local ?? null,
        heightCm: await this.heightCm() ?? null, preferences: await this.planPreferences(),
        activeWorkout: workout ? { ...workout, saved } : null });
    });
  }

  private async restoreRows<T>(records: DataRow<T>[],
    encode: (key: CryptoKey, vaultId: string, id: string, value: T) => Promise<string>) {
    const rows: Record<string, Row> = {};
    const entries = await mapInBatches(records, async ({ id, value }) => ({
      id, cipher: await encode(this.key, this.id, id, value),
    }));
    for (const { id, cipher } of entries) this.setCipher(rows, id, cipher);
    return rows;
  }

  importData(data: BackupData) {
    return this.serial(async () => {
      const next = { ...this.state };
      next.rows = await this.restoreRows(data.weights, sealWeight);
      next.trainingRows = await this.restoreRows(data.training, sealTraining);
      next.calorieRows = await this.restoreRows(data.calories, sealCalorie);
      const days: DataRow<TrainingDay | WeekSchedule>[] = [...data.days];
      if (data.schedule) days.push({ id: scheduleId, value: data.schedule });
      next.dayRows = await this.restoreRows(days, sealDay);
      next.heightCipher = data.heightCm === null ? undefined :
        await seal(this.key, new TextEncoder().encode(String(data.heightCm)), this.heightLabel);
      next.planPreferencesCipher = await seal(this.key, new TextEncoder().encode(JSON.stringify(data.preferences)),
        'openfit-v1:plan-preferences:' + this.id);
      if (data.activeWorkout) {
        const saved: WorkoutDraft['saved'] = {};
        const history = new Map(data.training.map(record => [record.id, record.value]));
        for (const [id, { entry, setIds, changed }] of Object.entries(data.activeWorkout.saved)) {
          const row = next.trainingRows[id];
          // Revision stamps include device-specific ciphertext. Preserve stale edits as stale on the new device.
          const stale = changed || !sameContent(entry, history.get(id) ?? null);
          saved[id] = { entry, setIds, stamp: stale ? 'changed' : row ? revision(row) : null };
        }
        next.workoutCipher = await this.sealWorkout({ ...data.activeWorkout, saved });
      } else delete next.workoutCipher;
      next.pendingDisplaySettings = data.settings;
      // The vault, including a resumable workout, changes in one durable transaction.
      await this.commit(next);
    });
  }

  applyImportedSettings(apply: (settings: DisplaySettings) => Promise<boolean>) {
    return this.serial(async () => {
      const settings = this.state.pendingDisplaySettings;
      if (!settings) return true;
      if (!await apply(settings)) return false;
      const next = { ...this.state };
      delete next.pendingDisplaySettings;
      await this.commit(next);
      return true;
    });
  }

  finishWorkout(nextWorkout?: WorkoutDraft) {
    return this.serial(async () => {
      const draft = await this.activeWorkout();
      if (!draft) return;
      const next = { ...this.state };
      const rows = next.trainingRows = structuredClone(next.trainingRows ?? {});
      const id = draft.completedId ?? crypto.randomUUID();
      let measuredAt: string | undefined;
      let changed = false;
      for (const [position, { workoutId, plannedSets, added }] of draft.entries.entries()) {
        const saved = draft.saved[workoutId];
        const current = rows[workoutId];
        // Finish never replaces a newer edit or deletion.
        if (!saved?.entry) continue;
        if (!current || revision(current) !== saved.stamp) {
          changed = true;
          continue;
        }
        measuredAt = saved.entry.measuredAt;
        const workout = { id, name: draft.name, position, plannedSets, added: added ? true as const : undefined };
        const previous = saved.entry.workout;
        if (previous?.id === id && previous.position === position && previous.name === workout.name &&
            previous.plannedSets === plannedSets && previous.added === workout.added) continue;
        const cipher = await sealTraining(this.key, this.id, workoutId, { ...saved.entry, workout });
        this.setCipher(rows, workoutId, cipher);
      }
      // Commit the completed sets and the new active day (if any) together.
      if (nextWorkout) next.workoutCipher = await this.sealWorkout(nextWorkout);
      else delete next.workoutCipher;
      await this.commit(next);
      return { measuredAt, changed };
    });
  }

  saveWorkout(changes: WorkoutChange[], workout: WorkoutDraft, addition?: WorkoutAddition) {
    // Snapshot Vue inputs before any await. History and the cursor with its new
    // revisions must survive or roll back together, even during a cold restart.
    const draft: WorkoutDraft = JSON.parse(JSON.stringify(workout));
    return this.serial(async () => {
      const entries = await Promise.all(changes.map(async ({ id, entry, stamp }) => ({
        id, stamp, cipher: entry ? await sealTraining(this.key, this.id, id, entry) : null,
      })));
      const next = { ...this.state };
      const rows = next.trainingRows = entries.length || addition?.custom ? structuredClone(next.trainingRows ?? {}) : next.trainingRows ?? {};
      const stamps: Record<string, string | null> = {};
      for (const { id, cipher, stamp } of entries) {
        const current = rows[id];
        if ((current ? revision(current) : null) !== stamp) {
          throw new WorkoutChangedError('This workout changed. Review it under Progress before finishing.');
        }
        this.setCipher(rows, id, cipher);
        draft.saved[id].stamp = stamps[id] = rows[id] ? revision(rows[id]) : null;
      }
      // New exercises and the active workout are one transaction. Plan days are never written here.
      if (addition?.custom) {
        const cipher = await sealTraining(this.key, this.id, draft.selected, addition.custom);
        this.setCipher(rows, draft.selected, cipher);
      }
      next.workoutCipher = await this.sealWorkout(draft);
      await this.commit(next);
      return stamps;
    });
  }

  async save(id: string, weight: Weight | null, stamp?: string) {
    const cipher = weight ? await sealWeight(this.key, this.id, id, weight) : null;
    await this.saveCipher('rows', id, cipher, stamp);
  }

  async saveTraining(id: string, record: TrainingRecord | null, stamp?: string) {
    const cipher = record ? await sealTraining(this.key, this.id, id, record) : null;
    await this.saveCipher('trainingRows', id, cipher, stamp);
  }

  private async saveCipher(collection: Collection, id: string, cipher: string | null, stamp?: string | null) {
    await this.serial(async () => {
      const next = { ...this.state };
      const rows = next[collection] = structuredClone(next[collection] ?? {});
      const current = rows[id];
      if (stamp !== undefined && (current ? revision(current) : null) !== stamp) {
        throw new Error('This entry changed. Open it again.');
      }
      this.setCipher(rows, id, cipher);
      await this.commit(next);
    });
  }
}
