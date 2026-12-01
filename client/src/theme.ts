import { readonly, ref } from 'vue';

const store = 'settings';
type Theme = 'light' | 'dark';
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

const currentTheme = ref<Theme>('light');
const saving = ref(false);
export const theme = readonly(currentTheme);
export const savingTheme = readonly(saving);

function applyTheme(value: Theme) {
  const root = document.documentElement;
  root.dataset.theme = value;
  const background = getComputedStyle(root).getPropertyValue('--page').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  currentTheme.value = value;
  try {
    window.HybridWebView?.SendRawMessage(`openfit:appearance:${value}:${background}`);
  } catch {
    // Keep the web content usable if the native view is no longer available.
  }
}

export async function initializeTheme() {
  let saved: unknown;
  try {
    const db = await openPreferences();
    saved = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get('theme');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    // Use the default theme if storage is unavailable.
  }
  applyTheme(saved === 'dark' ? 'dark' : 'light');
}

export async function toggleTheme() {
  if (saving.value) return;
  saving.value = true;
  const next = currentTheme.value === 'dark' ? 'light' : 'dark';
  try {
    const db = await openPreferences();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite', { durability: 'strict' });
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore(store).put(next, 'theme');
    });
  } catch {
    // Keep the chosen theme for this session if storage is unavailable.
  } finally {
    applyTheme(next);
    saving.value = false;
  }
}
