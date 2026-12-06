<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import DayHistory from './DayHistory.vue';
import MuscleMap from './MuscleMap.vue';
import { beginWorkout, type WorkoutDraft } from './workout';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import PlanTargets from './PlanTargets.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import WorkoutList from './WorkoutList.vue';
import type { SaveWeightProfile } from './weightSuggestion';
import { catalogExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { editTargets, parseTargets, type TargetDraft } from './exerciseTargets';
import { displayLocale, toDateInput } from './format';
import { maxDayExercises, maxExerciseName, type Exercise, type ExerciseTargets, type TrainingDay, type TrainingRecord } from './training';
import { dayExercise, exerciseItems, itemTarget, localToday, nextTrainingDay, planCatalog, sessionExercises, suggestedSession, type PlanPreferences } from './trainingPlans';
import type { ViewRow } from './vault';


const props = defineProps<{
  days: ViewRow<TrainingDay>[];
  training: ViewRow<TrainingRecord>[];
  busy: boolean;
  planPreferences: PlanPreferences;
  saveProfile: SaveWeightProfile;
  savePlanPreferences: (preferences: PlanPreferences) => Promise<boolean>;
  saveDay: (id: string, value: TrainingDay | null, stamp?: string) => Promise<boolean>;
  saveExercise: (id: string, value: Exercise) => Promise<boolean>;
  library: boolean;
  running: boolean;
  useServer: (row: ViewRow<TrainingDay>) => Promise<boolean>;
}>();
const emit = defineEmits<{ exercises: []; plans: []; home: []; start: [WorkoutDraft] }>();
const picker = useTemplateRef<InstanceType<typeof TrainingPlanPicker>>('picker');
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
const restPicker = ref<'session' | 'exercise'>();
const returnDate = ref('');
const expanded = ref(false);
function resetSelection() {
  dayOverride.value = '';
  expanded.value = false;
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
const currentDay = computed(() => active.value ? active.value.row.local : templateDay.value);
const targetSession = computed(() => session.value ?? planCatalog.sessions[currentDay.value?.template?.sessionId ?? '']);
function exercisesFor(day?: TrainingDay | null, template = targetSession.value) {
  return (day?.exerciseIds ?? []).flatMap((id, index) => {
    const exercise = byId.value.get(id);
    return exercise ? [dayExercise(exercise, template, day?.targets?.[index])] : [];
  });
}
const members = computed(() => exercisesFor(currentDay.value));
const preview = computed(() => {
  if (!upcoming.value) return;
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
const overview = computed(() => currentDay.value
  ? { name: currentDay.value.name, exercises: members.value, template: targetSession.value }
  : preview.value);
const structured = computed(() => overview.value?.template?.blocks.some(block => block.format !== 'sets' || block.sourceUrl));
function previewTime() {
  const now = new Date();
  return date.value === today.value ? now : new Date(date.value + toDateInput(now.toISOString()).slice(10));
}
const muscles = computed(() => overview.value?.exercises.flatMap(item =>
  exercises.value.find(exercise => exercise.id === item.id)?.muscleGroup ?? []) ?? []);
const totalSets = computed(() => {
  const counts = overview.value?.exercises.map(member =>
    member.override?.sets ?? exerciseItems(overview.value?.template, member.id)[0]?.item.sets);
  return counts?.every(n => n) ? counts.reduce<number>((sum, n) => sum + n!, 0) : 0;
});
const week = computed(() => {
  if (!plan.value?.schedule || !date.value) return [];
  const start = new Date(date.value);
  start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const value = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10);
    return { label, value, session: suggestedSession(plan.value!, value, startDate.value) };
  });
});
const showTargets = computed(() => !!targetSession.value || members.value.some(exercise => exercise.override));
const planOpen = ref(false);
const showPlan = computed(() => planOpen.value || !plan.value);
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
function backToToday() {
  date.value = returnDate.value || today.value;
  resetSelection();
}
function closePicker() { restPicker.value = undefined; }
const backAction = computed(() => {
  if (props.library && form.value && creatingExercise.value) return () => { creatingExercise.value = false; };
  if (browser.value?.backAction) return browser.value.backAction;
  if (props.library) {
    if (form.value) return () => { form.value = undefined; };
  } else {
    if (restPicker.value) return closePicker;
    if (returnDate.value || (isRest.value && dayOverride.value)) return backToToday;
  }
});
defineExpose({ backAction, closePicker });
function startWorkout(id?: string) {
  if (!members.value.length) return;
  const draft = beginWorkout(currentDay.value!.name, members.value, date.value);
  if (id) draft.selected = id;
  emit('start', draft);
}
function logExercise(id: string) {
  emit('start', beginWorkout('Free workout', [dayExercise(byId.value.get(id)!)], date.value));
}
function continueWorkout() {
  const available = recorded.value.filter(row => byId.value.has(row.entry.exerciseId));
  const latest = available[0];
  if (!latest) { restPicker.value = 'exercise'; return; }
  // Legacy rest-day entries have a shared timestamp but no stored cursor.
  const group = available.filter(row => row.entry.measuredAt === latest.entry.measuredAt);
  const unique = new Set(group.map(row => row.entry.exerciseId));
  const resume = unique.size === group.length ? group : [latest];
  emit('start', beginWorkout('Recorded workout',
    resume.map(row => dayExercise(byId.value.get(row.entry.exerciseId)!)), date.value, resume));
}
function visitNext(next: string) {
  const origin = date.value;
  date.value = next;
  returnDate.value = origin;
}
function selectDay(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  resetSelection();
  if (plan.value) dayOverride.value = id;
  else selected.value = id;
}
async function changePlan(preferences: PlanPreferences) {
  if (!await props.savePlanPreferences(preferences)) return false;
  planOpen.value = true;
  return true;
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
    if (!draft.template && plan.value && !await changePlan({ ...props.planPreferences, activeId: '' })) return;
    selected.value = draft.id;
    form.value = undefined;
    planOpen.value = true;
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
  <section v-if="!library" class="training-home">
    <div class="home-heading">
      <h1>Training</h1>
      <button class="quiet" type="button" @click="planOpen = true; emit('plans')">{{ shortDate.format(new Date(date || today)) }}</button>
    </div>
    <button v-if="date !== today || dayOverride" class="quiet" type="button" @click="backToToday">‹ Back to {{ returnDate ? shortDate.format(new Date(returnDate)) : 'today' }}</button>
    <button v-if="running" type="button" class="start-workout" @click="emit('home')">Return to workout</button>
    <template v-if="restPicker === 'exercise'">
      <button type="button" class="quiet back" @click="closePicker">‹ Back to training</button>
      <div class="card catalog-surface"><h2>Choose an exercise</h2>
        <ExerciseBrowser ref="browser" :exercises="exercises" :selected-ids="[]" :busy="busy || running" @choose="logExercise" />
      </div>
    </template>
    <template v-else>
      <slot name="completed" />
      <div v-if="preview" class="rest-context">
        <h2>{{ isRest ? 'Rest day' : 'Before plan start' }}</h2>
        <p class="muted">Next workout · {{ preview.tomorrow ? 'Tomorrow' : shortDate.format(new Date(preview.date)) }}</p>
        <button v-if="setCount && !running" type="button" :disabled="busy" @click="continueWorkout">Continue recorded workout · {{ setCount }} sets</button>
      </div>
      <section v-if="overview" class="card workout-preview">
        <div class="workout-hero">
          <div>
            <p>{{ plan?.name ?? 'My training day' }}</p>
            <h2>{{ overview.name }}</h2>
            <small>{{ overview.exercises.length }} {{ overview.exercises.length === 1 ? 'exercise' : 'exercises' }}<template v-if="totalSets"> · {{ totalSets }} {{ totalSets === 1 ? 'set' : 'sets' }}</template></small>
          </div>
          <MuscleMap v-if="muscles.length" :group="muscles[0]" :highlight="muscles" />
        </div>
        <div class="preview-actions">
          <WorkoutList v-if="!preview && (!expanded || !structured)" :exercises="expanded ? members : members.slice(0, 3)"
            :history="training" :time="previewTime()" :profiles="planPreferences.weightProfiles" :save-profile="saveProfile"
            :busy="busy || running" @select="startWorkout" />
          <button v-if="preview || members.length > 3 || structured" type="button" class="quiet disclosure" :aria-expanded="expanded" @click="expanded = !expanded">
            {{ expanded ? 'Show less' : preview ? 'Preview workout' : 'View all exercises' }}
          </button>
          <PlanTargets v-if="expanded && (preview || structured)" :exercises="overview.exercises" :session="overview.template" />
          <button v-if="preview && expanded" class="quiet" type="button" @click="visitNext(preview.date)">Go to {{ shortDate.format(new Date(preview.date)) }} ›</button>
        </div>
      </section>
      <button v-if="currentDay && !running" class="start-workout" type="button" :disabled="busy || !members.length" @click="startWorkout()">▷ Start workout</button>
      <div v-if="!overview && !running" class="card first-training">
        <h2>Start training</h2>
        <p class="muted">Pick an exercise to log your first set.</p>
        <button type="button" @click="restPicker = 'exercise'">Train without a plan</button>
        <button class="quiet" type="button" @click="emit('plans')">Choose a plan ›</button>
      </div>
      <template v-else-if="!running">
        <button v-if="preview" class="quiet disclosure" type="button" :aria-expanded="restPicker === 'session'"
          @click="restPicker = restPicker ? undefined : 'session'">Train {{ date === today ? 'today' : 'this day' }} anyway</button>
        <div v-if="restPicker === 'session'" class="card rest-sessions">
          <button v-for="id in plan!.sessionIds" :key="id" class="quiet" type="button" @click="resetSelection(); dayOverride = id">
            {{ personalDay(id)?.day.name ?? planCatalog.sessions[id].name }}
          </button>
        </div>
        <button type="button" class="quiet" @click="restPicker = 'exercise'">＋ Train without a plan</button>
      </template>
      <slot name="weight" />
    </template>
  </section>
  <section v-else class="training-days">
    <div v-if="plan && !form" class="card active-plan">
      <p class="muted">Active plan<template v-if="plan.schedule?.kind === 'calendar'"> · {{ plan.schedule.days.filter(Boolean).length * 7 / plan.schedule.days.length }} days a week</template></p>
      <h2>{{ plan.name }}</h2>
      <div v-if="week.length" class="week-strip">
        <button v-for="day in week" :key="day.value" type="button" :class="{ quiet: !day.session }"
          :aria-label="day.label + ' · ' + (day.session ? planCatalog.sessions[day.session].name : 'Rest day')"
          @click="date = day.value; planOpen = true">{{ day.label[0] }}</button>
      </div>
      <button class="quiet disclosure" type="button" :aria-expanded="showPlan" aria-controls="plan-details" @click="planOpen = !planOpen">{{ plan.schedule ? 'View schedule' : 'Day details' }}</button>
    </div>
    <div v-if="!showPlan && !form" class="card manage-plan">
      <h3>Manage training</h3>
      <button class="quiet" type="button" @click="planOpen = true; nextTick(() => picker?.browse())">Change plan ›</button>
      <button class="quiet" type="button" @click="openForm()">Create a training day ›</button>
    </div>
    <div v-if="form || showPlan" id="plan-details" class="card exercise-card">
      <template v-if="!form">
        <TrainingPlanPicker ref="picker" :preferences="planPreferences" :busy="busy" :save="changePlan" :days="props.days" :training="training">
          <div v-if="plan?.schedule" class="exercise-control">
            <label for="plan-date">Training date</label>
            <input id="plan-date" v-model="date" type="date" :disabled="busy">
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
        <button v-if="currentDay || preview" type="button" class="to-training" @click="emit('home')">{{ running ? 'Return to workout' : 'Go to training' }}</button>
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
    <DayHistory v-if="currentDay && showPlan && !form" :exercises="members" :rows="training" />
  </section>
</template>
