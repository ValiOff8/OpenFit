import { api, ApiError } from './api';
import { base64, dataKey, offlineKey, open, openDay, openTraining, openWeight, random, seal, sealDay, sealTraining, sealWeight, type Weight } from './crypto';
import type { TrainingDay, TrainingRecord, WorkoutChange } from './training';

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
  salt: string;
  wrap: string;
  rows: Record<string, Row>;
  trainingRows?: Record<string, Row>;
  dayRows?: Record<string, Row>;
}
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
type Collection = 'rows' | 'trainingRows' | 'dayRows';
type Decode<T> = (key: CryptoKey, accountId: string, id: string, cipher: string) => Promise<T>;

const endpoint = { rows: '/entries', trainingRows: '/training', dayRows: '/training-days' } satisfies Record<Collection, string>;

const storageKey = (username: string) => 'openfit-v1:' + username;
const offlineLabel = (id: string) => 'openfit-v1:offline:' + id;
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

async function write(username: string, state: State) {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(vaultStore, 'readwrite', { durability: 'strict' });
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Local save was interrupted.'));
    transaction.objectStore(vaultStore).put(state, username);
  });
}

async function read(username: string): Promise<State | null> {
  const db = await openDatabase();
  const saved = await new Promise<State | undefined>((resolve, reject) => {
    const request = db.transaction(vaultStore).objectStore(vaultStore).get(username);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const key = storageKey(username);
  const legacy = localStorage.getItem(key);
  if (!saved && legacy === null) return null;
  const state = saved ?? JSON.parse(legacy!) as State;
  if (state?.version !== 1) throw new Error('Unknown local storage version.');
  if (!saved) await write(username, state);
  // Keep old data until the migration is durable, including after an interrupted migration.
  if (legacy !== null) localStorage.removeItem(key);
  return state;
}

export async function claimVault(username: string): Promise<() => void> {
  if (!navigator.locks) throw new Error('This browser version lacks support for local storage.');
  return new Promise((resolve, reject) => {
    void navigator.locks.request(storageKey(username), { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error('This account is already open in another tab.'));
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}

export class Vault {
  private writes = Promise.resolve();

  private constructor(private username: string, private state: State, private key: CryptoKey) {}

  get accountId() { return this.state.accountId; }

  static async online(username: string, id: string, password: string, raw: BufferSource) {
    const old = await read(username);
    if (old && old.accountId !== id) {
      throw new Error('Local storage belongs to another account. Use a separate browser profile for this account.');
    }
    const salt = base64(random(16));
    const wrap = await seal(await offlineKey(password, salt), raw, offlineLabel(id));
    const state: State = { ...old, version: 1, accountId: id, salt, wrap, rows: old?.rows ?? {} };
    const vault = new Vault(username, state, await dataKey(raw));
    await vault.commit(state);
    return vault;
  }

  static async offline(username: string, password: string) {
    const state = await read(username);
    if (!state) throw new Error('Sign in online on this device first.');
    try {
      const raw = await open(await offlineKey(password, state.salt), state.wrap, offlineLabel(state.accountId));
      try { return new Vault(username, state, await dataKey(raw)); }
      finally { new Uint8Array(raw).fill(0); }
    } catch {
      throw new Error('This password cannot unlock your local data.');
    }
  }

  private async commit(state: State) {
    await write(this.username, state);
    this.state = state;
  }

  private update<T>(collection: Collection, fn: (rows: State['rows']) => T) {
    return this.serial(async () => {
      const next = structuredClone(this.state);
      const result = fn(next[collection] ??= {});
      await this.commit(next);
      return result;
    });
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.writes.then(work);
    this.writes = operation.then(() => undefined, () => undefined);
    return operation;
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

  private async viewCollection<T>(collection: Collection, decrypt: Decode<T>): Promise<ViewRow<T>[]> {
    const view = await Promise.all(Object.entries(this.state[collection] ?? {}).map(async ([id, row]): Promise<ViewRow<T>> => {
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
    }));
    return view.filter(row => row.local || row.pending || row.conflict);
  }

  view() { return this.viewCollection('rows', openWeight); }

  training() { return this.viewCollection('trainingRows', openTraining); }

  days() { return this.viewCollection('dayRows', openDay); }

  async saveDay(id: string, day: TrainingDay | null, stamp?: string) {
    const cipher = day ? await sealDay(this.key, this.accountId, id, day) : null;
    await this.saveCipher('dayRows', id, cipher, stamp);
  }

  async saveWorkout(changes: WorkoutChange[]) {
    const entries = await Promise.all(changes.map(async ({ id, entry, stamp }) => ({
      id, stamp, cipher: entry ? await sealTraining(this.key, this.accountId, id, entry) : null,
    })));
    return this.update('trainingRows', rows => {
      const stamps: Record<string, string | null> = {};
      for (const { id, cipher, stamp } of entries) {
        const current = rows[id];
        if ((current ? revision(current) : null) !== stamp) {
          throw new WorkoutChangedError('This workout changed. Review it under Training or start a new workout.');
        }
        setDraft(rows, id, cipher);
        stamps[id] = rows[id] ? revision(rows[id]) : null;
      }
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

  private async saveCipher(collection: Collection, id: string, cipher: string | null, stamp?: string) {
    await this.update(collection, rows => {
      if (stamp !== undefined && (!rows[id] || revision(rows[id]) !== stamp)) {
        throw new Error('This entry changed. Open it again.');
      }
      setDraft(rows, id, cipher);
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
