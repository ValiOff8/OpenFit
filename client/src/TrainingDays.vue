<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import DayHistory from './DayHistory.vue';
import WorkoutSummary from './WorkoutSummary.vue';
import { beginWorkout, setTarget, type WorkoutDraft } from './workout';
import { beginTrainingDay, type trainingPlanView } from './trainingDayChoices';
import WeeklyPlanner from './WeeklyPlanner.vue';
import DayIconPicker from './DayIconPicker.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import PlanTargets from './PlanTargets.vue';
import SelectMenu from './SelectMenu.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import WorkoutHistory from './WorkoutHistory.vue';
import { availableExercises, exerciseOptionLabel } from './exerciseCatalog';
import { editTargets, parseTargets, type TargetDraft } from './exerciseTargets';
import { displayLocale, toDateInput } from './format';
import { maxDayExercises, maxExerciseName, type Exercise, type ExerciseTargets, type TrainingDay, type TrainingRecord, type WeekSchedule } from './training';
import { dayExercise, exerciseItems, itemTarget, localToday, nextTrainingDay, planCatalog, suggestedSession, type PlanPreferences } from './trainingPlans';
import type { ViewRow } from './vault';


const props = defineProps<{
  days: ViewRow<TrainingDay>[];
  view: ReturnType<typeof trainingPlanView>;
  scheduleRow?: ViewRow<WeekSchedule>;
  training: ViewRow<TrainingRecord>[];
  busy: boolean;
  planPreferences: PlanPreferences;
  chooseTemplate: (preferences: PlanPreferences, apply?: boolean) => Promise<boolean>;
  canUndo: boolean;
  saveWeekday: (index: number, day: TrainingDay, dayStamp: string | null, stamp: string | null) => Promise<boolean>;
  rearrange: (order: number[], stamp: string | null) => Promise<boolean>;
  saveDay: (id: string, value: TrainingDay | null, stamp?: string) => Promise<boolean>;
  saveExercise: (id: string, value: Exercise) => Promise<boolean>;
  library: boolean;
  running: boolean;
  useServer: (row: Pick<ViewRow<TrainingDay>, 'id' | 'stamp'>) => Promise<boolean>;
}>();
const emit = defineEmits<{ exercises: []; plans: []; home: []; undo: []; keepSchedule: []; start: [WorkoutDraft] }>();
const planner = useTemplateRef<InstanceType<typeof WeeklyPlanner>>('planner');
const picker = useTemplateRef<InstanceType<typeof TrainingPlanPicker>>('picker');
const savedLibrary = ref(false);
const exercises = computed(() => availableExercises(props.training));
const weekConflicts = computed(() => props.days.filter(row => row.conflict && (row.local ?? row.remote ?? row.previous)?.weekly));
const byId = computed(() => new Map(exercises.value.map(exercise => [exercise.id, { id: exercise.id, name: exerciseOptionLabel(exercise) }])));
const plan = computed(() => planCatalog.plans.find(item => item.id === props.planPreferences.activeId));
const choices = computed(() => props.library && savedLibrary.value && !plan.value ? props.view.personal : props.view.choices);
const selected = ref('');
const dayOverride = ref('');
watch(choices, list => {
  if (dayOverride.value && !list.some(item => item.value === dayOverride.value)) dayOverride.value = '';
  if (!plan.value && !list.some(item => item.value === selected.value)) selected.value = list[0]?.value ?? '';
}, { immediate: true });
const today = ref(localToday());
const date = ref(today.value);
const startDate = computed(() => props.planPreferences.startDates[plan.value?.id ?? ''] ?? today.value);
const suggested = computed(() => suggestedSession(props.view.calendar, date.value, startDate.value));
const freeWorkout = ref(false);
const summary = ref<WorkoutDraft>();
watch(() => props.library, () => { summary.value = undefined; });
function resetSelection() {
  dayOverride.value = '';
  freeWorkout.value = false;
}
watch([() => plan.value?.id, date, startDate], () => {
  resetSelection();
  summary.value = undefined;
}, { flush: 'sync' });
const isRest = computed(() => suggested.value === null && (!!plan.value || props.view.slots.some(slot => !slot.day.rest)));
const sessionId = computed(() => dayOverride.value || suggested.value || (!plan.value ? selected.value : ''));
const session = computed(() => planCatalog.sessions[sessionId.value]);
const upcoming = computed(() => !suggested.value ? nextTrainingDay(props.view.calendar, date.value, startDate.value) : undefined);
const shortDate = new Intl.DateTimeFormat(displayLocale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const choice = computed(() => choices.value.find(item => item.value === (props.library && savedLibrary.value && !plan.value ? selected.value : sessionId.value)));
const active = computed(() => choice.value?.personal);
const dayLabel = computed(() => plan.value && !plan.value.schedule ? 'Benchmark version' : 'Select training day');
const dayOptions = computed(() => {
  const options = choices.value.map(({ value, day, personal }) => ({
    value, label: day.name + (!plan.value && personal?.row.conflict ? ' · Conflict' : ''),
  }));
  if (plan.value && !suggested.value) options.unshift({
    value: '', label: !date.value ? 'Choose a training date' : isRest.value ? 'Rest day' : 'Before plan start',
  });
  return options;
});
const currentDay = computed(() => active.value ? active.value.row.local : choice.value?.day);
const targetSession = computed(() => session.value ?? planCatalog.sessions[currentDay.value?.template?.sessionId ?? '']);
const members = computed(() => currentDay.value ? choice.value!.exercises : []);
const trainingDays = computed(() => choices.value.map(({ value, day, personal, exercises, disabled }) => {
  const targets = exercises.map(setTarget);
  const sets = targets.every(Boolean) ? targets.reduce<number>((n, count) => n + count!, 0) : 0;
  return { value, label: day.name + (!plan.value && personal?.row.conflict ? ' · Conflict' : ''), sets, size: exercises.length, disabled,
    scheduled: !!props.view.calendar.schedule && value === suggested.value,
    preferred: value === sessionId.value };
}));
const showTargets = computed(() => !!targetSession.value || members.value.some(exercise => exercise.override));
type DayForm = Pick<TrainingDay, 'name' | 'exerciseIds' | 'template' | 'icon'> & { id: string; stamp?: string; fields: Record<string, TargetDraft> };
const form = ref<DayForm>();
const targetId = ref('');
const targetOptions = computed(() => form.value?.exerciseIds.map(id => ({
  value: id, label: byId.value.get(id)?.name ?? 'Unavailable exercise',
})) ?? []);
const editingTargets = computed(() => form.value?.fields[targetId.value]);
function baseTargets(id: string, template?: TrainingDay['template']) {
  return exerciseItems(template && planCatalog.sessions[template.sessionId], id)[0]?.item;
}
const creatingExercise = ref(false);
watch(() => props.planPreferences.activeId, () => {
  form.value = undefined;
  creatingExercise.value = false;
  savedLibrary.value = false;
});
const browser = useTemplateRef<InstanceType<typeof ExerciseBrowser>>('browser');
const error = ref('');
function backToToday() {
  date.value = today.value;
  resetSelection();
}
function closePicker() { freeWorkout.value = false; }
function pickExercise() { freeWorkout.value = true; }
const backAction = computed(() => {
  if (planner.value?.backAction) return planner.value.backAction;
  if (props.library && form.value && creatingExercise.value) return () => { creatingExercise.value = false; };
  if (browser.value?.backAction) return browser.value.backAction;
  if (props.library) {
    if (form.value) return () => { form.value = undefined; };
    if (savedLibrary.value) return () => { savedLibrary.value = false; };
  } else {
    if (summary.value) return () => { summary.value = undefined; };
    if (freeWorkout.value) return closePicker;
    if (date.value !== today.value) return backToToday;
  }
});
function afterWorkout(measuredAt?: string, completed?: WorkoutDraft) {
  closePicker();
  if (measuredAt) {
    if (isRest.value) resetSelection();
    date.value = toDateInput(measuredAt).slice(0, 10);
    summary.value = completed;
  }
}
function browsePlans() { (planner.value ?? picker.value)?.browsePlans(); }
defineExpose({ backAction, afterWorkout, pickExercise, browsePlans });
function startWorkout(id: string) {
  selectDay(id);
  if (choice.value && !choice.value.disabled) emit('start', beginTrainingDay(choice.value, date.value));
}
function logExercise(id: string) {
  emit('start', { ...beginWorkout('Free workout', [dayExercise(byId.value.get(id)!)], date.value), overview: false });
}
function selectDay(id: string) {
  resetSelection();
  dayOverride.value = id;
  if (!plan.value) selected.value = id;
}
function updateToday() {
  const now = localToday();
  if (date.value === today.value) date.value = now;
  today.value = now;
}
let midnight: number;
function followCalendar() {
  updateToday();
  const next = new Date();
  next.setHours(24, 0, 0, 0);
  window.clearTimeout(midnight);
  midnight = window.setTimeout(followCalendar, next.getTime() - Date.now() + 1);
}
onMounted(() => { followCalendar(); document.addEventListener('visibilitychange', updateToday); });
onActivated(updateToday);
onDeactivated(() => { summary.value = undefined; });
onUnmounted(() => { window.clearTimeout(midnight); document.removeEventListener('visibilitychange', updateToday); });

function openForm(edit = false) {
  creatingExercise.value = false;
  const item = edit ? active.value : undefined;
  const day = edit ? choice.value?.day : undefined;
  const fields: Record<string, TargetDraft> = {};
  day?.exerciseIds.forEach((id, index) => { fields[id] = editTargets(baseTargets(id, day.template), day.targets?.[index]); });
  form.value = {
    id: item?.row.id ?? crypto.randomUUID(), stamp: item?.row.stamp,
    name: day?.name ?? '', exerciseIds: day?.exerciseIds.filter(id => byId.value.has(id)) ?? [],
    template: day?.template, icon: day?.icon, fields,
  };
  targetId.value = form.value.exerciseIds[0] ?? '';
  if (day?.template) void nextTick(() => browser.value?.reviewSelection());
  error.value = '';
}
function moveExercise(id: string, offset: number) {
  const ids = form.value?.exerciseIds;
  if (!ids) return;
  const from = ids.indexOf(id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= ids.length) return;
  ids.splice(from, 1);
  ids.splice(to, 0, id);
}
function toggleExercise(id: string) {
  const draft = form.value;
  if (!draft) return;
  if (draft.exerciseIds.includes(id)) {
    draft.exerciseIds = draft.exerciseIds.filter(selectedId => selectedId !== id);
    if (targetId.value === id) targetId.value = draft.exerciseIds[0] ?? '';
  } else if (draft.exerciseIds.length < maxDayExercises) {
    draft.fields[id] ??= editTargets(baseTargets(id, draft.template));
    draft.exerciseIds.push(id);
    targetId.value = id;
  }
}
async function addCustomExercise(exercise: Exercise) {
  const draft = form.value;
  if (!draft || draft.exerciseIds.length >= maxDayExercises) return;
  const id = crypto.randomUUID();
  if (await props.saveExercise(id, exercise)) {
    draft.fields[id] = editTargets();
    draft.exerciseIds.push(id);
    targetId.value = id;
    creatingExercise.value = false;
    browser.value?.reviewSelection();
  }
}
async function save() {
  const draft = form.value;
  if (!draft) return;
  const name = draft.name.trim();
  if (!name || !draft.exerciseIds.length || draft.exerciseIds.length > maxDayExercises) {
    error.value = 'Enter a name and select between 1 and ' + maxDayExercises + ' exercises.';
    return;
  }
  const targets: (ExerciseTargets | null)[] = [];
  for (const id of draft.exerciseIds) {
    try { targets.push(parseTargets(draft.fields[id], baseTargets(id, draft.template))); }
    catch (reason) {
      targetId.value = id;
      error.value = byId.value.get(id)?.name + ' · ' + (reason instanceof Error ? reason.message : 'Check the exercise targets.');
      return;
    }
  }
  const day: TrainingDay = { name, exerciseIds: [...draft.exerciseIds], template: draft.template, icon: draft.icon };
  if (targets.some(Boolean)) day.targets = targets;
  if (await props.saveDay(draft.id, day, draft.stamp)) {
    selected.value = draft.id;
    dayOverride.value = draft.template?.sessionId ?? draft.id;
    form.value = undefined;
  }
}
function describe(day: TrainingDay | null) {
  return day ? day.name + ' · ' + day.exerciseIds.map((id, index) => {
    const name = byId.value.get(id)?.name ?? 'Unavailable exercise';
    const target = day.targets?.[index];
    return target ? name + ' (' + itemTarget({ exerciseId: id }, target) + ')' : name;
  }).join(', ') : 'Deleted';
}
function describeSchedule(schedule: WeekSchedule | null, server: boolean) {
  if (!schedule) return 'No schedule';
  const title = planCatalog.plans.find(item => item.id === schedule.planId)?.name ?? 'My training days';
  const names = schedule.slots.map(id => {
    const row = props.days.find(day => day.id === id);
    const day = server && row?.conflict ? row.remote : row?.local;
    return day?.rest ? 'Rest day' : day?.name ?? 'Day unavailable';
  });
  return [title, ...names].join(' · ');
}
async function remove() {
  const draft = form.value;
  if (draft?.stamp && await props.saveDay(draft.id, null, draft.stamp)) form.value = undefined;
}
</script>

<template>
  <section v-if="library && scheduleRow?.conflict" class="exercise-conflict" aria-label="Weekly plan conflict">
    <h3>Weekly plan conflict</h3>
    <p><strong>On this device</strong><br>{{ describeSchedule(scheduleRow.local, false) }}</p>
    <p><strong>On the server</strong><br>{{ describeSchedule(scheduleRow.remote, true) }}</p>
    <button class="quiet" type="button" :disabled="busy" @click="useServer(scheduleRow)">Use server version</button>
    <button class="quiet" type="button" :disabled="busy" @click="emit('keepSchedule')">Keep local version</button>
  </section>
  <template v-if="library">
    <section v-for="row in weekConflicts" :key="row.id" class="exercise-conflict" aria-label="Training day conflict">
      <h3>Training day conflict</h3>
      <p><strong>On this device</strong><br>{{ describe(row.local) }}</p>
      <p><strong>On the server</strong><br>{{ describe(row.remote) }}</p>
      <button type="button" class="quiet" :disabled="busy" @click="useServer(row)">Use server version</button>
      <button type="button" class="quiet" :disabled="busy" @click="saveDay(row.id, row.local, row.stamp)">Keep local version</button>
    </section>
  </template>
  <WorkoutSummary v-if="!library && summary && !running" :workout="summary" @close="summary = undefined" />
  <section v-else-if="!library" class="training-home">
    <div class="home-heading">
      <h1>Training</h1>
      <button class="quiet" type="button" @click="savedLibrary = false; emit('plans')">{{ shortDate.format(new Date(date || today)) }}</button>
    </div>
    <button v-if="date !== today" class="quiet" type="button" @click="backToToday">‹ Back to today</button>
    <button v-if="running" type="button" class="start-workout" @click="emit('home')">Return to workout</button>
    <template v-if="freeWorkout">
      <button type="button" class="quiet back" @click="closePicker">‹ Back to training</button>
      <div class="card catalog-surface"><h2>Choose an exercise</h2>
        <ExerciseBrowser ref="browser" :exercises="exercises" :selected-ids="[]" :busy="busy || running" @choose="logExercise" />
      </div>
    </template>
    <template v-else>
      <template v-if="trainingDays.length && !running">
        <h2>{{ !date || date === today ? 'What are you training today?' : 'Choose a workout for ' + shortDate.format(new Date(date)) }}</h2>
        <p class="plan-label">{{ plan?.name ?? 'My training days' }}</p>
        <p v-if="isRest" class="muted rest-context">Rest day · You can still choose any workout.<template v-if="upcoming"><br>
          Next scheduled · {{ shortDate.format(new Date(upcoming.date)) }} · {{ view.choices.find(item => item.value === upcoming!.sessionId)?.day.name }}
        </template></p>
        <ul class="card training-choices" aria-label="Training days">
          <li v-for="(item, index) in trainingDays" :key="item.value">
            <button type="button" class="quiet" :aria-current="item.preferred || undefined" :disabled="busy || item.disabled" @click="startWorkout(item.value)">
              <span class="choice-index" aria-hidden="true">{{ index + 1 }}</span>
              <span>{{ item.label }}
                <small v-if="item.disabled">Review this day in Plans &amp; exercises</small>
                <small v-else>{{ item.size }} {{ item.size === 1 ? 'exercise' : 'exercises' }}<template v-if="item.sets"> · {{ item.sets }} {{ item.sets === 1 ? 'set' : 'sets' }}</template><b v-if="item.scheduled"> · Scheduled</b></small>
              </span>
              <span aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
        <p class="muted">Edit your plan in <strong>Plans &amp; exercises</strong>.</p>
        <button type="button" class="quiet" @click="pickExercise">＋ Train without a plan</button>
      </template>
      <div v-else-if="!running" class="card first-training">
        <h2>Start training</h2>
        <p class="muted">Pick an exercise to log your first set.</p>
        <button type="button" @click="pickExercise">Train without a plan</button>
        <button class="quiet" type="button" @click="emit('plans')">Choose a plan ›</button>
      </div>
      <WorkoutHistory v-if="!running && date" :key="date" :rows="training" :day="date" :busy="busy" @edit="emit('start', $event)" />
      <slot name="weight" />
    </template>
  </section>
  <WeeklyPlanner v-else-if="view.calendar.schedule && !(savedLibrary && !plan)" ref="planner" v-model:date="date"
    :calendar="view.calendar" :slots="view.slots" :schedule-row="scheduleRow" :preferences="planPreferences" :days="days" :training="training"
    :busy="busy" :choose-template="chooseTemplate" :can-undo="canUndo" :save-weekday="saveWeekday" :rearrange="rearrange"
    :save-exercise="saveExercise" @undo="emit('undo')" @saved-days="savedLibrary = true" />
  <section v-else class="training-days">
    <button v-if="!plan && !form" type="button" class="quiet" @click="savedLibrary = false">← Your week</button>
    <div id="plan-details" class="card exercise-card">
      <template v-if="!form">
        <TrainingPlanPicker v-if="plan" ref="picker" starting :preferences="planPreferences" :busy="busy || !!scheduleRow?.conflict" :save="chooseTemplate" :days="props.days" :training="training" />
        <div v-if="plan && canUndo" class="template-feedback"><span>Template applied.</span><button type="button" class="quiet" :disabled="busy" @click="emit('undo')">Undo</button></div>
        <h2 v-else>Saved training days</h2>
        <div class="exercise-toolbar">
          <div v-if="plan || active" class="exercise-control">
            <label for="selected-day">{{ dayLabel }}</label>
            <SelectMenu id="selected-day" :label="dayLabel" :model-value="plan ? sessionId : selected" :options="dayOptions"
              :disabled="busy || (!!plan?.schedule && !date)" @update:model-value="selectDay" />
          </div>
          <p v-else class="muted">Group your exercises into a reusable training day.</p>
          <div class="exercise-actions">
            <button v-if="choice" type="button" :class="{ quiet: active }" :disabled="busy" @click="openForm(true)">{{ active ? 'Edit day' : 'Customize day' }}</button>
            <button v-if="!plan" type="button" :disabled="busy" @click="openForm()">New training day</button>
            <button v-if="!plan && !active" type="button" class="quiet" :disabled="busy" @click="emit('exercises')">Manage exercises</button>
          </div>
        </div>
        <PlanTargets v-if="currentDay && showTargets" :key="targetSession?.name ?? active?.row.id" :session="targetSession" :exercises="members" />
        <button v-if="trainingDays.length" type="button" class="to-training" @click="emit('home')">{{ running ? 'Return to workout' : 'Go to training' }}</button>
      </template>
      <form v-else v-show="!creatingExercise" class="day-form" @submit.prevent="save">
        <h2>{{ form.stamp ? 'Edit training day' : form.template ? 'Customize training day' : 'New training day' }}</h2>
        <label for="day-name">Training day name</label>
        <input id="day-name" v-model="form.name" placeholder="e.g. Lower body" :maxlength="maxExerciseName" :disabled="busy" required>
        <DayIconPicker v-model="form.icon" :day="form" :busy="busy" />
        <div class="exercise-heading day-exercise-heading">
          <h3>Exercises</h3>
          <button class="quiet" type="button" :disabled="busy || form.exerciseIds.length >= maxDayExercises"
            @click="creatingExercise = true">New exercise</button>
        </div>
        <ExerciseBrowser ref="browser" multiple :exercises="exercises" :selected-ids="form.exerciseIds" :busy="busy" @choose="toggleExercise" @move="moveExercise" />
        <fieldset v-if="editingTargets" class="target-editor" :disabled="busy">
          <legend>Exercise targets</legend>
          <label for="target-exercise">Targets for</label>
          <SelectMenu id="target-exercise" v-model="targetId" label="Targets for" numbered :options="targetOptions" />
          <div class="target-fields">
            <label>Sets<input v-model="editingTargets.sets" inputmode="numeric" placeholder="e.g. 3"></label>
            <label>Reps<input v-model="editingTargets.reps" placeholder="8 or 8–12"></label>
          </div>
          <small v-if="form.template" class="muted">Clear a field to use the plan value.</small>
        </fieldset>
        <p v-if="error" class="notice error" role="alert">{{ error }}</p>
        <div class="exercise-actions">
          <button :disabled="busy">Save training day</button>
          <button class="quiet" type="button" :disabled="busy" @click="form = undefined">Cancel</button>
          <ConfirmDelete v-if="form.stamp" label="Delete day" question="Delete this template? Logged workouts stay in your history."
            :disabled="busy" @confirm="remove" />
        </div>
      </form>
      <template v-if="creatingExercise && form">
        <h2>New exercise</h2>
        <ExerciseForm :busy="busy" @save="addCustomExercise" @cancel="creatingExercise = false" />
      </template>
    </div>
    <div v-if="active?.row.conflict && !form" class="exercise-conflict">
      <strong>Training day conflict</strong>
      <p>Local: {{ describe(active.row.local) }}</p>
      <p>Server: {{ describe(active.row.remote) }}</p>
      <button type="button" class="quiet" :disabled="busy" @click="useServer(active.row)">Use server version</button>
      <button type="button" class="quiet" :disabled="busy" @click="saveDay(active.row.id, active.row.local, active.row.stamp)">Keep local version</button>
    </div>
    <p v-else-if="active?.row.pending && !form" class="exercise-pending entry-status pending">Training day pending</p>
    <DayHistory v-if="currentDay && !form" :exercises="members" :rows="training" />
  </section>
</template>
