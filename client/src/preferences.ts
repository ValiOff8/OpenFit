const store = 'settings';
let database: Promise<IDBDatabase> | undefined;

function openPreferences() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('openfit-preferences', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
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

export async function readPreference(key: string) {
  const db = await openPreferences();
  return new Promise<unknown>((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function writePreference(key: string, value: string) {
  const db = await openPreferences();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite', { durability: 'strict' });
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.objectStore(store).put(value, key);
  });
}
