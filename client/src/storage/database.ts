import type { DisplaySettings } from './backup';

const profileStore = 'vaults';
const profileKey = '@device';
const collections = ['weights', 'training', 'days', 'calories'] as const;
type Collection = typeof collections[number];

export interface Profile {
  version: 2;
  vaultId: string;
  deviceKey: CryptoKey;
  planPreferencesCipher?: string;
  heightCipher?: string;
  workoutCipher?: string;
  tutorialCipher?: string;
  pendingDisplaySettings?: DisplaySettings;
}

export interface EncryptedRow {
  id: string;
  cipher: string;
  order: number;
}

export interface Change {
  id: string;
  cipher: string | null;
}

type Updates = Partial<Record<Collection, Change[]>> & { profile?: Profile };
type Replacement = Record<Collection, Change[]> & { profile: Profile };

type LegacyRows = Record<string, { entry: { cipher: string } }>;
interface LegacyProfile extends Omit<Profile, 'version' | 'vaultId'> {
  version: 1;
  accountId: string;
  rows: LegacyRows;
  trainingRows?: LegacyRows;
  dayRows?: LegacyRows;
  calorieRows?: LegacyRows;
}

// IndexedDB rolls back the entire upgrade, including the old profile, if any write fails.
// Keep the original key, encryption labels and row order so open workouts can resume.
function upgrade(request: IDBOpenDBRequest, oldVersion: number) {
  const db = request.result;
  for (const name of collections) db.createObjectStore(name, { keyPath: 'id' });
  if (oldVersion === 0) {
    db.createObjectStore(profileStore);
    return;
  }

  const transaction = request.transaction!;
  const profiles = transaction.objectStore(profileStore);
  const existing = profiles.get(profileKey);
  existing.onsuccess = () => {
    const old: LegacyProfile | undefined = existing.result;
    if (old === undefined) return;
    if (old.version !== 1 || !old.accountId || !old.deviceKey || !old.rows) {
      transaction.abort();
      return;
    }

    const { accountId, rows, trainingRows, dayRows, calorieRows, ...settings } = old;
    const history = { weights: rows, training: trainingRows, days: dayRows, calories: calorieRows };
    for (const name of collections) {
      const store = transaction.objectStore(name);
      let order = 0;
      for (const [id, row] of Object.entries(history[name] ?? {})) {
        if (!row.entry?.cipher) {
          transaction.abort();
          return;
        }
        store.add({ id, cipher: row.entry.cipher, order: order++ });
      }
    }
    const profile: Profile = { ...settings, version: 2, vaultId: accountId };
    profiles.put(profile, profileKey);
  };
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('openfit-v1', 2);
    request.onupgradeneeded = event => upgrade(request, event.oldVersion);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function claimVault(): Promise<() => void> {
  if (!navigator.locks) throw new Error('This browser version lacks support for local storage.');
  return new Promise((resolve, reject) => {
    void navigator.locks.request('openfit-v1:' + profileKey, { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error('OpenFit is already open in another window.'));
      return new Promise<void>(release => resolve(release));
    }).catch(reject);
  });
}

export class DeviceDatabase {
  private nextOrder = 0;
  readonly weights = new Map<string, EncryptedRow>();
  readonly training = new Map<string, EncryptedRow>();
  readonly days = new Map<string, EncryptedRow>();
  readonly calories = new Map<string, EncryptedRow>();

  private constructor(private readonly db: IDBDatabase, public profile: Profile) {}

  static async open() {
    const unlock = await claimVault();
    let db: IDBDatabase | undefined;
    function release() {
      db?.close();
      unlock();
    }

    try {
      db = await openDatabase();
      db.onversionchange = release;
      const profiles = db.transaction(profileStore).objectStore(profileStore);
      const profile = await read<Profile | undefined>(profiles.get(profileKey));
      if (!profile) {
        const deviceKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const database = new DeviceDatabase(db, { version: 2, vaultId: crypto.randomUUID(), deviceKey });
        await database.save({ profile: database.profile });
        return { database, release, firstLaunch: true };
      }

      if (profile.version !== 2 || !profile.deviceKey || !profile.vaultId) {
        throw new Error('Unknown local storage version.');
      }
      const database = new DeviceDatabase(db, profile);
      const transaction = db.transaction([...collections]);
      await Promise.all(collections.map(name => database.loadCollection(transaction, name)));
      return { database, release, firstLaunch: false };
    } catch (error) {
      release();
      throw error;
    }
  }

  private async loadCollection(transaction: IDBTransaction, name: Collection) {
    const rows = await read<EncryptedRow[]>(transaction.objectStore(name).getAll());
    // IndexedDB returns records by ID. The app and JSON exports use insertion order.
    rows.sort((a, b) => a.order - b.order);
    for (const row of rows) {
      this[name].set(row.id, row);
      this.nextOrder = Math.max(this.nextOrder, row.order + 1);
    }
  }

  save(updates: Updates) {
    return this.write(updates, false);
  }

  replaceAll(replacement: Replacement) {
    return this.write(replacement, true);
  }

  private async write(updates: Updates, replace: boolean) {
    const changed = collections.filter(name => updates[name] !== undefined);
    const transaction = this.db.transaction([profileStore, ...changed], 'readwrite', { durability: 'strict' });
    const completed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('Local save was interrupted.'));
    });
    const written: { name: Collection; id: string; row?: EncryptedRow }[] = [];
    let nextOrder = replace ? 0 : this.nextOrder;

    try {
      if (updates.profile) transaction.objectStore(profileStore).put(updates.profile, profileKey);
      for (const name of changed) {
        const store = transaction.objectStore(name);
        if (replace) store.clear();
        for (const { id, cipher } of updates[name] ?? []) {
          if (cipher === null) {
            store.delete(id);
            written.push({ name, id });
          } else {
            const previous = replace ? undefined : this[name].get(id);
            const order = previous ? previous.order : nextOrder++;
            const row = { id, cipher, order };
            store.put(row);
            written.push({ name, id, row });
          }
        }
      }
    } catch (error) {
      // Synchronous failures (for example a cloning error) must also roll back earlier puts.
      try {
        transaction.abort();
      } catch {
        // A failed request may already have aborted the transaction.
      }
      await completed.catch(() => {});
      throw error;
    }
    await completed;

    // Publish changes only after the history and its matching draft are durable.
    if (updates.profile) this.profile = updates.profile;
    if (replace) {
      for (const name of collections) this[name].clear();
    }
    for (const { name, id, row } of written) {
      if (row) this[name].set(id, row);
      else this[name].delete(id);
    }
    this.nextOrder = nextOrder;
  }
}
