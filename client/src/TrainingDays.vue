<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import DayHistory from './DayHistory.vue';
import DayWorkout from './DayWorkout.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import PlanTargets from './PlanTargets.vue';
import { catalogExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { editTargets, parseTargets, type TargetDraft } from './exerciseTargets';
import { displayLocale } from './format';
import { maxDayExercises, maxExerciseName, type Exercise, type ExerciseTargets, type TrainingDay, type TrainingRecord, type WorkoutChange } from './training';
import { dayExercise, exerciseItems, itemTarget, localToday, nextTrainingDay, planCatalog, planGroups, sessionExercises, suggestedSession, type PlanPreferences } from './trainingPlans';
import type { ViewRow } from './vault';

const props = defineProps<{
  days: ViewRow<TrainingDay>[];
  training: ViewRow<TrainingRecord>[];
  busy: boolean;
  planPreferences: PlanPreferences;
  savePlanPreferences: (preferences: PlanPreferences) => Promise<boolean>;
  saveDay: (id: string, value: TrainingDay | null, stamp?: string) => Promise<boolean>;
  saveExercise: (id: string, value: Exercise) => Promise<boolean>;
  saveWorkout: (changes: WorkoutChange[]) => Promise<Record<string, string | null>>;
  useServer: (row: ViewRow<TrainingDay>) => Promise<boolean>;
}>();
const emit = defineEmits<{ exercises: [] }>();
const personal = computed<ExerciseChoice[]>(() => props.training.flatMap(({ id, local }) =>
  local?.kind === 'exercise' ? [{ id, name: local.name, muscleGroup: local.muscleGroup }] : []
));
const exercises = computed(() => [...personal.value, ...catalogExercises]);
const byId = computed(() => new Map(exercises.value.map(exercise => [exercise.id, { id: exercise.id, name: exerciseOptionLabel(exercise) }])));
const days = computed(() => props.days.flatMap(row => {
  const day = row.local ?? (row.conflict ? row.remote ?? row.previous : null);
  return day ? [{ row, day }] : [];
}).sort((a, b) => a.day.name.localeCompare(b.day.name, displayLocale) || a.row.id.localeCompare(b.row.id)));
const selected = ref('');
watch(days, list => {
  if (!list.some(({ row }) => row.id === selected.value)) selected.value = list[0]?.row.id ?? '';
}, { immediate: true });
const plan = computed(() => planCatalog.plans.find(item => item.id === props.planPreferences.activeId));
const today = ref(localToday());
const date = ref(today.value);
const startDate = computed(() => props.planPreferences.startDates[plan.value?.id ?? ''] ?? today.value);
const needsStart = computed(() => plan.value?.schedule && (plan.value.schedule.kind === 'rolling' || plan.value.schedule.days.length > 7));
const suggested = computed(() => plan.value && suggestedSession(plan.value, date.value, startDate.value));
const dayOverride = ref('');
watch([() => plan.value?.id, date, startDate], () => { dayOverride.value = ''; }, { flush: 'sync' });
const sessionId = computed(() => dayOverride.value || suggested.value || '');
const session = computed(() => planCatalog.sessions[sessionId.value]);
const upcoming = computed(() => plan.value && !session.value ? nextTrainingDay(plan.value, date.value, startDate.value) : undefined);
const shortDate = new Intl.DateTimeFormat(displayLocale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
function personalDay(id: string) {
  return days.value.find(({ day }) => day.template?.planId === plan.value?.id && day.template?.sessionId === id);
}
const active = computed(() => plan.value ? personalDay(sessionId.value) : days.value.find(({ row }) => row.id === selected.value));
const templateDay = computed<TrainingDay | undefined>(() => plan.value && session.value ? {
  name: session.value.name, exerciseIds: sessionExercises(session.value), template: { planId: plan.value.id, sessionId: sessionId.value },
} : undefined);
const currentDay = computed(() => active.value ? active.value.row.local : templateDay.value);
const targetSession = computed(() => session.value ?? planCatalog.sessions[currentDay.value?.template?.sessionId ?? '']);
const members = computed(() => (currentDay.value?.exerciseIds ?? []).flatMap((id, index) => {
  const exercise = byId.value.get(id);
  return exercise ? [dayExercise(exercise, targetSession.value, currentDay.value?.targets?.[index])] : [];
}));
const showTargets = computed(() => !!targetSession.value || members.value.some(exercise => exercise.override));
const planOpen = ref(false);
const showPlan = computed(() => planOpen.value || !currentDay.value);
const planToggle = useTemplateRef<HTMLButtonElement>('planToggle');
const workoutKey = computed(() => plan.value ? [plan.value.id, sessionId.value, date.value].join('/') : active.value?.row.id);
type DayForm = Pick<TrainingDay, 'name' | 'exerciseIds' | 'template'> & { id: string; stamp?: string; fields: Record<string, TargetDraft> };
const form = ref<DayForm>();
const targetId = ref('');
const editingTargets = computed(() => form.value?.fields[targetId.value]);
function baseTargets(id: string, template?: TrainingDay['template']) {
  return exerciseItems(template && planCatalog.sessions[template.sessionId], id)[0]?.item;
}
const creatingExercise = ref(false);
const browser = useTemplateRef<InstanceType<typeof ExerciseBrowser>>('browser');
const error = ref('');
const workout = useTemplateRef<InstanceType<typeof DayWorkout>>('workout');

function flushWorkout() { return workout.value?.flush() ?? Promise.resolve(true); }
defineExpose({ flushWorkout });

async function selectDay(event: Event) {
  const field = event.target as HTMLSelectElement;
  const id = field.value;
  field.value = plan.value ? sessionId.value : selected.value;
  if (!await flushWorkout()) return;
  planOpen.value = true;
  if (plan.value) dayOverride.value = id;
  else selected.value = id;
}

async function changePlan(event: Event, changeStart = false) {
  const field = event.target as HTMLSelectElement | HTMLInputElement;
  const id = changeStart ? plan.value!.id : field.value;
  const start = changeStart ? field.value : props.planPreferences.startDates[id] ?? today.value;
  field.value = changeStart ? startDate.value : plan.value?.id ?? '';
  if (!start || !await flushWorkout()) return;
  const startDates = { ...props.planPreferences.startDates };
  if (id) startDates[id] = start;
  if (await props.savePlanPreferences({ activeId: id, startDates })) planOpen.value = true;
}

async function changeDate(event: Event) {
  const field = event.target as HTMLInputElement;
  const value = field.value;
  field.value = date.value;
  if (await flushWorkout()) {
    planOpen.value = true;
    date.value = value;
  }
}

function closePlan() {
  planOpen.value = false;
  void nextTick(() => planToggle.value?.focus());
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
onUnmounted(() => { window.clearTimeout(midnight); document.removeEventListener('visibilitychange', updateToday); });

function openForm(edit = false) {
  creatingExercise.value = false;
  const item = edit ? active.value : undefined;
  const day = edit ? item?.day ?? templateDay.value : undefined;
  const fields: Record<string, TargetDraft> = {};
  day?.exerciseIds.forEach((id, index) => { fields[id] = editTargets(baseTargets(id, day.template), day.targets?.[index]); });
  form.value = {
    id: item?.row.id ?? crypto.randomUUID(), stamp: item?.row.stamp,
    name: day?.name ?? '', exerciseIds: day?.exerciseIds.filter(id => byId.value.has(id)) ?? [],
    template: day?.template, fields,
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
  const day: TrainingDay = { name, exerciseIds: [...draft.exerciseIds], template: draft.template };
  if (targets.some(Boolean)) day.targets = targets;
  if (await props.saveDay(draft.id, day, draft.stamp)) {
    selected.value = draft.id;
    form.value = undefined;
    planOpen.value = false;
  }
}
function describe(day: TrainingDay | null) {
  return day ? day.name + ' · ' + day.exerciseIds.map((id, index) => {
    const name = byId.value.get(id)?.name ?? 'Unavailable exercise';
    const target = day.targets?.[index];
    return target ? name + ' (' + itemTarget({ exerciseId: id }, target) + ')' : name;
  }).join(', ') : 'Deleted';
}
async function remove() {
  const draft = form.value;
  if (draft?.stamp && await props.saveDay(draft.id, null, draft.stamp)) form.value = undefined;
}
</script>

<template>
  <section class="training-days">
    <div class="day-context">
      <div>
        <p v-if="currentDay && !form" class="muted">{{ shortDate.format(new Date(plan?.schedule ? date : workout?.workoutDate || today)) }}<template v-if="plan"> · {{ plan.name }}</template></p>
        <h1>{{ !form && currentDay ? currentDay.name : 'Training days' }}</h1>
      </div>
      <button v-if="currentDay && !form" ref="planToggle" class="quiet disclosure" type="button" :aria-expanded="showPlan" aria-controls="plan-details" @click="planOpen = !planOpen">{{ plan?.schedule ? 'Plan & date' : 'Day details' }}</button>
    </div>
    <div v-show="form || showPlan" id="plan-details" class="card exercise-card">
      <template v-if="!form">
        <div class="plan-controls">
          <div class="exercise-control">
            <label for="training-plan">Training plan</label>
            <select id="training-plan" :value="plan?.id ?? ''" :disabled="busy"
              @change="changePlan($event)">
              <option value="">My training days</option>
              <optgroup v-for="group in planGroups" :key="group.key" :label="group.name">
                <option v-for="p in planCatalog.plans.filter(p => p.category === group.key)" :key="p.id" :value="p.id">{{ p.name }}</option>
              </optgroup>
            </select>
          </div>
          <div v-if="plan?.schedule" class="exercise-control">
            <label for="plan-date">Training date</label>
            <input id="plan-date" :value="date" type="date" :disabled="busy" @change="changeDate">
          </div>
          <div v-if="plan && needsStart" class="exercise-control">
            <label for="plan-start">{{ plan.schedule?.kind === 'rolling' ? 'Cycle start date' : 'Week 1 (week of)' }}</label>
            <input id="plan-start" type="date" :value="startDate" :disabled="busy"
              @change="changePlan($event, true)">
          </div>
        </div>
        <div class="exercise-toolbar">
          <div v-if="plan" class="exercise-control">
            <label for="selected-day">{{ plan.schedule ? 'Select training day' : 'Benchmark version' }}</label>
            <select id="selected-day" :value="sessionId" :disabled="busy || (!!plan.schedule && !date)" @change="selectDay">
              <option v-if="!suggested" value="">{{ !date ? 'Choose a training date' : suggested === null ? 'Rest day' : 'Before plan start' }}</option>
              <option v-for="id in plan.sessionIds" :key="id" :value="id">{{ personalDay(id)?.day.name ?? planCatalog.sessions[id].name }}</option>
            </select>
          </div>
          <div v-else-if="active" class="exercise-control">
            <label for="selected-day">Select training day</label>
            <select id="selected-day" :value="active.row.id" :disabled="busy" @change="selectDay">
              <option v-for="{ row, day } in days" :key="row.id" :value="row.id">{{ day.name }}{{ row.conflict ? ' · Conflict' : '' }}</option>
            </select>
          </div>
          <p v-else class="muted">Group your exercises into a reusable training day.</p>
          <div class="exercise-actions">
            <button v-if="upcoming" type="button" class="quiet" :disabled="busy" @click="date = upcoming.date">
              Next · {{ shortDate.format(new Date(upcoming.date)) }} · {{ personalDay(upcoming.sessionId)?.day.name ?? planCatalog.sessions[upcoming.sessionId].name }}
            </button>
            <button v-if="active || templateDay" type="button" :class="{ quiet: active }" :disabled="busy" @click="openForm(true)">{{ active ? 'Edit day' : 'Customize day' }}</button>
            <button v-if="!plan" type="button" :disabled="busy" @click="openForm()">New training day</button>
            <button v-if="!plan && !active" type="button" class="quiet" :disabled="busy" @click="emit('exercises')">Manage exercises</button>
          </div>
        </div>
        <PlanTargets v-if="currentDay && showTargets" :key="targetSession?.name ?? active?.row.id" :session="targetSession" :exercises="members" />
        <button v-if="currentDay" class="quiet" type="button" @click="closePlan">Done</button>
      </template>
      <form v-else v-show="!creatingExercise" class="day-form" @submit.prevent="save">
        <h2>{{ form.stamp ? 'Edit training day' : form.template ? 'Customize training day' : 'New training day' }}</h2>
        <label for="day-name">Training day name</label>
        <input id="day-name" v-model="form.name" placeholder="e.g. Lower body" :maxlength="maxExerciseName" :disabled="busy" required>
        <div class="exercise-heading day-exercise-heading">
          <h3>Exercises</h3>
          <button class="quiet" type="button" :disabled="busy || form.exerciseIds.length >= maxDayExercises"
            @click="creatingExercise = true">New exercise</button>
        </div>
        <ExerciseBrowser ref="browser" multiple :exercises="exercises" :selected-ids="form.exerciseIds" :busy="busy" @choose="toggleExercise" @move="moveExercise" />
        <fieldset v-if="editingTargets" class="target-editor" :disabled="busy">
          <legend>Exercise targets</legend>
          <label for="target-exercise">Targets for</label>
          <select id="target-exercise" v-model="targetId">
            <option v-for="id in form.exerciseIds" :key="id" :value="id">{{ byId.get(id)?.name }}</option>
          </select>
          <div class="target-fields">
            <label>Sets<input v-model="editingTargets.sets" inputmode="numeric" placeholder="e.g. 3"></label>
            <label>Reps<input v-model="editingTargets.reps" placeholder="8 or 8–12"></label>
            <label>Rest (s)<input v-model="editingTargets.restSeconds" inputmode="numeric" placeholder="e.g. 90"></label>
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
    <KeepAlive>
      <DayWorkout v-if="currentDay" v-show="!form" :key="workoutKey" ref="workout"
        :training-date="plan?.schedule ? date : undefined" :exercises="members" :busy="busy" :save="saveWorkout" />
    </KeepAlive>
    <DayHistory v-if="currentDay" v-show="!form" :key="workoutKey" :exercises="members" :rows="training" />
  </section>
</template>
