<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import DayHistory from './DayHistory.vue';
import DayWorkout from './DayWorkout.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import PlanTargets from './PlanTargets.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import { catalogExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { editTargets, parseTargets, type TargetDraft } from './exerciseTargets';
import { displayLocale, toDateInput } from './format';
import { maxDayExercises, maxExerciseName, type Exercise, type ExerciseTargets, type RecordedExercise, type TrainingDay, type TrainingRecord, type WorkoutChange } from './training';
import { dayExercise, exerciseItems, itemTarget, localToday, nextTrainingDay, planCatalog, sessionExercises, suggestedSession, type PlanPreferences } from './trainingPlans';
import type { ViewRow } from './vault';
import type { WeightProfile } from './weightSuggestion';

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
const suggested = computed(() => plan.value && suggestedSession(plan.value, date.value, startDate.value));
const dayOverride = ref('');
type ExtraWorkout = { key: string; day: TrainingDay; resume?: RecordedExercise[] };
const extra = ref<ExtraWorkout>();
const restPicker = ref<'session' | 'exercise'>();
const returnDate = ref('');
function resetSelection() {
  dayOverride.value = '';
  extra.value = undefined;
  restPicker.value = undefined;
}
watch([() => plan.value?.id, date, startDate], () => {
  resetSelection();
  returnDate.value = '';
}, { flush: 'sync' });
const isRest = computed(() => suggested.value === null);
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
const currentDay = computed(() => extra.value?.day ?? (active.value ? active.value.row.local : templateDay.value));
const targetSession = computed(() => session.value ?? planCatalog.sessions[currentDay.value?.template?.sessionId ?? '']);
function exercisesFor(day?: TrainingDay | null, template = targetSession.value) {
  return (day?.exerciseIds ?? []).flatMap((id, index) => {
    const exercise = byId.value.get(id);
    return exercise ? [dayExercise(exercise, template, day?.targets?.[index])] : [];
  });
}
const members = computed(() => exercisesFor(currentDay.value));
const preview = computed(() => {
  if (!isRest.value || !upcoming.value) return;
  const { date, sessionId } = upcoming.value;
  const template = planCatalog.sessions[sessionId];
  const day = personalDay(sessionId)?.day ?? { name: template.name, exerciseIds: sessionExercises(template) };
  const tomorrow = new Date(today.value);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return { date, tomorrow: date === tomorrow.toISOString().slice(0, 10),
    name: day.name, template, exercises: exercisesFor(day, template) };
});
const recorded = computed(() => !isRest.value ? [] : props.training.flatMap(({ id, local, stamp }) =>
  local?.kind === 'session' && toDateInput(local.measuredAt).slice(0, 10) === date.value
    ? [{ id, entry: local, stamp }] : []
).sort((a, b) => b.entry.measuredAt.localeCompare(a.entry.measuredAt)));
const setCount = computed(() => recorded.value.reduce((total, row) => total + row.entry.sets.length, 0));
const dayTitle = computed(() => {
  if (setCount.value) {
    const label = date.value === today.value ? 'Trained today' : 'Training logged';
    return label + ' · ' + setCount.value + (setCount.value === 1 ? ' set' : ' sets');
  }
  return currentDay.value?.name ?? (isRest.value ? 'Planned rest day' : 'Training days');
});
const showTargets = computed(() => !!targetSession.value || members.value.some(exercise => exercise.override));
const planOpen = ref(false);
const showPlan = computed(() => planOpen.value || (!currentDay.value && !isRest.value));
const planToggle = useTemplateRef<HTMLButtonElement>('planToggle');
function planWorkoutKey(session: string, selection?: ExtraWorkout) {
  return [plan.value?.id, selection?.key ?? session, date.value].join('/');
}
const workoutKey = computed(() => plan.value ? planWorkoutKey(sessionId.value, extra.value) : active.value?.row.id);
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
const heading = useTemplateRef<HTMLHeadingElement>('heading');
const restDrafts = new Map<string, {
  session: string; extra?: ExtraWorkout; contains: (record: RecordedExercise) => boolean;
}>();
watch(workout, editor => {
  if (editor && isRest.value && workoutKey.value) {
    restDrafts.set(workoutKey.value, { session: sessionId.value, extra: extra.value, contains: editor.containsRecord });
  }
}, { flush: 'post' });

function focusDay() {
  planOpen.value = false;
  void nextTick(() => heading.value?.focus());
}
function openRestWorkout(session: string, selection?: ExtraWorkout) {
  restPicker.value = undefined;
  dayOverride.value = session;
  extra.value = selection;
  focusDay();
}
function logExercise(id: string) {
  openRestWorkout('', { key: 'exercise-' + id, day: { name: byId.value.get(id)!.name, exerciseIds: [id] } });
}
function continueWorkout() {
  const available = recorded.value.filter(row => byId.value.has(row.entry.exerciseId));
  const latest = available[0];
  if (!latest) { restPicker.value = 'exercise'; return; }
  for (const [key, draft] of restDrafts) {
    if (key === planWorkoutKey(draft.session, draft.extra) && draft.contains(latest)) {
      openRestWorkout(draft.session, draft.extra);
      return;
    }
  }
  // DayWorkout writes a shared timestamp. Never infer a template from exercise overlap.
  const group = available.filter(row => row.entry.measuredAt === latest.entry.measuredAt);
  const unique = new Set(group.map(row => row.entry.exerciseId));
  const resume = unique.size === group.length ? group : [latest];
  openRestWorkout('', { key: crypto.randomUUID(), resume,
    day: { name: 'Recorded workout', exerciseIds: resume.map(row => row.entry.exerciseId) } });
}
async function backToRest() {
  if (!await flushWorkout()) return;
  if (returnDate.value) date.value = returnDate.value;
  resetSelection();
  focusDay();
}
function visitNext(next: string) {
  const origin = date.value;
  date.value = next;
  returnDate.value = origin;
  focusDay();
}

function flushWorkout() { return workout.value?.flush() ?? Promise.resolve(true); }
defineExpose({ flushWorkout });

async function selectDay(event: Event) {
  const field = event.target as HTMLSelectElement;
  const id = field.value;
  field.value = plan.value ? sessionId.value : selected.value;
  if (!await flushWorkout()) return;
  planOpen.value = true;
  if (plan.value) {
    resetSelection();
    dayOverride.value = id;
  }
  else selected.value = id;
}

async function changePlan(preferences: PlanPreferences) {
  if (!await flushWorkout() || !await props.savePlanPreferences(preferences)) return false;
  planOpen.value = true;
  return true;
}

function saveWeightProfile(id: string, profile?: WeightProfile) {
  const weightProfiles = { ...props.planPreferences.weightProfiles };
  if (profile) weightProfiles[id] = profile;
  else delete weightProfiles[id];
  return props.savePlanPreferences({ ...props.planPreferences, weightProfiles });
}

async function changeDate(event: Event) {
  const field = event.target as HTMLInputElement;
  const value = field.value;
  field.value = date.value;
  if (await flushWorkout()) {
    date.value = value;
    planOpen.value = !isRest.value;
    if (isRest.value) focusDay();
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
        <p v-if="(currentDay || isRest) && !form" class="muted">{{ shortDate.format(new Date(plan?.schedule ? date : workout?.workoutDate || today)) }}<template v-if="plan"> · {{ plan.name }}</template></p>
        <h1 ref="heading" tabindex="-1">{{ form ? 'Training days' : dayTitle }}</h1>
        <p v-if="isRest && !form && (currentDay || setCount)" class="muted">Planned rest day<template v-if="currentDay && setCount"> · {{ currentDay.name }}</template></p>
      </div>
      <button v-if="(currentDay || isRest) && !form" ref="planToggle" class="quiet disclosure" type="button" :aria-expanded="showPlan" aria-controls="plan-details" @click="planOpen = !planOpen">{{ plan?.schedule ? 'Plan & date' : 'Day details' }}</button>
    </div>
    <button v-if="!form && ((isRest && currentDay) || returnDate)" type="button" class="quiet rest-back" :disabled="busy" @click="backToRest">‹ Back to {{ returnDate ? shortDate.format(new Date(returnDate)) : 'day overview' }}</button>
    <div v-show="form || showPlan" id="plan-details" class="card exercise-card">
      <template v-if="!form">
        <TrainingPlanPicker :preferences="planPreferences" :busy="busy" :save="changePlan" :days="props.days" :training="training">
          <div v-if="plan?.schedule" class="exercise-control">
            <label for="plan-date">Training date</label>
            <input id="plan-date" :value="date" type="date" :disabled="busy" @change="changeDate">
          </div>
        </TrainingPlanPicker>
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
            <button v-if="upcoming && !isRest" type="button" class="quiet" :disabled="busy" @click="date = upcoming.date">
              Next · {{ shortDate.format(new Date(upcoming.date)) }} · {{ personalDay(upcoming.sessionId)?.day.name ?? planCatalog.sessions[upcoming.sessionId].name }}
            </button>
            <button v-if="active || templateDay" type="button" :class="{ quiet: active }" :disabled="busy" @click="openForm(true)">{{ active ? 'Edit day' : 'Customize day' }}</button>
            <button v-if="!plan" type="button" :disabled="busy" @click="openForm()">New training day</button>
            <button v-if="!plan && !active" type="button" class="quiet" :disabled="busy" @click="emit('exercises')">Manage exercises</button>
          </div>
        </div>
        <PlanTargets v-if="currentDay && showTargets" :key="targetSession?.name ?? active?.row.id" :session="targetSession" :exercises="members" />
        <button v-if="currentDay || isRest" class="quiet" type="button" @click="closePlan">Done</button>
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
    <section v-if="isRest && plan && !currentDay && !form" class="rest-overview" aria-label="Rest day overview">
      <button v-if="setCount" type="button" :disabled="busy" @click="continueWorkout">Continue workout</button>
      <PlanTargets v-if="preview" :key="plan.id + date" class="card rest-preview" preview
        :session="preview.template" :exercises="preview.exercises">
        <template #summary>
          <span class="rest-caption">{{ preview.tomorrow ? 'Tomorrow' : 'Next workout' }} · {{ shortDate.format(new Date(preview.date)) }}</span>
          <strong>{{ preview.name }}</strong>
        </template>
        <button class="quiet" type="button" :disabled="busy" @click="visitNext(preview.date)">Go to {{ shortDate.format(new Date(preview.date)) }} ›</button>
      </PlanTargets>
      <div class="rest-actions">
        <button class="quiet disclosure" type="button" :disabled="busy" aria-controls="rest-sessions" :aria-expanded="restPicker === 'session'"
          @click="planOpen = false; restPicker = restPicker === 'session' ? undefined : 'session'">{{ date === today ? 'Train today' : 'Choose workout' }}</button>
        <button class="quiet disclosure" type="button" :disabled="busy" aria-controls="rest-exercises" :aria-expanded="restPicker === 'exercise'"
          @click="planOpen = false; restPicker = restPicker === 'exercise' ? undefined : 'exercise'">Log workout</button>
      </div>
      <div v-show="restPicker === 'session'" id="rest-sessions" class="card rest-sessions">
        <button v-for="id in plan.sessionIds" :key="id" class="quiet" type="button" :disabled="busy"
          @click="openRestWorkout(id)">{{ personalDay(id)?.day.name ?? planCatalog.sessions[id].name }}</button>
      </div>
      <div v-show="restPicker === 'exercise'" id="rest-exercises" class="card">
        <ExerciseBrowser v-if="restPicker === 'exercise'" :exercises="exercises" :selected-ids="[]" :busy="busy" @choose="logExercise" />
      </div>
    </section>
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
        :history="training" :profiles="planPreferences.weightProfiles" :save-profile="saveWeightProfile"
        :training-date="plan?.schedule ? date : undefined" :resume="extra?.resume" :exercises="members" :busy="busy" :save="saveWorkout" />
    </KeepAlive>
    <DayHistory v-if="currentDay" v-show="!form" :key="workoutKey" :exercises="members" :rows="training" />
  </section>
</template>
