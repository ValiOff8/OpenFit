<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useAndroidBack } from '../platform/androidBack';
import type { Weight } from '../features/bodyweight/weight';
import { Vault } from '../storage/vault';
import type { SavedRecord } from '../shared/records';
import { dateTime, entryTime, toDateInput } from '../shared/utilities/format';
import { savingTheme, setTheme, theme, themeSaveFailed } from '../features/settings/theme';
import FirstWorkoutTour from '../features/tutorial/FirstWorkoutTour.vue';
import { provideFeatureTips } from '../features/tutorial/featureTips';
import { initialTutorial, rememberTutorial, welcome, type TutorialProgress } from '../features/tutorial/tutorial';
import DataTransfer from '../features/settings/DataTransfer.vue';
import type { BackupData } from '../storage/backup';
import ThemeToggle from '../features/settings/ThemeToggle.vue';
import SettingsHeading from '../features/settings/SettingsHeading.vue';
import { formatWeight, parseWeightGrams, savingUnits, setUnitSystem, unitSystem, unitsSaveFailed, weightInput, weightUnit } from '../features/settings/units';
import BmiScale from '../features/bodyweight/BmiScale.vue';
import BodyWeightTrend from '../features/bodyweight/BodyWeightTrend.vue';
import ConfirmDelete from '../shared/components/ConfirmDelete.vue';
import PersonalData from '../features/settings/PersonalData.vue';
import CalorieTracker from '../features/calories/CalorieTracker.vue';
import CalorieSettings from '../features/calories/CalorieSettings.vue';
import { calorieSettingsId, defaultCalorieSettings, type CalorieRecord } from '../features/calories/calories';
import '../styles/calories.css';
import WeightEntryForm, { createWeightDraft, type WeightDraft } from '../features/bodyweight/WeightEntryForm.vue';
import HistoryList from '../shared/components/HistoryList.vue';
import ProgressChart from '../features/progress/ProgressChart.vue';
import { bodyMassIndex, trainingSeries } from '../features/progress/progress';
import { maxDayExercises, type DayChange, type TrainingDay, type TrainingRecord, type WeekSchedule, type WorkoutChange } from '../features/training/training';
import TrainingPanel from '../features/training/TrainingPanel.vue';
import TrainingDays from '../features/plans/TrainingDays.vue';
import TrainingPlanPicker from '../features/plans/TrainingPlanPicker.vue';
import { dayExercise, localToday, planCatalog, type PlanPreferences } from '../features/plans/trainingPlans';
import { templateDays, trainingPlanView } from '../features/plans/trainingDayChoices';
import DayWorkout from '../features/workouts/DayWorkout.vue';
import DayHistory from '../features/workouts/DayHistory.vue';
import WorkoutHistory from '../features/progress/WorkoutHistory.vue';
import { exerciseOptionLabel, type ExerciseChoice } from '../features/training/exerciseCatalog';
import type { WeightProfile } from '../features/workouts/weightSuggestion';
import { beginWorkout, updateWorkoutExercises, type WorkoutAddition, type WorkoutDraft } from '../features/workouts/workout';

const sections = { home: 'Training', plans: 'Plans & exercises', progress: 'Progress' };
type Section = keyof typeof sections | 'exercises' | 'exercise-progress' | 'overall' | 'calories' | 'calorie-settings' | 'settings' | 'personal' | 'workout';
type VisitedPage = { section: Section; scroll: number; exercise?: string; restore?: () => void };
const unitOptions = [
  { value: 'metric', label: 'Metric', unit: 'kg' },
  { value: 'imperial', label: 'Imperial', unit: 'lb' },
] as const;
const busy = ref(false);
const error = ref('');
const vault = shallowRef<Vault>();
const rows = ref<SavedRecord<Weight>[]>([]);
const heightCm = ref<number>();
const calorieRows = ref<SavedRecord<CalorieRecord>[]>([]);
const calorieSettingsRow = computed(() => calorieRows.value.find(row => row.id === calorieSettingsId));
const calorieSettings = computed(() => {
  const record = calorieSettingsRow.value?.data;
  return record?.kind === 'settings' ? record : defaultCalorieSettings;
});
const trainingRows = ref<SavedRecord<TrainingRecord>[]>([]);
const dayRows = ref<SavedRecord<TrainingDay>[]>([]);
const scheduleRow = ref<SavedRecord<WeekSchedule>>();
const layout = computed(() => scheduleRow.value?.data);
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
  void rememberTutorial(vault.value.id, next).catch(() => {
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
const newWeight = ref(createWeightDraft());
const editedWeight = ref(createWeightDraft());
const editing = ref<SavedRecord<Weight>>();
const showWeightSheet = ref(false);
const sheetDraft = computed({
  get: () => editing.value ? editedWeight.value : newWeight.value,
  set: (draft: WeightDraft) => { (editing.value ? editedWeight : newWeight).value = draft; },
});
let release: (() => void) | undefined;
let refreshId = 0;

const sorted = computed(() => [...rows.value].sort((a, b) =>
  Date.parse(b.data.measuredAt) - Date.parse(a.data.measuredAt)));
const measurements = computed(() => sorted.value.map(({ data, id }) => ({ ...data, id })));
const overallSeries = computed(() => trainingSeries(trainingRows.value, 'day'));
const latest = computed(() => measurements.value[0]);
const latestBmi = computed(() => latest.value && heightCm.value !== undefined
  ? bodyMassIndex(latest.value.grams / 1000, heightCm.value) : undefined);

function formatDate(value: Weight) { return dateTime.format(new Date(value.measuredAt)); }
function describeError(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Could not save the change.';
}

async function action(work: () => Promise<void>) {
  if (busy.value) return false;
  busy.value = true;
  error.value = '';
  try { await work(); return true; }
  catch (reason) { error.value = describeError(reason); return false; }
  finally { busy.value = false; }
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

async function loadVault(firstLaunch: boolean) {
  if (!await applyImportedSettings()) error.value = 'Could not restore display settings. OpenFit will retry on the next launch.';
  const current = vault.value!;
  heightCm.value = await current.heightCm();
  const [active] = await Promise.all([current.activeWorkout(), loadTips(current.id, firstLaunch)]);
  workout.value = active;
  if (workout.value) await selectSection('workout');
  else tutorial.value = await initialTutorial(current.id, firstLaunch);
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
  });
  if (!restored) throw new Error(error.value || 'OpenFit is busy. Try importing again.');
  return message;
}

async function refresh() {
  const incoming = ++refreshId;
  const current = vault.value!;
  const [weights, training, days, preferences, calories] = await Promise.all([
    current.bodyWeight(), current.training(), current.days(), current.planPreferences(), current.calories(),
  ]);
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

async function openWeight(row?: SavedRecord<Weight>) {
  editing.value = row;
  if (row) editedWeight.value = createWeightDraft(row.data);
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

function saveCalorie(id: string, value: CalorieRecord, stamp: string | null) {
  return action(async () => {
    await vault.value!.saveCalorie(id, value, stamp);
    await refresh();
  });
}

function saveWeight(draft: WeightDraft, row?: SavedRecord<Weight>) {
  void action(async () => {
    const grams = parseWeightGrams(draft.input, draft.system);
    const measured = entryTime(draft.date, row?.data.measuredAt);
    if (!Number.isInteger(grams) || grams < 100 || grams > 500_000 || !Number.isFinite(measured.valueOf())) {
      throw new Error(`Enter a weight from ${weightInput(100)} to ${weightInput(500_000)} ${weightUnit.value} and a valid date and time.`);
    }
    await vault.value!.saveWeight(row?.id ?? crypto.randomUUID(), { grams, measuredAt: measured.toISOString() }, row?.stamp);
    if (!row) newWeight.value = createWeightDraft();
    weightDialog.value?.close();
    await refresh();
  });
}

function remove(row: SavedRecord<Weight>) {
  void action(async () => {
    await vault.value!.saveWeight(row.id, null, row.stamp);
    if (editing.value?.id === row.id) weightDialog.value?.close();
    await refresh();
  });
}

function saveTraining(id: string, value: TrainingRecord | null, stamp?: string) {
  return action(async () => {
    await vault.value!.saveTraining(id, value, stamp);
    await refresh();
  });
}

function saveDay(id: string, value: TrainingDay | null, stamp?: string) {
  return action(async () => {
    await vault.value!.saveDay(id, value, stamp);
    await refresh();
  });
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
  });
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
    if (!rows.has(id)) {
      error.value = 'A saved training day is missing. Check your plan before changing templates.';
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
  });
}

function saveWeightProfile(id: string, profile?: WeightProfile) {
  const weightProfiles = { ...planPreferences.value.weightProfiles };
  if (profile) weightProfiles[id] = profile;
  else delete weightProfiles[id];
  return savePlanPreferences({ ...planPreferences.value, weightProfiles });
}

async function saveWorkout(changes: WorkoutChange[], draft: WorkoutDraft, addition?: WorkoutAddition) {
  const current = vault.value;
  if (!current) throw new Error('Open local storage to save this workout.');
  const stamps = await current.saveWorkout(changes, draft, addition);
  if (section.value === 'workout') exercise.value = draft.selected;
  if (!changes.length && !addition?.custom) return stamps;
  try { await refresh(); }
  catch (reason) { error.value = describeError(reason); }
  return stamps;
}

function flushOnHide() { void workoutPanel.value?.flush(); }
function visibilityChanged() {
  if (document.visibilityState === 'hidden') flushOnHide();
  else if (workout.value && !tutorial.value && !transferActive.value && !document.querySelector('dialog[open]')) {
    if (section.value === 'workout') workoutPanel.value?.revealSet();
    else void selectSection('home');
  }
}
onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('pagehide', flushOnHide);
  openDeviceVault();
});
onUnmounted(() => {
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
      </div>
    </header>

    <main :class="{ tracking: ready, focused: category !== 'progress' || section === 'calories' }">
      <p v-if="themeSaveFailed" class="notice error" role="alert">Could not save your theme on this device.</p>
      <p v-if="unitsSaveFailed" class="notice error" role="alert">Could not save your unit preference on this device.</p>
      <p v-if="error && !weightDialog?.open" class="notice error" role="alert">{{ error }}</p>

      <section v-if="!vault" class="card">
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
            <TrainingPlanPicker :preferences="planPreferences" :busy="busy" :save="chooseTemplate" :days="dayRows" :training="trainingRows" />
            <DataTransfer v-if="vault" :vault="vault" :busy="busy || savingUnits || savingTheme" :restore="restoreData"
              @active="transferActive = $event" />
            <button type="button" class="secondary replay-tour" :disabled="busy || transferActive" @click="tutorial = welcome()">Replay tutorial</button>
          </template>
        </section>

        <KeepAlive :key="'calories-' + dataRevision">
          <CalorieTracker v-if="section === 'calories'" ref="caloriePanel" :rows="calorieRows" :settings="calorieSettings" :busy="busy"
            :save="saveCalorie" @settings="selectSection('calorie-settings')" />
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
            :save-record="saveTraining" @start="startExercise" @navigate="rememberPage"
            @history="selectSection('exercise-progress')" @browse="selectSection('exercises')" />
        </KeepAlive>
        <KeepAlive :key="'days-' + dataRevision">
          <TrainingDays v-if="section === 'home' || section === 'plans'" ref="daysPanel" :library="section === 'plans'" :running="!!workout"
            :days="dayRows" :view="planView" :schedule-row="scheduleRow" :training="trainingRows" :busy="busy" :plan-preferences="planPreferences"
            :choose-template="chooseTemplate" :can-undo="canUndoTemplate" :save-weekday="saveWeekday" :rearrange="rearrangeWeek"
            :save-day="saveDay" :save-exercise="saveTraining" @undo="undoTemplate"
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
              <h2 id="editor-heading">{{ editing ? 'Edit measurement' : 'Body weight' }}</h2>
              <button type="button" class="quiet" aria-label="Close" @click="weightDialog?.close()">×</button>
            </div>
            <p v-if="error" class="notice error" role="alert">{{ error }}</p>
            <WeightEntryForm id="sheet-weight" v-model="sheetDraft" autofocus :busy="busy" :editing="!!editing"
              submit-label="Save measurement" @save="saveWeight(sheetDraft, editing)">
              <button v-if="editing" type="button" class="quiet" @click="weightDialog?.close()">Cancel</button>
            </WeightEntryForm>
            <ConfirmDelete v-if="editing" :key="editing.id + editing.stamp" label="Delete measurement"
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
                  <li v-for="row in items" :key="row.id">
                    <div>
                      <strong>{{ formatWeight(row.data.grams) }}</strong>
                      <small><time :datetime="row.data.measuredAt">{{ formatDate(row.data) }}</time></small>
                    </div>
                    <div class="row-actions">
                      <button type="button" class="quiet" :disabled="busy" @click="openWeight(row)">Edit</button>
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
