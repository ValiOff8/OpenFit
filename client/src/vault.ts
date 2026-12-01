import { api, ApiError } from './api';
import { base64, dataKey, offlineKey, open, openWeight, random, seal, sealWeight, type Weight } from './crypto';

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
}
export interface ViewRow {
  id: string;
  local: Weight | null;
  remote: Weight | null;
  pending: boolean;
  conflict: boolean;
  stamp: string;
}

const storageKey = (username: string) => 'openfit-v1:' + username;
const offlineLabel = (id: string) => 'openfit-v1:offline:' + id;
const hasPending = (row: Row) => !!(row.draft || row.inFlight);
const localCipher = (row: Row) => (row.draft ?? row.inFlight ?? row.entry)?.cipher;
// Uploading or acknowledging the same local value does not invalidate an open editor.
const revision = (row: Row) => JSON.stringify([localCipher(row), row.conflict?.current?.version ?? (row.conflict ? 0 : null)]);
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
    transaction.onabort = () => reject(transaction.error ?? new Error('Der lokale Speichervorgang wurde abgebrochen.'));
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
  if (state?.version !== 1) throw new Error('Unbekannte Version des lokalen Speichers.');
  if (!saved) await write(username, state);
  // Keep old data until the migration is durable, including after an interrupted migration.
  if (legacy !== null) localStorage.removeItem(key);
  return state;
}

export async function claimVault(username: string): Promise<() => void> {
  if (!navigator.locks) throw new Error('Diese Browser-Version unterstützt den lokalen Speicher nicht vollständig.');
  return new Promise((resolve, reject) => {
    void navigator.locks.request(storageKey(username), { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error('Dieses Konto ist bereits in einem anderen Tab geöffnet.'));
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
      throw new Error('Der lokale Speicher gehört zu einem anderen Konto. Verwende für dieses Konto ein separates Browserprofil.');
    }
    const salt = base64(random(16));
    const wrap = await seal(await offlineKey(password, salt), raw, offlineLabel(id));
    const state: State = { version: 1, accountId: id, salt, wrap, rows: old?.rows ?? {} };
    const vault = new Vault(username, state, await dataKey(raw));
    await vault.commit(state);
    return vault;
  }

  static async offline(username: string, password: string) {
    const state = await read(username);
    if (!state) throw new Error('Melde dich auf diesem Gerät zuerst online an.');
    try {
      const raw = await open(await offlineKey(password, state.salt), state.wrap, offlineLabel(state.accountId));
      try { return new Vault(username, state, await dataKey(raw)); }
      finally { new Uint8Array(raw).fill(0); }
    } catch {
      throw new Error('Das Passwort passt nicht zum lokalen Speicher.');
    }
  }

  private async commit(state: State) {
    await write(this.username, state);
    this.state = state;
  }

  private async update(fn: (rows: State['rows']) => void) {
    await this.serial(async () => {
      const next = structuredClone(this.state);
      fn(next.rows);
      await this.commit(next);
    });
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.writes.then(work);
    this.writes = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private prepareChange(id: string): Promise<Change | undefined> {
    return this.serial(async () => {
      const row = this.state.rows[id];
      if (!row || row.conflict) return;
      if (row.inFlight || !row.draft) return row.inFlight;
      const change: Change = {
        operationId: crypto.randomUUID(), entryId: id, baseVersion: row.entry?.version ?? 0, cipher: row.draft.cipher,
      };
      const next = structuredClone(this.state);
      next.rows[id].inFlight = change;
      delete next.rows[id].draft;
      await this.commit(next);
      return change;
    });
  }

  async view(): Promise<ViewRow[]> {
    const view = await Promise.all(Object.entries(this.state.rows).map(async ([id, row]): Promise<ViewRow> => {
      const cipher = localCipher(row);
      const remote = row.conflict?.current?.cipher;
      return {
        id,
        local: cipher ? await openWeight(this.key, this.accountId, id, cipher) : null,
        remote: remote ? await openWeight(this.key, this.accountId, id, remote) : null,
        pending: hasPending(row),
        conflict: !!row.conflict,
        stamp: revision(row),
      };
    }));
    return view.filter(row => row.local || row.pending || row.conflict);
  }

  async save(id: string, weight: Weight | null, stamp?: string) {
    const cipher = weight ? await sealWeight(this.key, this.accountId, id, weight) : null;
    await this.update(rows => {
      if (stamp !== undefined && (!rows[id] || revision(rows[id]) !== stamp)) {
        throw new Error('Der Eintrag hat sich geändert. Öffne ihn erneut.');
      }
      const row = rows[id] ??= {};
      if (row.conflict) {
        row.entry = row.conflict.current ?? undefined;
        delete row.conflict;
      }
      if (!row.entry && !row.inFlight && cipher === null) delete rows[id];
      else row.draft = { cipher };
    });
  }

  async useServer(id: string, stamp: string) {
    await this.update(rows => {
      const current = rows[id];
      if (!current?.conflict || revision(current) !== stamp) throw new Error('Öffne den Konflikt erneut.');
      const entry = current.conflict.current;
      if (entry) rows[id] = { entry };
      else delete rows[id];
    });
  }

  async sync(token: string) {
    for (const id of Object.keys(this.state.rows)) {
      while (true) {
        const change = await this.prepareChange(id);
        if (!change) break;
        try {
          const entry = await api<Entry>('/entries/changes', change, token);
          await this.update(rows => {
            rows[id].entry = entry;
            delete rows[id].inFlight;
          });
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409) throw error;
          const { current } = error.data as { current: Entry | null };
          if (current?.cipher) await openWeight(this.key, this.accountId, id, current.cipher);
          await this.update(rows => {
            rows[id].draft ??= { cipher: change.cipher };
            delete rows[id].inFlight;
            rows[id].conflict = { current };
          });
        }
      }
    }
    const remote = await api<Entry[]>('/entries', undefined, token);
    for (const entry of remote) {
      if (entry.cipher) await openWeight(this.key, this.accountId, entry.id, entry.cipher);
    }
    const changed = remote.filter(entry => {
      const row = this.state.rows[entry.id];
      return !row || (!hasPending(row) && (row.entry?.version ?? 0) < entry.version);
    });
    if (changed.length) await this.update(rows => {
      for (const entry of changed) {
        const row = rows[entry.id];
        if (!row || (!hasPending(row) && (row.entry?.version ?? 0) < entry.version))
          rows[entry.id] = { entry };
      }
    });
  }
}
