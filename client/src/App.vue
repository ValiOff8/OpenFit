<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue';
import { api, ApiError } from './api';
import { credential, login, type Session } from './auth';
import { base64, random, type Weight } from './crypto';
import { claimVault, Vault, type ViewRow } from './vault';

type Mode = 'login' | 'register' | 'recover';
type PendingAccount = { code: string; submit: () => Promise<void>; discard: () => void };
const mode = ref<Mode>('login');
const username = ref('');
const password = ref('');
const code = ref('');
const busy = ref(false);
const syncing = ref(false);
const error = ref('');
const offlineWarning = ref(false);
const status = ref('');
const pendingAccount = shallowRef<PendingAccount>();
const vault = shallowRef<Vault>();
const rows = ref<ViewRow[]>([]);
const accountName = ref('');
const weight = ref('');
const date = ref('');
const editing = ref<ViewRow>();
const changePassword = ref(false);
const oldPassword = ref('');
const newPassword = ref('');
let token = '';
let reconnectPassword = '';
let release: (() => void) | undefined;

const headings: Record<Mode, string> = { login: 'Anmelden', register: 'Konto erstellen', recover: 'Konto wiederherstellen' };
const formatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const sorted = computed(() => [...rows.value].sort((a, b) => {
  if (a.conflict !== b.conflict) return Number(b.conflict) - Number(a.conflict);
  return Date.parse(b.local?.measuredAt ?? b.remote?.measuredAt ?? '1970-01-01') -
    Date.parse(a.local?.measuredAt ?? a.remote?.measuredAt ?? '1970-01-01');
}));
const latest = computed(() => sorted.value.filter(row => row.local).sort((a, b) =>
  Date.parse(b.local!.measuredAt) - Date.parse(a.local!.measuredAt))[0]?.local);
const pendingCount = computed(() => rows.value.filter(row => row.pending).length);

function toInput(iso: string) {
  const local = new Date(iso);
  return new Date(local.valueOf() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function formatWeight(value: Weight) { return formatter.format(value.grams / 1000) + ' kg'; }
function formatDate(value: Weight) { return dateFormat.format(new Date(value.measuredAt)); }
function resetForm() {
  editing.value = undefined;
  weight.value = '';
  date.value = toInput(new Date().toISOString());
}
function selectMode(value: Mode) {
  mode.value = value;
  error.value = '';
  password.value = '';
  code.value = '';
}
function describeError(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Die Änderung konnte nicht gespeichert werden.';
}

async function action(work: () => Promise<void>, syncAfter = false) {
  if (busy.value || syncing.value) return;
  busy.value = true;
  error.value = '';
  let finished = false;
  try { await work(); finished = true; }
  catch (reason) { error.value = describeError(reason); }
  finally { busy.value = false; }
  if (finished && syncAfter) void sync();
}

async function unlockOnline(user: string, pass: string, session: Session, raw: BufferSource) {
  vault.value = await Vault.online(user, session.accountId, pass, raw);
  accountName.value = user;
  token = session.token;
  reconnectPassword = '';
  password.value = '';
  code.value = '';
  status.value = 'Synchronisierung ausstehend';
  await refresh();
}

async function refresh() { rows.value = await vault.value?.view() ?? []; }

async function submitAuth() {
  await action(async () => {
    const user = username.value.trim().toLowerCase();
    const pass = password.value;
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(user)) throw new Error('Der Benutzername braucht 3 bis 32 Zeichen (a–z, 0–9, Punkt, Unterstrich oder Bindestrich).');
    if (mode.value !== 'login' && pass.length < 12) throw new Error('Verwende mindestens 12 Zeichen für dein Passwort.');
    release = await claimVault(user);
    try {
      if (mode.value === 'login') {
        try {
          const session = await login(user, pass, 'password');
          try { await unlockOnline(user, pass, session, session.raw); }
          finally { new Uint8Array(session.raw).fill(0); }
        } catch (reason) {
          if (!(reason instanceof ApiError) || reason.status !== 0) throw reason;
          vault.value = await Vault.offline(user, pass);
          accountName.value = user;
          reconnectPassword = pass;
          password.value = '';
          status.value = 'Offline';
          await refresh();
        }
      } else {
        const recovering = mode.value === 'recover';
        const recoveryCode = code.value.trim();
        if (recovering && !/^[A-Za-z0-9_-]{43}$/.test(recoveryCode)) throw new Error('Der Wiederherstellungscode ist ungültig.');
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

async function sync() {
  if (!vault.value || busy.value || syncing.value) return;
  if (!token && !reconnectPassword) {
    status.value = 'Zum Synchronisieren erneut anmelden';
    return;
  }
  if (!window.HybridWebView && !navigator.onLine) { status.value = 'Offline'; return; }
  syncing.value = true;
  status.value = 'Synchronisiere …';
  try {
    if (!token) {
      const session = await login(accountName.value, reconnectPassword, 'password');
      new Uint8Array(session.raw).fill(0);
      if (session.accountId !== vault.value.accountId) throw new ApiError(401);
      token = session.token;
      reconnectPassword = '';
    }
    await vault.value.sync(token);
    status.value = 'Synchronisiert';
  } catch (reason) {
    if (reason instanceof ApiError && reason.status === 401) {
      token = '';
      reconnectPassword = '';
      status.value = 'Zum Synchronisieren erneut anmelden';
    } else if (reason instanceof ApiError && reason.status === 0) status.value = 'Offline';
    else {
      status.value = 'Synchronisierung fehlgeschlagen';
      error.value = describeError(reason);
    }
  } finally {
    try { await refresh(); }
    catch (reason) { error.value = describeError(reason); }
    syncing.value = false;
  }
}

function lock() {
  if (busy.value || syncing.value) return;
  const previous = token;
  token = '';
  reconnectPassword = '';
  vault.value = undefined;
  rows.value = [];
  accountName.value = '';
  status.value = '';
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
  weight.value = initial ? formatter.format(initial.grams / 1000) : '';
  date.value = initial ? toInput(initial.measuredAt) : toInput(new Date().toISOString());
  document.getElementById('weight')?.focus();
}

function saveWeight() {
  void action(async () => {
    const input = weight.value.trim().replace(',', '.');
    const grams = Math.round(Number(input) * 1000);
    const measured = new Date(date.value);
    if (!/^\d{1,3}(\.\d{1,3})?$/.test(input) || grams < 100 || grams > 500_000 ||
        !Number.isFinite(measured.valueOf())) throw new Error('Gib ein Gewicht zwischen 0,1 und 500 kg und einen gültigen Zeitpunkt ein.');
    await vault.value!.save(editing.value?.id ?? crypto.randomUUID(), { grams, measuredAt: measured.toISOString() }, editing.value?.stamp);
    resetForm();
    await refresh();
  }, true);
}

function remove(row: ViewRow) {
  if (!window.confirm('Diesen Gewichtseintrag löschen?')) return;
  void action(async () => {
    await vault.value!.save(row.id, null, row.stamp);
    if (editing.value?.id === row.id) resetForm();
    await refresh();
  }, true);
}

function useServer(row: ViewRow) {
  void action(async () => {
    await vault.value!.useServer(row.id, row.stamp);
    if (editing.value?.id === row.id) resetForm();
    await refresh();
  }, true);
}

function submitPasswordChange() {
  void action(async () => {
    const pass = newPassword.value;
    if (pass.length < 12) throw new Error('Verwende mindestens 12 Zeichen für dein neues Passwort.');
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

function offline() { if (vault.value) status.value = 'Offline'; }
function offlineUnavailable() { offlineWarning.value = true; }
let interval: number;
onMounted(() => {
  resetForm();
  window.addEventListener('online', sync);
  window.addEventListener('offline', offline);
  window.addEventListener('openfit-offline-unavailable', offlineUnavailable);
  interval = window.setInterval(() => {
    if (document.visibilityState === 'visible') void sync();
  }, 5000);
});
onUnmounted(() => {
  clearInterval(interval);
  window.removeEventListener('online', sync);
  window.removeEventListener('offline', offline);
  window.removeEventListener('openfit-offline-unavailable', offlineUnavailable);
  release?.();
});
</script>

<template>
  <div class="shell">
    <header class="top">
      <div class="brand"><img src="/icon.svg" width="36" height="36" alt="">OpenFit</div>
      <button v-if="vault" class="quiet" type="button" :disabled="busy || syncing" @click="lock">Sperren</button>
    </header>

    <main>
      <p v-if="offlineWarning" class="notice" role="status">Die Browser-App konnte nicht für einen Offline-Neustart gespeichert werden.</p>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>

      <section v-if="pendingAccount" class="auth card" aria-labelledby="recovery-heading">
        <h1 id="recovery-heading">Wiederherstellungscode sichern</h1>
        <p>Speichere diesen Code an einem sicheren Ort. Damit kannst du deinen Verlauf auf einem neuen Gerät wieder öffnen.</p>
        <output class="code" data-testid="recovery-code">{{ pendingAccount.code }}</output>
        <p>Wenn Passwort und Code verloren gehen, können wir deine Einträge nicht wiederherstellen.</p>
        <button type="button" :disabled="busy" @click="confirmAccount">Code gesichert · Weiter</button>
        <button class="quiet" type="button" :disabled="busy" @click="cancelAccount">Abbrechen</button>
      </section>

      <section v-else-if="!vault" class="auth card" aria-labelledby="auth-heading">
        <h1 id="auth-heading">{{ headings[mode] }}</h1>
        <form @submit.prevent="submitAuth">
          <label for="username">Benutzername</label>
          <input id="username" v-model="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required>
          <template v-if="mode === 'recover'">
            <label for="code">Wiederherstellungscode</label>
            <input id="code" v-model="code" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="80" required>
          </template>
          <label for="password">{{ mode === 'recover' ? 'Neues Passwort' : 'Passwort' }}</label>
          <input id="password" v-model="password" type="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" maxlength="128" required>
          <button :disabled="busy">{{ headings[mode] }}</button>
        </form>
        <nav class="auth-links" aria-label="Konto">
          <button v-if="mode !== 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('login')">Zur Anmeldung</button>
          <button v-if="mode === 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('register')">Konto erstellen</button>
          <button v-if="mode === 'login'" type="button" class="quiet" :disabled="busy" @click="selectMode('recover')">Konto wiederherstellen</button>
        </nav>
      </section>

      <template v-else>
        <section class="summary">
          <div>
            <h1>Körpergewicht</h1>
            <p v-if="latest" class="latest">{{ formatWeight(latest) }}</p>
            <p v-if="latest" class="muted">Letzte Messung · {{ formatDate(latest) }}</p>
            <p v-else class="muted">Erfasse dein erstes Gewicht.</p>
          </div>
          <div class="sync">
            <p aria-live="polite">{{ status }}<span v-if="pendingCount"> · {{ pendingCount }} offen</span></p>
            <button type="button" class="quiet" :disabled="busy || syncing" @click="sync">Jetzt synchronisieren</button>
          </div>
        </section>

        <div class="dashboard">
          <section class="card editor" aria-labelledby="editor-heading">
            <h2 id="editor-heading">{{ editing?.conflict ? 'Konflikt bearbeiten' : editing ? 'Eintrag korrigieren' : 'Gewicht erfassen' }}</h2>
            <form @submit.prevent="saveWeight">
              <label for="weight">Gewicht in kg</label>
              <input id="weight" v-model="weight" inputmode="decimal" placeholder="z. B. 72,5" maxlength="7" required>
              <label for="date">Datum und Uhrzeit</label>
              <input id="date" v-model="date" type="datetime-local" required>
              <button :disabled="busy || syncing">{{ editing?.conflict ? 'Als neue Fassung speichern' : 'Eintrag speichern' }}</button>
              <button v-if="editing" type="button" class="quiet" @click="resetForm">Abbrechen</button>
            </form>
          </section>

          <section class="card history" aria-labelledby="history-heading">
            <h2 id="history-heading">Verlauf</h2>
            <p v-if="!sorted.length" class="muted">Hier erscheinen deine Messungen.</p>
            <ul v-else class="entries">
              <li v-for="row in sorted" :key="row.id" :class="{ conflict: row.conflict }">
                <div>
                  <strong>{{ row.local ? formatWeight(row.local) : 'Gelöscht' }}</strong>
                  <small v-if="row.local">{{ formatDate(row.local) }}</small>
                  <small v-if="row.conflict">Konflikt · Server: {{ row.remote ? formatWeight(row.remote) + ' · ' + formatDate(row.remote) : 'gelöscht' }}</small>
                  <small v-else-if="row.pending">Ausstehend</small>
                </div>
                <div class="row-actions">
                  <button v-if="row.local || row.conflict" type="button" class="quiet" :disabled="busy || syncing" @click="edit(row)">{{ row.conflict ? 'Fassung wählen oder bearbeiten' : 'Bearbeiten' }}</button>
                  <button v-if="row.local || row.conflict && row.remote" type="button" class="quiet danger" :disabled="busy || syncing" @click="remove(row)">Löschen</button>
                  <button v-if="row.conflict" type="button" class="quiet" :disabled="busy || syncing" @click="useServer(row)">Serverfassung übernehmen</button>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <section class="account">
          <button type="button" class="quiet" @click="changePassword = !changePassword">{{ changePassword ? 'Passwortformular schließen' : 'Passwort ändern' }}</button>
          <form v-if="changePassword" class="card" @submit.prevent="submitPasswordChange">
            <input type="text" autocomplete="username" hidden :value="accountName">
            <label for="old-password">Aktuelles Passwort</label>
            <input id="old-password" v-model="oldPassword" type="password" autocomplete="current-password" maxlength="128" required>
            <label for="new-password">Neues Passwort</label>
            <input id="new-password" v-model="newPassword" type="password" autocomplete="new-password" maxlength="128" required>
            <button :disabled="busy || syncing">Neues Passwort speichern</button>
          </form>
        </section>
      </template>
    </main>
  </div>
</template>
