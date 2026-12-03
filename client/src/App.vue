<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue';
import { api, ApiError } from './api';
import type { Session } from './auth';
import { base64, random, type Weight } from './crypto';
import { AccountVault, claimVault, Vault, type ViewRow } from './vault';
import { dateTime, entryTime, toDateInput } from './format';
import { theme, themeSaveFailed } from './theme';
import ThemeToggle from './ThemeToggle.vue';
import { convertWeightInput, formatWeight, parseWeightGrams, savingUnits, setUnitSystem,
  toDisplayWeight, unitSystem, unitsSaveFailed, weightInput, weightUnit } from './units';
import ConfirmDelete from './ConfirmDelete.vue';
import EntryDate from './EntryDate.vue';
import HistoryList from './HistoryList.vue';
import ProgressChart from './ProgressChart.vue';
import { weeklyWeightAverage, type ChartSeries } from './progress';
import type { TrainingDay, TrainingRecord, WorkoutChange } from './training';
import TrainingPanel from './TrainingPanel.vue';
import TrainingDays from './TrainingDays.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import type { PlanPreferences } from './trainingPlans';

type Mode = 'login' | 'register' | 'recover';
type SyncPhase = 'waiting' | 'syncing' | 'synced' | 'offline' | 'reauth' | 'failed';
type PendingAccount = { code: string; submit: () => Promise<void>; discard: () => void };
const sections = { weight: 'Weight', training: 'Exercises', days: 'Training days' };
const unitOptions = [
  { value: 'metric', label: 'Metric', unit: 'kg' },
  { value: 'imperial', label: 'Imperial', unit: 'lb' },
] as const;
const localOnly = __OPENFIT_OFFLINE__;
const mode = ref<Mode>('login');
const username = ref('');
const password = ref('');
const code = ref('');
const busy = ref(false);
const syncing = ref(false);
const error = ref('');
const offlineWarning = ref(false);
const phase = ref<SyncPhase>('waiting');
const lastSync = ref<string>();
const syncError = ref('');
const pendingAccount = shallowRef<PendingAccount>();
const vault = shallowRef<Vault>();
const rows = ref<ViewRow[]>([]);
const trainingRows = ref<ViewRow<TrainingRecord>[]>([]);
const dayRows = ref<ViewRow<TrainingDay>[]>([]);
const planPreferences = ref<PlanPreferences>({ activeId: '', startDates: {} });
const section = ref<keyof typeof sections | 'settings'>('weight');
const previousSection = ref(section.value);
const trainingDaysPanel = useTemplateRef<InstanceType<typeof TrainingDays>>('trainingDaysPanel');
const accountName = ref('');
const weightDraft = ref({ input: '', system: unitSystem.value });
const weight = computed({
  get: () => convertWeightInput(weightDraft.value.input, weightDraft.value.system),
  set: (input: string) => { weightDraft.value = { input, system: unitSystem.value }; },
});
const date = ref<string | null>(null);
const editing = ref<ViewRow>();
const changePassword = ref(false);
const oldPassword = ref('');
const newPassword = ref('');
let token = '';
let reconnectPassword = '';
let release: (() => void) | undefined;
let refreshId = 0;
let syncRequested = false;

const headings: Record<Mode, string> = { login: 'Sign in', register: 'Create account', recover: 'Recover account' };
const sorted = computed(() => [...rows.value].sort((a, b) => {
  if (a.conflict !== b.conflict) return Number(b.conflict) - Number(a.conflict);
  return Date.parse(b.local?.measuredAt ?? b.remote?.measuredAt ?? '1970-01-01') -
    Date.parse(a.local?.measuredAt ?? a.remote?.measuredAt ?? '1970-01-01');
}));
const measurements = computed(() => rows.value.flatMap(row => row.local ? [{
  ...row.local, id: row.id, pending: row.pending || row.conflict,
}] : []).sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt)));
const weightSeries = computed<ChartSeries[]>(() => [
  { label: 'Measurements', unit: weightUnit.value,
    points: measurements.value.map(({ grams, ...point }) => ({ ...point, value: toDisplayWeight(grams / 1000) })) },
  { label: '7-day average', unit: weightUnit.value,
    points: weeklyWeightAverage(measurements.value).map(point => ({ ...point, value: toDisplayWeight(point.value) })),
    description: 'Each point averages measurements from the previous seven days, including that reading.' },
]);
const latest = computed(() => measurements.value[0]);
const syncRows = computed(() => [...rows.value, ...trainingRows.value, ...dayRows.value]);
const pendingCount = computed(() => syncRows.value.filter(row => row.pending && !row.conflict).length);
const conflictCount = computed(() => syncRows.value.filter(row => row.conflict).length);
const syncStatus = computed(() => {
  const labels = {
    waiting: 'Sync pending',
    syncing: 'Syncing…',
    synced: conflictCount.value ? 'Review conflicts' : pendingCount.value ? 'Sync pending' : 'Synced',
    offline: 'Offline',
    reauth: 'Sign in again to sync',
    failed: 'Sync failed',
  };
  return labels[phase.value];
});

function formatDate(value: Weight) { return dateTime.format(new Date(value.measuredAt)); }
function resetForm() {
  editing.value = undefined;
  weight.value = '';
  date.value = null;
}
function selectMode(value: Mode) {
  mode.value = value;
  error.value = '';
  password.value = '';
  code.value = '';
}
function describeError(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Could not save the change.';
}

async function action(work: () => Promise<void>, syncAfter = false) {
  if (busy.value) return false;
  busy.value = true;
  error.value = '';
  let finished = false;
  try { await work(); finished = true; }
  catch (reason) { error.value = describeError(reason); }
  finally { busy.value = false; }
  if (!__OPENFIT_OFFLINE__) {
    if (finished && syncAfter) syncRequested = true;
    if (syncRequested && !syncing.value) void sync();
  }
  return finished;
}

function openDeviceVault() {
  void action(async () => {
    const device = await Vault.device();
    release = device.release;
    vault.value = device.vault;
    try { await refresh(); }
    catch (reason) {
      vault.value = undefined;
      release();
      release = undefined;
      throw reason;
    }
  });
}

async function unlockOnline(user: string, pass: string, session: Session, raw: BufferSource) {
  vault.value = await AccountVault.online(user, session.accountId, pass, raw);
  accountName.value = user;
  token = session.token;
  reconnectPassword = '';
  password.value = '';
  code.value = '';
  phase.value = 'waiting';
  await refresh();
}

async function refresh() {
  const incoming = ++refreshId;
  const current = vault.value;
  const [weights, training, days, preferences] = current
    ? await Promise.all([current.view(), current.training(), current.days(), current.planPreferences()])
    : [[], [], [], { activeId: '', startDates: {} }];
  if (incoming === refreshId && current === vault.value) {
    rows.value = weights;
    trainingRows.value = training;
    dayRows.value = days;
    planPreferences.value = preferences;
  }
}

async function submitAuth() {
  if (__OPENFIT_OFFLINE__) return;
  await action(async () => {
    const user = username.value.trim().toLowerCase();
    const pass = password.value;
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(user)) throw new Error('Use 3 to 32 characters for your username. Start with a letter (a–z) or number. You can also use periods, underscores and hyphens.');
    if (mode.value !== 'login' && pass.length < 12) throw new Error('Use at least 12 characters for your password.');
    release = await claimVault(user);
    try {
      const { credential, login } = await import('./auth');
      if (mode.value === 'login') {
        try {
          const session = await login(user, pass, 'password');
          try { await unlockOnline(user, pass, session, session.raw); }
          finally { new Uint8Array(session.raw).fill(0); }
        } catch (reason) {
          if (!(reason instanceof ApiError) || reason.status !== 0) throw reason;
          vault.value = await AccountVault.offline(user, pass);
          accountName.value = user;
          reconnectPassword = pass;
          password.value = '';
          phase.value = 'offline';
          await refresh();
        }
      } else {
        const recovering = mode.value === 'recover';
        const recoveryCode = code.value.trim();
        if (recovering && !/^[A-Za-z0-9_-]{43}$/.test(recoveryCode)) throw new Error('Invalid recovery code.');
        const old = recovering ? await login(user, recoveryCode, 'recovery') : undefined;
        const id = old?.accountId ?? crypto.randomUUID();
        const raw = old ? new Uint8Array(old.raw) : random(32);
        try {
          const newCode = base64(random(32));
          const passwordCredential = await credential(user, pass, id, 'password', raw);
          const recoveryCredential = await credential(user, newCode, id, 'recovery', raw);
          pendingAccount.value = {
            code: newCode,
            discard: () => raw.fill(0),
            submit: async () => {
              const credentials = { password: passwordCredential, recovery: recoveryCredential };
              const session = old
                ? await api<Session>('/auth/recover', credentials, old.token)
                : await api<Session>('/auth/registration', { ...credentials, accountId: id, username: user });
              pendingAccount.value = undefined;
              try { await unlockOnline(user, pass, session, raw); }
              finally { raw.fill(0); }
            },
          };
          password.value = '';
          code.value = '';
        } catch (reason) { raw.fill(0); throw reason; }
      }
    } finally {
      if (!vault.value && !pendingAccount.value) {
        release?.();
        release = undefined;
      }
    }
  }, true);
}

function confirmAccount() {
  void action(async () => {
    try { await pendingAccount.value?.submit(); }
    finally {
      if (!vault.value && !pendingAccount.value) {
        release?.();
        release = undefined;
      }
    }
  }, true);
}

function cancelAccount() {
  pendingAccount.value?.discard();
  pendingAccount.value = undefined;
  release?.();
  release = undefined;
  selectMode('login');
}

async function sync(manual = false) {
  if (__OPENFIT_OFFLINE__) return;
  const current = vault.value;
  if (!(current instanceof AccountVault) || busy.value || syncing.value) return;
  syncRequested = false;
  if (!token && !reconnectPassword) {
    phase.value = 'reauth';
    return;
  }
  if (!window.HybridWebView && !navigator.onLine) { phase.value = 'offline'; return; }
  syncing.value = true;
  if (manual || pendingCount.value || phase.value === 'waiting') phase.value = 'syncing';
  syncError.value = '';
  try {
    if (!token) {
      const { login } = await import('./auth');
      const session = await login(accountName.value, reconnectPassword, 'password');
      new Uint8Array(session.raw).fill(0);
      if (session.accountId !== current.accountId) throw new ApiError(401);
      token = session.token;
      reconnectPassword = '';
    }
    await current.sync(token);
    lastSync.value = new Date().toISOString();
    phase.value = window.HybridWebView || navigator.onLine ? 'synced' : 'offline';
  } catch (reason) {
    if (reason instanceof ApiError && reason.status === 401) {
      token = '';
      reconnectPassword = '';
      phase.value = 'reauth';
    } else if (reason instanceof ApiError && reason.status === 0) phase.value = 'offline';
    else {
      phase.value = 'failed';
      syncError.value = describeError(reason);
    }
  } finally {
    try { await refresh(); }
    catch (reason) {
      phase.value = 'failed';
      syncError.value = describeError(reason);
    }
    syncing.value = false;
    if (syncRequested && !busy.value) void sync();
  }
}

async function selectSection(next: typeof section.value) {
  if (next === section.value) return;
  if (trainingDaysPanel.value && !await trainingDaysPanel.value.flushWorkout()) return;
  previousSection.value = section.value;
  section.value = next;
}

async function lock() {
  if (__OPENFIT_OFFLINE__) return;
  if (busy.value || syncing.value) return;
  if (trainingDaysPanel.value) {
    busy.value = true;
    const saved = await trainingDaysPanel.value.flushWorkout();
    busy.value = false;
    if (!saved) return;
  }
  const previous = token;
  token = '';
  reconnectPassword = '';
  syncRequested = false;
  vault.value = undefined;
  rows.value = [];
  trainingRows.value = [];
  dayRows.value = [];
  planPreferences.value = { activeId: '', startDates: {} };
  section.value = 'weight';
  accountName.value = '';
  phase.value = 'waiting';
  lastSync.value = undefined;
  syncError.value = '';
  changePassword.value = false;
  oldPassword.value = '';
  newPassword.value = '';
  resetForm();
  selectMode('login');
  release?.();
  release = undefined;
  if (previous) void api('/auth/logout', {}, previous).catch(() => undefined);
}

function edit(row: ViewRow) {
  editing.value = row;
  const initial = row.local ?? row.remote;
  weightDraft.value = { input: initial ? weightInput(initial.grams, 'metric') : '', system: 'metric' };
  date.value = initial ? toDateInput(initial.measuredAt) : toDateInput(new Date().toISOString());
  document.getElementById('weight')?.focus();
}

function saveWeight() {
  void action(async () => {
    const grams = parseWeightGrams(weightDraft.value.input, weightDraft.value.system);
    const original = editing.value?.local ?? editing.value?.remote;
    const measured = entryTime(date.value, original?.measuredAt);
    if (!Number.isInteger(grams) || grams < 100 || grams > 500_000 || !Number.isFinite(measured.valueOf())) {
      throw new Error(`Enter a weight from ${weightInput(100)} to ${weightInput(500_000)} ${weightUnit.value} and a valid date and time.`);
    }
    await vault.value!.save(editing.value?.id ?? crypto.randomUUID(), { grams, measuredAt: measured.toISOString() }, editing.value?.stamp);
    await refresh();
    resetForm();
  }, true);
}

function remove(row: ViewRow) {
  void action(async () => {
    await vault.value!.save(row.id, null, row.stamp);
    if (editing.value?.id === row.id) resetForm();
    await refresh();
  }, true);
}

function useServer(row: ViewRow) {
  if (__OPENFIT_OFFLINE__) return;
  const current = vault.value;
  if (!(current instanceof AccountVault)) return;
  void action(async () => {
    await current.useServer(row.id, row.stamp);
    if (editing.value?.id === row.id) resetForm();
    await refresh();
  }, true);
}

function saveTraining(id: string, value: TrainingRecord | null, stamp?: string) {
  return action(async () => {
    await vault.value!.saveTraining(id, value, stamp);
    await refresh();
  }, true);
}

async function useTrainingServer(row: ViewRow<TrainingRecord>) {
  if (__OPENFIT_OFFLINE__) return false;
  const current = vault.value;
  if (!(current instanceof AccountVault)) return false;
  return action(async () => {
    await current.useServer(row.id, row.stamp, 'trainingRows');
    await refresh();
  }, true);
}

function saveDay(id: string, value: TrainingDay | null, stamp?: string) {
  return action(async () => {
    await vault.value!.saveDay(id, value, stamp);
    await refresh();
  }, true);
}

function savePlanPreferences(preferences: PlanPreferences) {
  return action(async () => {
    await vault.value!.savePlanPreferences(preferences);
    await refresh();
  });
}

async function saveWorkout(changes: WorkoutChange[]) {
  const current = vault.value;
  if (!current) throw new Error(__OPENFIT_OFFLINE__ ? 'Open local storage to save this workout.' : 'Unlock your account to save this workout.');
  const stamps = await current.saveWorkout(changes);
  try { await refresh(); }
  catch (reason) { error.value = describeError(reason); }
  if (!__OPENFIT_OFFLINE__) {
    syncRequested = true;
    if (!syncing.value && !busy.value) void sync();
  }
  return stamps;
}

async function useDayServer(row: ViewRow<TrainingDay>) {
  if (__OPENFIT_OFFLINE__) return false;
  const current = vault.value;
  if (!(current instanceof AccountVault)) return false;
  return action(async () => {
    await current.useServer(row.id, row.stamp, 'dayRows');
    await refresh();
  }, true);
}

function submitPasswordChange() {
  if (__OPENFIT_OFFLINE__) return;
  if (syncing.value) return;
  void action(async () => {
    if ((await trainingDaysPanel.value?.flushWorkout()) === false) return;
    const pass = newPassword.value;
    if (pass.length < 12) throw new Error('Use at least 12 characters for your new password.');
    const { credential, login } = await import('./auth');
    const current = await login(accountName.value, oldPassword.value, 'password');
    try {
      if (current.accountId !== vault.value!.accountId) throw new ApiError(401);
      const replacement = await credential(accountName.value, pass, current.accountId, 'password', current.raw);
      const session = await api<Session>('/auth/password', replacement, current.token);
      await unlockOnline(accountName.value, pass, session, current.raw);
      changePassword.value = false;
      oldPassword.value = '';
      newPassword.value = '';
    } finally { new Uint8Array(current.raw).fill(0); }
  }, true);
}

function online() { void sync(); }
function offline() { if (vault.value && phase.value !== 'reauth') phase.value = 'offline'; }
function offlineUnavailable() { offlineWarning.value = true; }
function saveWorkoutOnHide() {
  if (document.visibilityState === 'hidden') void trainingDaysPanel.value?.flushWorkout();
}
let interval: number | undefined;
onMounted(() => {
  document.addEventListener('visibilitychange', saveWorkoutOnHide);
  if (__OPENFIT_OFFLINE__) {
    openDeviceVault();
    return;
  }
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  window.addEventListener('openfit-offline-unavailable', offlineUnavailable);
  interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') void sync();
  }, 5000);
});
onUnmounted(() => {
  if (!__OPENFIT_OFFLINE__) {
    clearInterval(interval);
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
    window.removeEventListener('openfit-offline-unavailable', offlineUnavailable);
  }
  document.removeEventListener('visibilitychange', saveWorkoutOnHide);
  release?.();
});
</script>

<template>
  <div class="shell">
    <header class="top">
      <div class="brand"><img :src="theme === 'dark' ? './icon-dark.svg' : './icon.svg'" width="36" height="36" alt="">OpenFit</div>
      <div class="top-actions">
        <ThemeToggle v-if="!vault" />
        <button v-else class="quiet" type="button" :aria-pressed="section === 'settings'" @click="selectSection('settings')">Settings</button>
        <button v-if="!localOnly && vault" class="quiet" type="button" :disabled="busy || syncing" @click="lock">Lock</button>
      </div>
    </header>

    <main>
      <p v-if="themeSaveFailed" class="notice error" role="alert">Could not save your theme on this device.</p>
      <p v-if="unitsSaveFailed" class="notice error" role="alert">Could not save your unit preference on this device.</p>
      <p v-if="offlineWarning" class="notice" role="status">The browser could not save the app for offline use.</p>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>

      <section v-if="!localOnly && pendingAccount" class="auth card" aria-labelledby="recovery-heading">
        <h1 id="recovery-heading">Save your recovery code</h1>
        <p>Keep this code somewhere safe. Use it to recover your history on a new device.</p>
        <output class="code" data-testid="recovery-code">{{ pendingAccount.code }}</output>
        <p>You will need your password or this code to recover your entries on a new device.</p>
        <button type="button" :disabled="busy" @click="confirmAccount">Continue after saving the code</button>
        <button class="quiet" type="button" :disabled="busy" @click="cancelAccount">Cancel</button>
      </section>

      <section v-else-if="!localOnly && !vault" class="auth card" aria-labelledby="auth-heading">
        <h1 id="auth-heading">{{ headings[mode] }}</h1>
        <form @submit.prevent="submitAuth">
          <label for="username">Username</label>
          <input id="username" v-model="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required>
          <template v-if="mode === 'recover'">
            <label for="code">Recovery code</label>
            <input id="code" v-model="code" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="80" required>
          </template>
          <label for="password">{{ mode === 'recover' ? 'New password' : 'Password' }}</label>
          <input id="password" v-model="password" type="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" maxlength="128" required>
          <button :disabled="busy">{{ headings[mode] }}</button>
        </form>
        <nav class="auth-links" aria-label="Account">
          <button v-if="mode !== 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('login')">Back to sign-in</button>
          <button v-if="mode === 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('register')">Create account</button>
          <button v-if="mode === 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('recover')">Recover account</button>
        </nav>
      </section>

      <section v-else-if="!vault" class="card">
        <p v-if="busy || !error" role="status">Opening local storage…</p>
        <button v-else type="button" @click="openDeviceVault">Retry opening local storage</button>
      </section>

      <template v-else>
        <nav class="sections" aria-label="Sections">
          <button v-for="(label, key) in sections" :key="key" type="button" class="quiet"
            :aria-pressed="section === key" @click="selectSection(key)">{{ label }}</button>
        </nav>
        <div v-if="section === 'weight' || section === 'settings' || !localOnly" class="summary" :class="{ 'day-sync': section === 'days' || section === 'training' }">
          <div v-if="section === 'weight'">
            <h1>Body weight</h1>
            <p v-if="latest" class="latest">{{ formatWeight(latest.grams) }}</p>
            <p v-if="latest" class="muted">Latest measurement · {{ formatDate(latest) }}</p>
          </div>
          <h1 v-else-if="section === 'settings'">Settings</h1>
          <div v-if="!localOnly && section !== 'settings'" class="sync" aria-label="Sync">
            <div role="status" class="sync-counts">
              <span class="sync-state" :data-phase="phase" :data-conflicts="conflictCount > 0">{{ syncStatus }}</span>
              <span v-if="pendingCount">{{ pendingCount === 1 ? '1 pending change' : pendingCount + ' pending changes' }}</span>
              <span v-if="conflictCount">{{ conflictCount === 1 ? '1 conflict' : conflictCount + ' conflicts' }}</span>
            </div>
            <p v-if="lastSync" class="sync-time">Last synced · <time :datetime="lastSync">{{ dateTime.format(new Date(lastSync)) }}</time></p>
            <p v-if="syncError" class="sync-error">{{ syncError }}</p>
            <button v-if="phase === 'reauth'" type="button" class="quiet" :disabled="busy || syncing" @click="lock">Sign in again</button>
            <button v-else type="button" class="quiet" :disabled="busy || syncing" @click="sync(true)">Sync now</button>
          </div>
        </div>

        <section v-if="section === 'settings'" class="card settings" aria-label="Settings">
          <ThemeToggle />
          <fieldset class="unit-options" :disabled="savingUnits">
            <legend>Units</legend>
            <label v-for="option in unitOptions" :key="option.value">
              <input type="radio" name="units" :value="option.value" :checked="unitSystem === option.value"
                :aria-labelledby="'unit-' + option.value" :aria-describedby="'unit-symbol-' + option.value"
                @change="setUnitSystem(option.value)">
              <span :id="'unit-' + option.value">{{ option.label }}</span>
              <small :id="'unit-symbol-' + option.value">{{ option.unit }}</small>
            </label>
          </fieldset>
          <TrainingPlanPicker :preferences="planPreferences" :busy="busy" :save="savePlanPreferences" :days="dayRows" :training="trainingRows" />
          <div v-if="!localOnly" class="password-setting">
            <button type="button" class="quiet disclosure" :aria-expanded="changePassword" :aria-controls="changePassword ? 'change-password-form' : undefined"
              @click="changePassword = !changePassword">Change password</button>
            <form v-if="changePassword" id="change-password-form" @submit.prevent="submitPasswordChange">
              <input type="text" autocomplete="username" hidden :value="accountName">
              <label for="old-password">Current password</label>
              <input id="old-password" v-model="oldPassword" type="password" autocomplete="current-password" maxlength="128" required>
              <label for="new-password">New password</label>
              <input id="new-password" v-model="newPassword" type="password" autocomplete="new-password" maxlength="128" required>
              <button :disabled="busy || syncing">Save new password</button>
            </form>
          </div>
        </section>

        <TrainingPanel v-if="section === 'training' || section === 'settings' && previousSection === 'training'"
          v-show="section === 'training'" :rows="trainingRows" :busy="busy" :save-record="saveTraining" :use-server="useTrainingServer" />
        <KeepAlive>
          <TrainingDays v-if="section === 'days'" ref="trainingDaysPanel" :days="dayRows" :training="trainingRows" :busy="busy"
            :plan-preferences="planPreferences" :save-plan-preferences="savePlanPreferences"
            :save-day="saveDay" :save-exercise="saveTraining" :save-workout="saveWorkout" :use-server="useDayServer" @exercises="selectSection('training')" />
        </KeepAlive>

        <div v-if="section === 'weight' || section === 'settings' && previousSection === 'weight'" v-show="section === 'weight'" class="dashboard">
          <section class="card editor" aria-labelledby="editor-heading">
            <h2 id="editor-heading">{{ editing?.conflict ? 'Resolve conflict' : editing ? 'Edit measurement' : sorted.length ? 'Log weight' : 'Log your first measurement' }}</h2>
            <form @submit.prevent="saveWeight">
              <label for="weight">Weight in {{ weightUnit }}</label>
              <input id="weight" v-model="weight" inputmode="decimal" :placeholder="unitSystem === 'metric' ? 'e.g. 72.5' : 'e.g. 160'"
                :maxlength="unitSystem === 'metric' ? 7 : 8" :disabled="busy" required>
              <EntryDate v-model="date" id="date" label="Date and time" :busy="busy" :editing="!!editing" />
              <button :disabled="busy">{{ editing?.conflict ? 'Save as new version' : 'Save measurement' }}</button>
              <button v-if="editing" type="button" class="quiet" @click="resetForm">Cancel</button>
            </form>
            <ConfirmDelete v-if="editing && (editing.local || editing.conflict && editing.remote)" :key="editing.id + editing.stamp" label="Delete measurement"
              question="Delete this measurement?" :disabled="busy" @confirm="remove(editing)" />
          </section>

          <ProgressChart v-if="measurements.length" title="Weight trend" subject="Body weight" :series="weightSeries" />

          <section v-if="sorted.length" class="card history" aria-labelledby="history-heading">
            <HistoryList :items="sorted" label="Weight measurements">
              <template #heading><h2 id="history-heading">History</h2></template>
              <template #default="{ items }">
                <ul class="entries">
                  <li v-for="row in items" :key="row.id" :class="{ conflict: row.conflict }">
                    <div>
                      <strong>{{ row.local ? formatWeight(row.local.grams) : 'Deleted' }}</strong>
                      <small v-if="row.local"><time :datetime="row.local.measuredAt">{{ formatDate(row.local) }}</time></small>
                      <small v-if="row.conflict">Conflict · Server: {{ row.remote ? formatWeight(row.remote.grams) + ' · ' + formatDate(row.remote) : 'deleted' }}</small>
                      <small v-else-if="row.pending" class="entry-status pending">Pending</small>
                      <small v-else-if="!localOnly" class="entry-status">Up to date</small>
                    </div>
                    <div class="row-actions">
                      <button v-if="row.local || row.conflict" type="button" class="quiet" :disabled="busy" @click="edit(row)">{{ row.conflict ? 'Review or edit versions' : 'Edit' }}</button>
                      <button v-if="row.conflict" type="button" class="quiet" :disabled="busy" @click="useServer(row)">Use server version</button>
                    </div>
                  </li>
                </ul>
              </template>
            </HistoryList>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>
