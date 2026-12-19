import { readonly, ref } from 'vue';
import { bridgeRequest } from '../../platform/android';
import { readPreference, writePreference } from '../../storage/preferences';

const androidPreference = '/preferences/dark-mode';
type Theme = 'light' | 'dark';

async function nativeTheme(dark?: boolean): Promise<unknown> {
  const { status, content } = await bridgeRequest(dark === undefined ? 'GET' : 'POST', androidPreference, dark);
  if (status !== 200) throw new Error('Could not access Android theme preferences.');
  return content ? JSON.parse(content) : undefined;
}

const currentTheme = ref<Theme>('light');
const saving = ref(false);
export const theme = readonly(currentTheme);
export const savingTheme = readonly(saving);
export const themeSaveFailed = ref(false);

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
    if (window.HybridWebView) {
      const dark = await nativeTheme();
      if (typeof dark === 'boolean') {
        applyTheme(dark ? 'dark' : 'light');
        return;
      }
    }
    saved = await readPreference('theme');
    if (window.HybridWebView && (saved === 'dark' || saved === 'light')) {
      await nativeTheme(saved === 'dark');
    }
  } catch {
    // Keep a readable legacy choice if migration fails and retry it on the next launch.
  }
  applyTheme(saved === 'dark' ? 'dark' : 'light');
}

export async function setTheme(next: Theme) {
  if (saving.value || (next === currentTheme.value && !themeSaveFailed.value)) return;
  saving.value = true;
  themeSaveFailed.value = false;
  try {
    if (window.HybridWebView) {
      await nativeTheme(next === 'dark');
    } else {
      await writePreference('theme', next);
    }
  } catch {
    themeSaveFailed.value = true;
    if (window.HybridWebView) return;
  } finally {
    saving.value = false;
  }
  applyTheme(next);
}

export function toggleTheme() {
  return setTheme(currentTheme.value === 'dark' ? 'light' : 'dark');
}
