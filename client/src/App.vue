<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useAndroidBack } from './androidBack';
import { api, ApiError } from './api';
import type { Session } from './auth';
import { base64, random, type Weight } from './crypto';
import { AccountVault, claimVault, Vault, type ViewRow } from './vault';
import { dateTime, entryTime, toDateInput } from './format';
import { savingTheme, setTheme, theme, themeSaveFailed } from './theme';
import FirstWorkoutTour from './FirstWorkoutTour.vue';
import { provideFeatureTips } from './featureTips';
import { initialTutorial, rememberTutorial, welcome, type TutorialProgress } from './tutorial';
import DataTransfer from './DataTransfer.vue';
import type { BackupData } from './dataBackup';
import ThemeToggle from './ThemeToggle.vue';
import SettingsHeading from './SettingsHeading.vue';
import { formatWeight, parseWeightGrams, savingUnits, setUnitSystem, unitSystem, unitsSaveFailed, weightInput, weightUnit } from './units';
import BmiScale from './BmiScale.vue';
import BodyWeightTrend from './BodyWeightTrend.vue';
import ConfirmDelete from './ConfirmDelete.vue';
import PersonalData from './PersonalData.vue';
import CalorieTracker from './CalorieTracker.vue';
import CalorieSettings from './CalorieSettings.vue';
import { calorieSettingsId, defaultCalorieSettings, type CalorieRecord } from './calories';
import './calories.css';
import WeightEntryForm, { createWeightDraft, type WeightDraft } from './WeightEntryForm.vue';
import HistoryList from './HistoryList.vue';
import ProgressChart from './ProgressChart.vue';
import { bodyMassIndex, trainingSeries } from './progress';
import { maxDayExercises, type DayChange, type TrainingDay, type TrainingRecord, type WeekSchedule, type WorkoutChange } from './training';
import TrainingPanel from './TrainingPanel.vue';
import TrainingDays from './TrainingDays.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import { dayExercise, localToday, planCatalog, type PlanPreferences } from './trainingPlans';
import { templateDays, trainingPlanView } from './trainingDayChoices';
import DayWorkout from './DayWorkout.vue';
import DayHistory from './DayHistory.vue';
import WorkoutHistory from './WorkoutHistory.vue';
import { exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import type { WeightProfile } from './weightSuggestion';
import { beginWorkout, updateWorkoutExercises, type WorkoutAddition, type WorkoutDraft } from './workout';

type Mode = 'login' | 'register' | 'recover';
type SyncPhase = 'waiting' | 'syncing' | 'synced' | 'offline' | 'reauth' | 'failed';
type PendingAccount = { code: string; submit: () => Promise<void>; discard: () => void };
const sections = { home: 'Training', plans: 'Plans & exercises', progress: 'Progress' };
type Section = keyof typeof sections | 'exercises' | 'exercise-progress' | 'overall' | 'calories' | 'calorie-settings' | 'settings' | 'personal' | 'workout';
type VisitedPage = { section: Section; scroll: number; exercise?: string; restore?: () => void };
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
const heightCm = ref<number>();
const calorieRows = ref<ViewRow<CalorieRecord>[]>([]);
const calorieSettingsRow = computed(() => calorieRows.value.find(row => row.id === calorieSettingsId));
const calorieSettings = computed(() => {
  const record = calorieSettingsRow.value?.local;
  return record?.kind === 'settings' ? record : defaultCalorieSettings;
});
const trainingRows = ref<ViewRow<TrainingRecord>[]>([]);
const dayRows = ref<ViewRow<TrainingDay>[]>([]);
const scheduleRow = ref<ViewRow<WeekSchedule>>();
const layout = computed(() => scheduleRow.value?.local ?? scheduleRow.value?.remote ?? undefined);
const planPreferences = ref<PlanPreferences>({ activeId: '', startDates: {} });
const planView = computed(() => trainingPlanView(planCatalog.plans.find(plan => plan.id === planPreferences.value.activeId),
  layout.value, dayRows.value, trainingRows.value));
interface WeekCopy { planId: string; startDate: string; days: TrainingDay[] }
const previousWeek = shallowRef<{ copy: WeekCopy; stamp: string; dayStamps: (string | undefined)[] }>();
const canUndoTemplate = computed(() => !!previousWeek.value && previousWeek.value.stamp === scheduleRow.value?.stamp &&
  planView.value.slots.every((slot, i) => slot.personal?.row.stamp === previousWeek.value!.dayStamps[i]));
const section = ref<Section>('home');
const loadTips = provideFeatureTips();
const tutorial = ref<TutorialProgress>();
const tourPanel = useTemplateRef<InstanceType<typeof FirstWorkoutTour>>('tourPanel');
const practising = computed(() => !!tutorial.value && tutorial.value.step > 0 && tutorial.value.step <= 7);
watch(tutorial, (next, previous) => {
  // Replaying over an active workout must never take precedence over resuming it.
  if (!previous || !vault.value || workout.value) return;
  void rememberTutorial(vault.value.accountId, next).catch(() => {
    error.value = 'Could not save your tutorial progress on this device.';
  });
});
const previousPages = ref<VisitedPage[]>([]);
const trainingProgress = computed(() => section.value === 'exercise-progress' || section.value === 'overall');
const category = computed(() => section.value === 'exercises' ? 'plans'
  : trainingProgress.value || section.value === 'calories' ? 'progress'
  : section.value === 'personal' || section.value === 'calorie-settings' ? 'settings'
  : section.value === 'workout' ? 'home' : section.value);
const exercise = ref('');
const ready = ref(false);
const workout = ref<WorkoutDraft>();
const workoutKey = ref(0);
const dataRevision = ref(0);
const transferActive = ref(false);
const workoutPanel = useTemplateRef<InstanceType<typeof DayWorkout>>('workoutPanel');
const workoutDay = computed(() => workout.value?.source && planView.value.savedWorkoutDay(workout.value.source));
const atWorkoutLimit = computed(() => (workout.value?.entries.length ?? 0) >= maxDayExercises);
const followWorkoutDay = watch([workout, () => workoutDay.value?.stamp, atWorkoutLimit], ([draft]) => {
  const day = workoutDay.value;
  if (!draft || !day) return;
  draft.name = day.name;
  if (draft.source && !('dayId' in draft.source)) draft.source = { dayId: day.id };
  updateWorkoutExercises(draft, day.exercises);
});
// An addition or finish commits its own workout snapshot before applying any incoming plan edits.
watch(() => workoutPanel.value?.deferPlanUpdates, defer => {
  if (defer) followWorkoutDay.pause();
  else followWorkoutDay.resume();
}, { flush: 'sync' });
const daysPanel = useTemplateRef<InstanceType<typeof TrainingDays>>('daysPanel');
const trainingPanel = useTemplateRef<InstanceType<typeof TrainingPanel>>('trainingPanel');
const caloriePanel = useTemplateRef<InstanceType<typeof CalorieTracker>>('caloriePanel');
const weightDialog = useTemplateRef<HTMLDialogElement>('weightDialog');
const exitDialog = useTemplateRef<HTMLDialogElement>('exitDialog');
const accountName = ref('');
const newWeight = ref(createWeightDraft());
const editedWeight = ref(createWeightDraft());
const editing = ref<ViewRow>();
const showWeightSheet = ref(false);
const sheetDraft = computed({
  get: () => editing.value ? editedWeight.value : newWeight.value,
  set: (draft: WeightDraft) => { (editing.value ? editedWeight : newWeight).value = draft; },
});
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
const overallSeries = computed(() => trainingSeries(trainingRows.value, 'day'));
const latest = computed(() => measurements.value[0]);
const latestBmi = computed(() => latest.value && heightCm.value !== undefined
  ? bodyMassIndex(latest.value.grams / 1000, heightCm.value) : undefined);
const syncRows = computed(() => [...rows.value, ...trainingRows.value, ...dayRows.value, ...calorieRows.value, ...(scheduleRow.value ? [scheduleRow.value] : [])]);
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
    try { await loadVault(device.firstLaunch); }
    catch (reason) {
      vault.value = undefined;
      release();
      release = undefined;
      throw reason;
    }
  });
}

async function unlockOnline(user: string, pass: string, session: Session, raw: BufferSource, firstLaunch = false) {
  vault.value = await AccountVault.online(user, session.accountId, pass, raw);
  accountName.value = user;
  token = session.token;
  reconnectPassword = '';
  password.value = '';
  code.value = '';
  phase.value = 'waiting';
  await loadVault(firstLaunch);
}

async function loadVault(firstLaunch = false) {
  if (!await applyImportedSettings()) error.value = 'Could not restore display settings. OpenFit will retry on the next launch.';
  heightCm.value = await vault.value!.heightCm();
  if (!ready.value) {
    const current = vault.value!;
    const [active] = await Promise.all([current.activeWorkout(), loadTips(current.accountId, firstLaunch)]);
    workout.value = active;
    if (workout.value) await selectSection('workout');
    else tutorial.value = await initialTutorial(current.accountId, firstLaunch);
  }
  await refresh();
  ready.value = true;
}

function applyImportedSettings() {
  return vault.value!.applyImportedSettings(async settings => {
    await setUnitSystem(settings.units);
    await setTheme(settings.theme);
    return !themeSaveFailed.value && !unitsSaveFailed.value;
  }).catch(() => false);
}

async function restoreData(data: BackupData) {
  if (syncing.value) throw new Error('Wait for sync to finish and try again.');
  let message = 'Data imported.';
  const restored = await action(async () => {
    const current = vault.value!;
    await current.importData(data);
    workout.value = undefined;
    workoutKey.value++;
    dataRevision.value++;
    previousWeek.value = undefined;
    previousPages.value = [];
    exercise.value = '';
    editing.value = undefined;
    newWeight.value = createWeightDraft();
    await nextTick();
    heightCm.value = await current.heightCm();
    await refresh();
    workout.value = await current.activeWorkout();
    if (!await applyImportedSettings()) message = 'Data imported. OpenFit will retry your display settings on the next launch.';
  }, true);
  if (!restored) throw new Error(error.value || 'OpenFit is busy. Try importing again.');
  return message;
}

async function refresh() {
  const incoming = ++refreshId;
  const current = vault.value;
  const [weights, training, days, preferences, calories] = current
    ? await Promise.all([current.view(), current.training(), current.days(), current.planPreferences(), current.calories()])
    : [[], [], { days: [], schedule: undefined }, { activeId: '', startDates: {} }, []];
  if (incoming === refreshId && current === vault.value) {
    rows.value = weights;
    calorieRows.value = calories;
    trainingRows.value = training;
    dayRows.value = days.days;
    scheduleRow.value = days.schedule;
    const active = layout.value;
    planPreferences.value = active ? { ...preferences, activeId: active.planId,
      startDates: { ...preferences.startDates, [active.planId]: active.startDate } } : preferences;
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
          await loadVault();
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
              try { await unlockOnline(user, pass, session, raw, !recovering); }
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

function rememberPage(restore?: () => void) {
  if (!window.HybridWebView) return;
  previousPages.value.push({
    section: section.value, scroll: window.scrollY, restore,
    exercise: section.value === 'exercises' || section.value === 'exercise-progress' ? exercise.value : undefined,
  });
}

async function selectSection(next: Section, previous?: VisitedPage) {
  if (tutorial.value) {
    tutorial.value = undefined;
    window.scrollTo(0, 0);
  }
  if (!previous && next === 'home' && workout.value) next = 'workout';
  if (!previous && next === section.value) return;
  const panel = workoutPanel.value;
  if (panel && !await panel.flush() && !panel.workoutChanged) return;
  if (previous) {
    if (previousPages.value.at(-1) !== previous) return;
    previousPages.value.pop();
    if (previous.exercise !== undefined) exercise.value = previous.exercise;
    previous.restore?.();
  } else {
    if (next === section.value) return;
    rememberPage();
  }
  section.value = next;
  if (previous) await nextTick();
  window.scrollTo(0, previous?.scroll ?? 0);
}

async function exitTutorial(destination?: 'home' | 'plans' | 'free') {
  await selectSection(destination === 'free' ? 'home' : destination ?? section.value);
  await nextTick();
  if (destination === 'free' && !workout.value) daysPanel.value?.pickExercise();
  if (destination === 'plans') daysPanel.value?.browsePlans();
}

function backToCalories() {
  if (section.value !== 'calorie-settings') return;
  const previous = previousPages.value.at(-1);
  return selectSection('calories', previous?.section === 'calories' ? previous : undefined);
}

const leaveApp = useAndroidBack(() => {
  if (!__OPENFIT_OFFLINE__ && !vault.value) {
    if (pendingAccount.value) return () => { if (!busy.value) cancelAccount(); };
    if (mode.value !== 'login') return () => { if (!busy.value) selectMode('login'); };
    return;
  }
  if (!ready.value) return;
  return () => {
    if (busy.value) return;
    if (tourPanel.value) return tourPanel.value.back();
    const local = daysPanel.value?.backAction ?? trainingPanel.value?.backAction ?? caloriePanel.value?.backAction;
    if (local) return local();
    const previous = previousPages.value.at(-1);
    if (previous) return selectSection(previous.section, previous);
    exitDialog.value?.showModal();
  };
});

async function lock() {
  if (__OPENFIT_OFFLINE__) return;
  if (busy.value || syncing.value) return;
  if (workoutPanel.value) {
    busy.value = true;
    const saved = await workoutPanel.value.flush();
    busy.value = false;
    if (!saved) return;
  }
  const previous = token;
  token = '';
  reconnectPassword = '';
  syncRequested = false;
  vault.value = undefined;
  tutorial.value = undefined;
  rows.value = [];
  calorieRows.value = [];
  heightCm.value = undefined;
  trainingRows.value = [];
  dayRows.value = [];
  planPreferences.value = { activeId: '', startDates: {} };
  scheduleRow.value = undefined;
  previousWeek.value = undefined;
  previousPages.value = [];
  section.value = 'home';
  ready.value = false;
  exercise.value = '';
  workout.value = undefined;
  accountName.value = '';
  phase.value = 'waiting';
  lastSync.value = undefined;
  syncError.value = '';
  changePassword.value = false;
  oldPassword.value = '';
  newPassword.value = '';
  newWeight.value = createWeightDraft();
  closeWeightSheet();
  selectMode('login');
  release?.();
  release = undefined;
  if (previous) void api('/auth/logout', {}, previous).catch(() => undefined);
}

async function openWeight(row?: ViewRow) {
  editing.value = row;
  if (row) {
    editedWeight.value = createWeightDraft(row.local ?? row.remote);
    editedWeight.value.date ??= toDateInput(new Date().toISOString());
  }
  error.value = '';
  showWeightSheet.value = true;
  await nextTick();
  weightDialog.value?.showModal();
}

function closeWeightSheet() {
  showWeightSheet.value = false;
  editing.value = undefined;
  editedWeight.value = createWeightDraft();
}

function saveHeight(cm?: number) {
  return action(async () => {
    await vault.value!.saveHeightCm(cm);
    heightCm.value = cm;
  });
}

function saveCalorie(id: string, value: CalorieRecord | null, stamp: string | null) {
  return action(async () => {
    await vault.value!.saveCalorie(id, value, stamp);
    await refresh();
  }, true);
}

function useCalorieServer(row: ViewRow<CalorieRecord>) {
  const current = vault.value;
  if (__OPENFIT_OFFLINE__ || !(current instanceof AccountVault)) return Promise.resolve(false);
  return action(async () => {
    await current.useServer(row.id, row.stamp, 'calorieRows');
    await refresh();
  }, true);
}

function saveWeight(draft: WeightDraft, row?: ViewRow) {
  void action(async () => {
    const grams = parseWeightGrams(draft.input, draft.system);
    const original = row?.local ?? row?.remote;
    const measured = entryTime(draft.date, original?.measuredAt);
    if (!Number.isInteger(grams) || grams < 100 || grams > 500_000 || !Number.isFinite(measured.valueOf())) {
      throw new Error(`Enter a weight from ${weightInput(100)} to ${weightInput(500_000)} ${weightUnit.value} and a valid date and time.`);
    }
    await vault.value!.save(row?.id ?? crypto.randomUUID(), { grams, measuredAt: measured.toISOString() }, row?.stamp);
    if (!row) newWeight.value = createWeightDraft();
    weightDialog.value?.close();
    await refresh();
  }, true);
}

function remove(row: ViewRow) {
  void action(async () => {
    await vault.value!.save(row.id, null, row.stamp);
    if (editing.value?.id === row.id) weightDialog.value?.close();
    await refresh();
  }, true);
}

function useServer(row: ViewRow) {
  if (__OPENFIT_OFFLINE__) return;
  const current = vault.value;
  if (!(current instanceof AccountVault)) return;
  void action(async () => {
    await current.useServer(row.id, row.stamp);
    if (editing.value?.id === row.id) weightDialog.value?.close();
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

function currentWeek(): WeekCopy {
  const { activeId, startDates } = planPreferences.value;
  return { planId: activeId, startDate: startDates[activeId] ?? localToday(), days: planView.value.slots.map(slot => slot.day) };
}

function writeWeek(schedule: WeekSchedule | undefined, changes: DayChange[], stamp: string | null, initialDayIds?: Map<string, string>) {
  return action(async () => {
    const dayId = await vault.value!.saveWeek(schedule, stamp, changes, initialDayIds);
    if (dayId && workout.value) workout.value.source = { dayId };
    await refresh();
  }, true);
}

function scheduleFor(planId: string, startDate: string, slots: string[]): WeekSchedule {
  const current = layout.value;
  const inactiveSlots = { ...current?.inactiveSlots };
  if (current && current.planId !== planId) inactiveSlots[current.planId] = current.slots;
  delete inactiveSlots[planId];
  return { planId, startDate, slots, inactiveSlots };
}

function replaceWeek(copy: WeekCopy, stamp: string | null, order?: number[]) {
  const current = layout.value;
  const existing = current?.planId === copy.planId ? current.slots : current?.inactiveSlots?.[copy.planId] ?? [];
  const rows = new Map(dayRows.value.map(row => [row.id, row]));
  for (const id of [...(current?.slots ?? []), ...existing]) {
    const row = rows.get(id);
    if (!row?.local || row.conflict) {
      error.value = row?.conflict ? 'Resolve the training day conflict before changing templates.' : 'Your training days are still syncing. Try again after sync.';
      return Promise.resolve(false);
    }
  }
  const slots = copy.days.map((_, i) => existing[i] ?? crypto.randomUUID());
  const changes: DayChange[] = copy.days.map((day, i) => ({ id: slots[i], day: { ...day, weekly: true }, stamp: rows.get(slots[i])?.stamp ?? null }));
  const initialDayIds = !current && workout.value && copy.planId === planPreferences.value.activeId
    ? new Map(slots.map((id, i) => [planView.value.slots[order?.[i] ?? i].value, id])) : undefined;
  return writeWeek(scheduleFor(copy.planId, copy.startDate, slots), changes, stamp, initialDayIds);
}

async function chooseTemplate(preferences: PlanPreferences, apply = true) {
  if (scheduleRow.value?.conflict) return false;
  const planId = preferences.activeId;
  const startDate = preferences.startDates[planId] ?? localToday();
  const stamp = scheduleRow.value?.stamp ?? null;
  if (!apply) {
    if (!layout.value) return savePlanPreferences(preferences);
    return writeWeek({ ...layout.value, startDate }, [], stamp);
  }
  const previous = currentWeek();
  const template = planCatalog.plans.find(item => item.id === planId);
  if (!await replaceWeek({ planId, startDate, days: templateDays(template) }, stamp)) return false;
  previousWeek.value = { copy: previous, stamp: scheduleRow.value!.stamp,
    dayStamps: planView.value.slots.map(slot => slot.personal?.row.stamp) };
  return true;
}

async function undoTemplate() {
  const previous = previousWeek.value;
  if (!previous || !canUndoTemplate.value) return;
  const { planId, startDate } = previous.copy;
  const retained = layout.value?.inactiveSlots?.[planId];
  const restored = retained ? await writeWeek(scheduleFor(planId, startDate, retained), [], previous.stamp)
    : await replaceWeek(previous.copy, previous.stamp);
  if (restored) previousWeek.value = undefined;
}

async function saveWeekday(index: number, day: TrainingDay, dayStamp: string | null, stamp: string | null) {
  const slot = planView.value.slots[index];
  if (!slot || (slot.personal?.row.stamp ?? null) !== dayStamp || (scheduleRow.value?.stamp ?? null) !== stamp) {
    error.value = 'Your plan changed. Reopen the day and try again.';
    return false;
  }
  if (layout.value) return writeWeek(undefined, [{ id: slot.value, day, stamp: dayStamp }], stamp);
  const copy = currentWeek();
  copy.days[index] = day;
  return replaceWeek(copy, stamp);
}

function rearrangeWeek(order: number[], stamp: string | null) {
  const size = planView.value.slots.length;
  if (order.length !== size || new Set(order).size !== size || order.some(i => !Number.isInteger(i) || i < 0 || i >= size)) {
    error.value = 'Your plan changed. Try moving the day again.';
    return Promise.resolve(false);
  }
  if (layout.value) return writeWeek({ ...layout.value, slots: order.map(i => layout.value!.slots[i]) }, [], stamp);
  const copy = currentWeek();
  return replaceWeek({ ...copy, days: order.map(i => copy.days[i]) }, stamp, order);
}

function startWorkout(draft: WorkoutDraft) {
  if (workout.value) return selectSection('home');
  return action(async () => {
    await vault.value!.saveWorkout([], draft);
    workout.value = draft;
    await selectSection('workout');
    exercise.value = draft.selected;
  });
}

function startExercise(item: ExerciseChoice) {
  return startWorkout({ ...beginWorkout('Free workout', [dayExercise({ id: item.id, name: exerciseOptionLabel(item) })]), overview: false });
}

function finishWorkout(summary?: WorkoutDraft, nextWorkout?: WorkoutDraft) {
  return action(async () => {
    const result = await vault.value!.finishWorkout(nextWorkout);
    workout.value = nextWorkout;
    // A completed workout must never be reopened by Back.
    previousPages.value = previousPages.value.filter(page => page.section !== 'workout');
    if (nextWorkout) {
      workoutKey.value++;
      exercise.value = nextWorkout.selected;
    } else {
      if (previousPages.value.at(-1)?.section === 'home') previousPages.value.pop();
      section.value = 'home';
      await nextTick();
      daysPanel.value?.afterWorkout(result?.measuredAt, result?.changed ? undefined : summary);
    }
    if (result?.changed) error.value = 'This workout changed elsewhere. Check Progress for the latest saved sets.';
    window.scrollTo(0, 0);
    await refresh();
  }, true);
}

function saveWeightProfile(id: string, profile?: WeightProfile) {
  const weightProfiles = { ...planPreferences.value.weightProfiles };
  if (profile) weightProfiles[id] = profile;
  else delete weightProfiles[id];
  return savePlanPreferences({ ...planPreferences.value, weightProfiles });
}

async function saveWorkout(changes: WorkoutChange[], draft: WorkoutDraft, addition?: WorkoutAddition) {
  const current = vault.value;
  if (!current) throw new Error(__OPENFIT_OFFLINE__ ? 'Open local storage to save this workout.' : 'Unlock your account to save this workout.');
  const stamps = await current.saveWorkout(changes, draft, addition);
  if (section.value === 'workout') exercise.value = draft.selected;
  if (!changes.length && !addition?.custom) return stamps;
  try { await refresh(); }
  catch (reason) { error.value = describeError(reason); }
  if (!__OPENFIT_OFFLINE__) {
    syncRequested = true;
    if (!syncing.value && !busy.value) void sync();
  }
  return stamps;
}

async function useDayServer(row: Pick<ViewRow<TrainingDay>, 'id' | 'stamp'>) {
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
    if ((await workoutPanel.value?.flush()) === false) return;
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
function flushOnHide() { void workoutPanel.value?.flush(); }
function visibilityChanged() {
  if (document.visibilityState === 'hidden') flushOnHide();
  else if (workout.value && !tutorial.value && !transferActive.value && !document.querySelector('dialog[open]')) {
    if (section.value === 'workout') workoutPanel.value?.revealSet();
    else void selectSection('home');
  }
}
let interval: number | undefined;
onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('pagehide', flushOnHide);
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
  document.removeEventListener('visibilitychange', visibilityChanged);
  window.removeEventListener('pagehide', flushOnHide);
  release?.();
});
</script>

<template>
  <div class="shell">
    <header class="top">
      <div class="brand"><img :src="theme === 'dark' ? './icon-dark.svg' : './icon.svg'" width="36" height="36" alt="">OpenFit</div>
      <div v-if="vault" class="top-actions">
        <button v-if="section === 'calorie-settings'" class="quiet" type="button" @click="backToCalories">Back to calories</button>
        <button v-else class="quiet" type="button" :aria-pressed="!tutorial && category === 'settings'" :disabled="practising"
          @click="selectSection(section === 'calories' ? 'calorie-settings' : 'settings')">Settings</button>
        <button v-if="!localOnly" class="quiet" type="button" :disabled="busy || syncing" @click="lock">Lock</button>
      </div>
    </header>

    <main :class="{ tracking: ready, focused: category !== 'progress' || section === 'calories' }">
      <p v-if="themeSaveFailed" class="notice error" role="alert">Could not save your theme on this device.</p>
      <p v-if="unitsSaveFailed" class="notice error" role="alert">Could not save your unit preference on this device.</p>
      <p v-if="offlineWarning" class="notice" role="status">The browser could not save the app for offline use.</p>
      <p v-if="error && !weightDialog?.open" class="notice error" role="alert">{{ error }}</p>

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

      <p v-else-if="!ready" role="status">{{ error ? '' : 'Opening local storage…' }}</p>
      <template v-else>
        <nav class="sections" aria-label="Sections">
          <button v-for="(label, key) in sections" :key="key" type="button" class="quiet"
            :aria-current="(tutorial ? 'home' : category) === key ? 'page' : undefined" :disabled="practising"
            :class="{ running: key === 'home' && workout }" @click="selectSection(key)">
            <span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path v-if="key === 'home'" transform="rotate(40 12 12)" d="M7 12h10M4 5h3v14H4zM1 8h3v8H1zM17 5h3v14h-3zM20 8h3v8h-3z"/>
              <path v-else-if="key === 'plans'" d="M12 6Q9 3 2 4V19Q9 18 12 21Q15 18 22 19V4Q15 3 12 6V21"/>
              <path v-else d="M3 16v5m6-10v10m6-7v7m6-14v14M3 10l6-6 6 4 6-6"/>
            </svg></span>{{ label }}
          </button>
        </nav>
        <FirstWorkoutTour v-if="tutorial" ref="tourPanel" v-model="tutorial" :running="!!workout" @exit="exitTutorial" />
        <div v-show="!tutorial" class="screens">
        <template v-if="category === 'plans' || category === 'progress'">
          <h1>{{ sections[category] }}</h1>
          <div class="subnav" role="group" :aria-label="sections[category]">
            <template v-if="category === 'plans'">
              <button type="button" :aria-pressed="section === 'plans'" @click="selectSection('plans')">Plans</button>
              <button type="button" :aria-pressed="section === 'exercises'" @click="selectSection('exercises')">Exercises</button>
            </template>
            <template v-else>
              <button type="button" :aria-pressed="section === 'progress'" @click="selectSection('progress')">Bodyweight</button>
              <button type="button" :aria-pressed="trainingProgress" @click="!trainingProgress && selectSection('exercise-progress')">Training</button>
              <button type="button" :aria-pressed="section === 'calories'" @click="selectSection('calories')">Calories</button>
            </template>
          </div>
          <div v-if="trainingProgress" class="chart-tools training-views">
            <div class="chart-buttons" role="group" aria-label="Training progress">
              <button type="button" class="quiet" :aria-pressed="section === 'exercise-progress'" @click="selectSection('exercise-progress')">By exercise</button>
              <button type="button" class="quiet" :aria-pressed="section === 'overall'" @click="selectSection('overall')">Overall</button>
            </div>
          </div>
        </template>
        <div v-if="section === 'calorie-settings'" class="settings-heading"><h1>Calorie tracking</h1><small>General settings</small></div>
        <SettingsHeading v-else-if="category === 'settings'" />
        <div v-else-if="!localOnly" class="summary day-sync">
          <div class="sync" aria-label="Sync">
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

        <div v-if="category === 'settings' && section !== 'calorie-settings'" class="subnav" role="group" aria-label="Settings">
          <button type="button" :aria-pressed="section === 'settings'" @click="selectSection('settings')">General</button>
          <button type="button" :aria-pressed="section === 'personal'" @click="selectSection('personal')">Personal data</button>
        </div>
        <PersonalData v-if="section === 'personal'" :height-cm="heightCm" :busy="busy" :save="saveHeight" />
        <section v-if="section === 'settings' || section === 'calorie-settings'" class="card settings" aria-label="Settings">
          <template v-if="section === 'settings'">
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
          </template>
          <CalorieSettings :key="dataRevision" :settings="calorieSettings" :stamp="calorieSettingsRow?.stamp ?? null"
            :focused="section === 'calorie-settings'" :busy="busy" :save="saveCalorie" @saved="backToCalories" />
          <template v-if="section === 'settings'">
            <TrainingPlanPicker :preferences="planPreferences" :busy="busy || !!scheduleRow?.conflict" :save="chooseTemplate" :days="dayRows" :training="trainingRows" />
            <DataTransfer v-if="vault" :vault="vault" :busy="busy || syncing || savingUnits || savingTheme" :restore="restoreData"
              @active="transferActive = $event" />
            <button type="button" class="secondary replay-tour" :disabled="busy || transferActive" @click="tutorial = welcome()">Replay tutorial</button>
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
          </template>
        </section>

        <KeepAlive :key="'calories-' + dataRevision">
          <CalorieTracker v-if="section === 'calories'" ref="caloriePanel" :rows="calorieRows" :settings="calorieSettings" :busy="busy"
            :save="saveCalorie" :use-server="useCalorieServer" @settings="selectSection('calorie-settings')" />
        </KeepAlive>
        <ProgressChart v-if="section === 'overall'" daily-totals title="All exercises" subject="All exercises"
          :series="overallSeries" singular="training day" plural="training days"
          empty-message="Log your first set to see progress across all exercises.">
          <template #empty-action>
            <button type="button" class="quiet" @click="selectSection('home')">{{ workout ? 'Return to workout' : 'Go to training' }} ›</button>
          </template>
        </ProgressChart>
        <WorkoutHistory v-if="section === 'overall'" :rows="trainingRows" :active="workout" :busy="busy" @edit="startWorkout" />
        <KeepAlive :key="'exercises-' + dataRevision">
          <TrainingPanel v-if="section === 'exercises' || section === 'exercise-progress'" ref="trainingPanel" v-model:exercise="exercise"
            :progress="section === 'exercise-progress'" :running="!!workout" :rows="trainingRows" :busy="busy"
            :save-record="saveTraining" :use-server="useTrainingServer" @start="startExercise" @navigate="rememberPage"
            @history="selectSection('exercise-progress')" @browse="selectSection('exercises')" />
        </KeepAlive>
        <KeepAlive :key="'days-' + dataRevision">
          <TrainingDays v-if="section === 'home' || section === 'plans'" ref="daysPanel" :library="section === 'plans'" :running="!!workout"
            :days="dayRows" :view="planView" :schedule-row="scheduleRow" :training="trainingRows" :busy="busy" :plan-preferences="planPreferences"
            :choose-template="chooseTemplate" :can-undo="canUndoTemplate" :save-weekday="saveWeekday" :rearrange="rearrangeWeek"
            :save-day="saveDay" :save-exercise="saveTraining" :use-server="useDayServer" @undo="undoTemplate"
            @keep-schedule="layout && scheduleRow && writeWeek(layout, [], scheduleRow.stamp)"
            @exercises="selectSection('exercises')" @home="selectSection('home')" @plans="selectSection('plans')" @start="startWorkout">
            <template #weight>
              <button type="button" class="quiet quick-weight" @click="openWeight()">＋ Log body weight<template
                v-if="latest && toDateInput(latest.measuredAt).startsWith(localToday())"> · {{ formatWeight(latest.grams) }}</template></button>
            </template>
          </TrainingDays>
        </KeepAlive>
        <KeepAlive v-if="workout" :key="workoutKey">
          <DayWorkout v-if="section === 'workout'" ref="workoutPanel" :workout="workout" :history="trainingRows"
            :days="planView.choices"
            :profiles="planPreferences.weightProfiles" :save-profile="saveWeightProfile" :busy="busy"
            :save="saveWorkout" :finish="finishWorkout" @navigate="rememberPage" />
        </KeepAlive>
        <DayHistory v-if="section === 'workout' && workout" :exercises="workout.entries" :rows="trainingRows" />

        <dialog v-if="leaveApp" ref="exitDialog" class="sheet" aria-labelledby="exit-heading">
          <h2 id="exit-heading">Leave OpenFit?</h2>
          <button type="button" @click="exitDialog?.close(); leaveApp()">Leave app</button>
          <button type="button" class="quiet" autofocus @click="exitDialog?.close()">Cancel</button>
        </dialog>
        <dialog v-if="showWeightSheet" ref="weightDialog" class="sheet" aria-labelledby="editor-heading" @close="closeWeightSheet">
          <section class="editor">
            <div class="home-heading">
              <h2 id="editor-heading">{{ editing?.conflict ? 'Resolve conflict' : editing ? 'Edit measurement' : 'Body weight' }}</h2>
              <button type="button" class="quiet" aria-label="Close" @click="weightDialog?.close()">×</button>
            </div>
            <p v-if="error" class="notice error" role="alert">{{ error }}</p>
            <WeightEntryForm id="sheet-weight" v-model="sheetDraft" autofocus :busy="busy" :editing="!!editing"
              :submit-label="editing?.conflict ? 'Save as new version' : 'Save measurement'" @save="saveWeight(sheetDraft, editing)">
              <button v-if="editing" type="button" class="quiet" @click="weightDialog?.close()">Cancel</button>
            </WeightEntryForm>
            <ConfirmDelete v-if="editing && (editing.local || editing.conflict && editing.remote)" :key="editing.id + editing.stamp" label="Delete measurement"
              question="Delete this measurement?" :disabled="busy" @confirm="remove(editing)" />
          </section>

        </dialog>
        <div v-show="section === 'progress'" class="dashboard progress-weight">
          <section v-if="section === 'progress'" class="card weight-log" aria-label="Log body weight">
            <div class="weight-heading">
              <h2>Body weight</h2>
              <strong v-if="latest" class="latest">{{ formatWeight(latest.grams) }}</strong>
            </div>
            <p v-if="latest" class="muted">Latest measurement · {{ formatDate(latest) }}</p>
            <WeightEntryForm id="weight" v-model="newWeight" :busy="busy" submit-label="Log body weight" @save="saveWeight(newWeight)" />
            <BmiScale :value="latestBmi" :has-height="heightCm !== undefined" @add-height="selectSection('personal')" />
          </section>
          <KeepAlive :key="'weight-' + dataRevision">
            <BodyWeightTrend v-if="section === 'progress'" :measurements="measurements" :height-cm="heightCm" />
          </KeepAlive>

          <section v-if="section === 'progress' && sorted.length" class="card history" aria-labelledby="history-heading">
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
                      <button v-if="row.local || row.conflict" type="button" class="quiet" :disabled="busy" @click="openWeight(row)">{{ row.conflict ? 'Review or edit versions' : 'Edit' }}</button>
                      <button v-if="row.conflict" type="button" class="quiet" :disabled="busy" @click="useServer(row)">Use server version</button>
                    </div>
                  </li>
                </ul>
              </template>
            </HistoryList>
          </section>
        </div>
        </div>
      </template>
    </main>
  </div>
</template>
