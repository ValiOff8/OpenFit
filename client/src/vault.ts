import { api, ApiError } from './api';
import { base64, dataKey, offlineKey, open, openCalorie, openDay, openStoredDay, openTraining, openWeight, random, seal, sealCalorie, sealDay, sealTraining, sealWeight, type Weight } from './crypto';
import type { CalorieRecord } from './calories';
import { scheduleId, type DayChange, type TrainingDay, type TrainingRecord, type WeekSchedule, type WorkoutChange } from './training';
import type { PlanPreferences } from './trainingPlans';
import { resumeWorkout, type WorkoutAddition, type WorkoutDraft } from './workout';
import { makeExport, type BackupData, type DataRow, type DisplaySettings, type PortableWorkout } from './dataBackup';

interface Entry { id: string; version: number; cipher: string | null }
interface Change { operationId: string; entryId: string; baseVersion: number; cipher: string | null }
interface Row {
  entry?: Entry;
  draft?: { cipher: string | null };
  inFlight?: Change;
  conflict?: { current: Entry | null };
}
interface State {
  version: 1;
  accountId: string;
  rows: Record<string, Row>;
  trainingRows?: Record<string, Row>;
  dayRows?: Record<string, Row>;
  calorieRows?: Record<string, Row>;
  planPreferencesCipher?: string;
  heightCipher?: string;
  workoutCipher?: string;
  pendingDisplaySettings?: DisplaySettings;
}
interface AccountState extends State { salt: string; wrap: string }
interface DeviceState extends State { deviceKey: CryptoKey }
export interface ViewRow<T = Weight> {
  id: string;
  local: T | null;
  remote: T | null;
  previous: T | null;
  pending: boolean;
  conflict: boolean;
  stamp: string;
}
export class WorkoutChangedError extends Error {}
type Collection = 'rows' | 'trainingRows' | 'dayRows' | 'calorieRows';
type Decode<T> = (key: CryptoKey, accountId: string, id: string, cipher: string) => Promise<T>;

// Keep long histories from scheduling thousands of simultaneous crypto operations on a phone.
async function mapInBatches<T, R>(values: T[], work: (value: T) => Promise<R>) {
  const result: R[] = [];
  for (let i = 0; i < values.length; i += 100) {
    result.push(...await Promise.all(values.slice(i, i + 100).map(work)));
  }
  return result;
}

function visibleData<T>(rows: ViewRow<T>[]): DataRow<T>[] {
  return rows.flatMap(row => row.local ? [{ id: row.id, value: row.local }] : []);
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

const deviceProfile = '@device';
const storageKey = (profile: string) => 'openfit-v1:' + profile;
const hasPending = (row: Row) => !!(row.draft || row.inFlight);
const localCipher = (row: Row) => (row.draft ?? row.inFlight ?? row.entry)?.cipher;
// Uploading or acknowledging the same local value does not invalidate an open editor.
const revision = (row: Row) => JSON.stringify([localCipher(row), row.conflict?.current?.version ?? (row.conflict ? 0 : null)]);
function setDraft(rows: Record<string, Row>, id: string, cipher: string | null) {
  const row = rows[id] ??= {};
  if (row.conflict) {
    row.entry = row.conflict.current ?? undefined;
    delete row.conflict;
  }
  if (!row.entry && !row.inFlight && cipher === null) delete rows[id];
  else row.draft = { cipher };
}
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

async function write(profile: string, state: State) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(vaultStore, 'readwrite', { durability: 'strict' });
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Local save was interrupted.'));
    transaction.objectStore(vaultStore).put(state, profile);
  });
}

async function readSaved<T extends State>(profile: string) {
  const db = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction(vaultStore).objectStore(vaultStore).get(profile);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readAccount(username: string): Promise<AccountState | null> {
  const saved = await readSaved<AccountState>(username);
  const key = storageKey(username);
  const legacy = localStorage.getItem(key);
  if (!saved && legacy === null) return null;
  const state = saved ?? JSON.parse(legacy!) as AccountState;
  if (state?.version !== 1) throw new Error('Unknown local storage version.');
  if (!saved) await write(username, state);
  // Keep old data until the migration is durable, including after an interrupted migration.
  if (legacy !== null) localStorage.removeItem(key);
  return state;
}

export async function claimVault(profile: string, inUse = 'This account is already open in another tab.'): Promise<() => void> {
  if (!navigator.locks) throw new Error('This browser version lacks support for local storage.');
  return new Promise((resolve, reject) => {
    void navigator.locks.request(storageKey(profile), { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error(inUse));
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}

export class Vault {
  private writes = Promise.resolve();

  protected constructor(private profile: string, protected state: State, protected key: CryptoKey) {}

  get accountId() { return this.state.accountId; }

  static async device() {
    const release = await claimVault(deviceProfile, 'OpenFit is already open in another window.');
    try {
      const saved = await readSaved<DeviceState>(deviceProfile);
      if (saved && (saved.version !== 1 || !saved.deviceKey)) throw new Error('Unknown local storage version.');
      const state: DeviceState = saved ?? {
        version: 1, accountId: crypto.randomUUID(), rows: {},
        deviceKey: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
      };
      const vault = new Vault(deviceProfile, state, state.deviceKey);
      if (!saved) await vault.commit(state);
      return { vault, release, firstLaunch: !saved };
    } catch (reason) {
      release();
      throw reason;
    }
  }

  protected async commit(state: State) {
    await write(this.profile, state);
    this.state = state;
  }

  protected update<T>(collection: Collection, fn: (rows: State['rows']) => T) {
    return this.serial(async () => {
      const next = structuredClone(this.state);
      const result = fn(next[collection] ??= {});
      await this.commit(next);
      return result;
    });
  }

  protected serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.writes.then(work);
    this.writes = operation.then(() => undefined, () => undefined);
    return operation;
  }

  protected setCipher(rows: Record<string, Row>, id: string, cipher: string | null) {
    if (cipher === null) delete rows[id];
    else rows[id] = { entry: { id, version: 1, cipher } };
  }

  private async viewCollection<T>(collection: Collection, decrypt: Decode<T>): Promise<ViewRow<T>[]> {
    const view = await mapInBatches(Object.entries(this.state[collection] ?? {}), async ([id, row]): Promise<ViewRow<T>> => {
      const cipher = localCipher(row);
      const remote = row.conflict?.current?.cipher;
      return {
        id,
        local: cipher ? await decrypt(this.key, this.accountId, id, cipher) : null,
        remote: remote ? await decrypt(this.key, this.accountId, id, remote) : null,
        previous: !cipher && row.entry?.cipher ? await decrypt(this.key, this.accountId, id, row.entry.cipher) : null,
        pending: hasPending(row),
        conflict: !!row.conflict,
        stamp: revision(row),
      };
    });
    return view.filter(row => row.local || row.pending || row.conflict);
  }

  view() { return this.viewCollection('rows', openWeight); }

  calories() { return this.viewCollection('calorieRows', openCalorie); }

  async saveCalorie(id: string, record: CalorieRecord | null, stamp: string | null) {
    const cipher = record ? await sealCalorie(this.key, this.accountId, id, record) : null;
    await this.saveCipher('calorieRows', id, cipher, stamp);
  }

  private get heightLabel() { return 'openfit-v1:height-cm:' + this.accountId; }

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
    const bytes = await open(this.key, cipher, 'openfit-v1:plan-preferences:' + this.accountId);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  savePlanPreferences(preferences: PlanPreferences) {
    const bytes = new TextEncoder().encode(JSON.stringify(preferences));
    return this.serial(async () => {
      const cipher = await seal(this.key, bytes, 'openfit-v1:plan-preferences:' + this.accountId);
      await this.commit({ ...this.state, planPreferencesCipher: cipher });
    });
  }

  async saveDay(id: string, day: TrainingDay | null, stamp?: string) {
    const cipher = day ? await sealDay(this.key, this.accountId, id, day) : null;
    await this.saveCipher('dayRows', id, cipher, stamp);
  }

  async saveWeek(layout: WeekSchedule | undefined, stamp: string | null, changes: DayChange[], initialDayIds?: Map<string, string>) {
    const records = await Promise.all(changes.map(async ({ id, day, stamp }) => ({
      id, stamp, cipher: day ? await sealDay(this.key, this.accountId, id, day) : null,
    })));
    if (layout) records.push({ id: scheduleId, stamp, cipher: await sealDay(this.key, this.accountId, scheduleId, layout) });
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
          'openfit-v1:plan-preferences:' + this.accountId);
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

  private get workoutLabel() { return 'openfit-v1:active-workout:' + this.accountId; }

  private sealWorkout(draft: WorkoutDraft) {
    return seal(this.key, new TextEncoder().encode(JSON.stringify(draft)), this.workoutLabel);
  }

  async activeWorkout(): Promise<WorkoutDraft | undefined> {
    if (!this.state.workoutCipher) return;
    const bytes = await open(this.key, this.state.workoutCipher, this.workoutLabel);
    return resumeWorkout(JSON.parse(new TextDecoder().decode(bytes)));
  }

  private checkTransferConflicts() {
    if ([this.state.rows, this.state.trainingRows, this.state.dayRows, this.state.calorieRows].some(rows =>
      rows && Object.values(rows).some(row => row.conflict))) throw new Error('Resolve sync conflicts before transferring your data.');
  }

  exportData(settings: DisplaySettings) {
    return this.serial(async () => {
      this.checkTransferConflicts();
      const weights = visibleData(await this.view());
      const training = visibleData(await this.training());
      const { days, schedule } = await this.days(openStoredDay);
      const workout = await this.activeWorkout();
      const saved: PortableWorkout['saved'] = {};
      for (const [id, snapshot] of Object.entries(workout?.saved ?? {})) {
        const row = this.state.trainingRows?.[id];
        const changed = snapshot.stamp !== (row ? revision(row) : null);
        saved[id] = { entry: snapshot.entry, setIds: snapshot.setIds, ...(changed ? { changed: true } : {}) };
      }
      return makeExport({ settings, weights, training, calories: visibleData(await this.calories()), days: visibleData(days), schedule: schedule?.local ?? null,
        heightCm: await this.heightCm() ?? null, preferences: await this.planPreferences(),
        activeWorkout: workout ? { ...workout, saved } : null });
    });
  }

  private async restoreRows<T>(collection: Collection, records: DataRow<T>[], decode: Decode<T>,
    encode: (key: CryptoKey, accountId: string, id: string, value: T) => Promise<string>) {
    const rows = structuredClone(this.state[collection] ?? {});
    const incoming = new Set(records.map(record => record.id));
    for (const [id, row] of Object.entries(rows)) {
      if (!incoming.has(id) && localCipher(row)) this.setCipher(rows, id, null);
    }
    const changes = await mapInBatches(records, async ({ id, value }) => {
      const existing = rows[id] && localCipher(rows[id]);
      if (existing && sameContent(await decode(this.key, this.accountId, id, existing), value)) return;
      return { id, cipher: await encode(this.key, this.accountId, id, value) };
    });
    for (const change of changes) if (change) this.setCipher(rows, change.id, change.cipher);
    return rows;
  }

  importData(data: BackupData) {
    return this.serial(async () => {
      this.checkTransferConflicts();
      const next = { ...this.state };
      next.rows = await this.restoreRows('rows', data.weights, openWeight, sealWeight);
      next.trainingRows = await this.restoreRows('trainingRows', data.training, openTraining, sealTraining);
      next.calorieRows = await this.restoreRows('calorieRows', data.calories, openCalorie, sealCalorie);
      const days: DataRow<TrainingDay | WeekSchedule>[] = [...data.days];
      if (data.schedule) days.push({ id: scheduleId, value: data.schedule });
      next.dayRows = await this.restoreRows('dayRows', days, openStoredDay, sealDay);
      next.heightCipher = data.heightCm === null ? undefined :
        await seal(this.key, new TextEncoder().encode(String(data.heightCm)), this.heightLabel);
      next.planPreferencesCipher = await seal(this.key, new TextEncoder().encode(JSON.stringify(data.preferences)),
        'openfit-v1:plan-preferences:' + this.accountId);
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
        // Finish never replaces a newer edit, deletion or pending conflict.
        if (!saved?.entry) continue;
        if (!current || current.conflict || revision(current) !== saved.stamp) {
          changed = true;
          continue;
        }
        measuredAt = saved.entry.measuredAt;
        const workout = { id, name: draft.name, position, plannedSets, added: added ? true as const : undefined };
        const previous = saved.entry.workout;
        if (previous?.id === id && previous.position === position && previous.name === workout.name &&
            previous.plannedSets === plannedSets && previous.added === workout.added) continue;
        const cipher = await sealTraining(this.key, this.accountId, workoutId, { ...saved.entry, workout });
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
        id, stamp, cipher: entry ? await sealTraining(this.key, this.accountId, id, entry) : null,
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
        const cipher = await sealTraining(this.key, this.accountId, draft.selected, addition.custom);
        this.setCipher(rows, draft.selected, cipher);
      }
      next.workoutCipher = await this.sealWorkout(draft);
      await this.commit(next);
      return stamps;
    });
  }

  async save(id: string, weight: Weight | null, stamp?: string) {
    const cipher = weight ? await sealWeight(this.key, this.accountId, id, weight) : null;
    await this.saveCipher('rows', id, cipher, stamp);
  }

  async saveTraining(id: string, record: TrainingRecord | null, stamp?: string) {
    const cipher = record ? await sealTraining(this.key, this.accountId, id, record) : null;
    await this.saveCipher('trainingRows', id, cipher, stamp);
  }

  private async saveCipher(collection: Collection, id: string, cipher: string | null, stamp?: string | null) {
    await this.update(collection, rows => {
      const current = rows[id];
      const currentStamp = current && (localCipher(current) || hasPending(current) || current.conflict) ? revision(current) : null;
      if (stamp !== undefined && currentStamp !== stamp) {
        throw new Error('This entry changed. Open it again.');
      }
      this.setCipher(rows, id, cipher);
    });
  }
}

const endpoint = { rows: '/entries', trainingRows: '/training', dayRows: '/training-days', calorieRows: '/calories' } satisfies Record<Collection, string>;
const offlineLabel = (id: string) => 'openfit-v1:offline:' + id;

export class AccountVault extends Vault {
  static async online(username: string, id: string, password: string, raw: BufferSource) {
    const old = await readAccount(username);
    if (old && old.accountId !== id) {
      throw new Error('Local storage belongs to another account. Use a separate browser profile for this account.');
    }
    const salt = base64(random(16));
    const wrap = await seal(await offlineKey(password, salt), raw, offlineLabel(id));
    const state: AccountState = { ...old, version: 1, accountId: id, salt, wrap, rows: old?.rows ?? {} };
    const vault = new AccountVault(username, state, await dataKey(raw));
    await vault.commit(state);
    return vault;
  }

  static async offline(username: string, password: string) {
    const state = await readAccount(username);
    if (!state) throw new Error('Sign in online on this device first.');
    try {
      const raw = await open(await offlineKey(password, state.salt), state.wrap, offlineLabel(state.accountId));
      try { return new AccountVault(username, state, await dataKey(raw)); }
      finally { new Uint8Array(raw).fill(0); }
    } catch {
      throw new Error('This password cannot unlock your local data.');
    }
  }

  protected override setCipher(rows: Record<string, Row>, id: string, cipher: string | null) {
    setDraft(rows, id, cipher);
  }

  private prepareChange(collection: Collection, id: string): Promise<Change | undefined> {
    return this.serial(async () => {
      const row = this.state[collection]?.[id];
      if (!row || row.conflict) return;
      if (row.inFlight || !row.draft) return row.inFlight;
      const change: Change = {
        operationId: crypto.randomUUID(), entryId: id, baseVersion: row.entry?.version ?? 0, cipher: row.draft.cipher,
      };
      const next = structuredClone(this.state);
      const nextRow = next[collection]![id];
      nextRow.inFlight = change;
      delete nextRow.draft;
      await this.commit(next);
      return change;
    });
  }

  async useServer(id: string, stamp: string, collection: Collection = 'rows') {
    await this.update(collection, rows => {
      const current = rows[id];
      if (!current?.conflict || revision(current) !== stamp) throw new Error('Reopen the conflict.');
      const entry = current.conflict.current;
      if (entry) rows[id] = { entry };
      else delete rows[id];
    });
  }

  async sync(token: string) {
    await this.syncCollection('rows', openWeight, token);
    await this.syncCollection('trainingRows', openTraining, token);
    await this.syncCollection('dayRows', openDay, token);
    await this.syncCollection('calorieRows', openCalorie, token);
  }

  private async syncCollection<T>(collection: Collection, decrypt: Decode<T>, token: string) {
    const path = endpoint[collection];
    for (const id of Object.keys(this.state[collection] ?? {})) {
      while (true) {
        const change = await this.prepareChange(collection, id);
        if (!change) break;
        try {
          const entry = await api<Entry>(path + '/changes', change, token);
          await this.update(collection, rows => {
            rows[id].entry = entry;
            delete rows[id].inFlight;
          });
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
          const { current } = error.data as { current: Entry | null };
          if (current?.cipher) await decrypt(this.key, this.accountId, id, current.cipher);
          await this.update(collection, rows => {
            rows[id].draft ??= { cipher: change.cipher };
            delete rows[id].inFlight;
            rows[id].conflict = { current };
          });
        }
      }
    }
    const remote = await api<Entry[]>(path, undefined, token);
    for (const entry of remote) {
      if (entry.cipher) await decrypt(this.key, this.accountId, entry.id, entry.cipher);
    }
    const changed = remote.filter(entry => {
      const row = this.state[collection]?.[entry.id];
      return !row || (!hasPending(row) && (row.entry?.version ?? 0) < entry.version);
    });
    if (changed.length) await this.update(collection, rows => {
      for (const entry of changed) {
        const row = rows[entry.id];
        if (!row || (!hasPending(row) && (row.entry?.version ?? 0) < entry.version))
          rows[entry.id] = { entry };
      }
    });
  }
}
