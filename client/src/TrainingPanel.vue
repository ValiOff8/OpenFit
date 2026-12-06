<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import EntryDate from './EntryDate.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { catalogExercises, compareExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import HistoryList from './HistoryList.vue';
import ProgressChart from './ProgressChart.vue';
import SetHistory from './SetHistory.vue';
import SetFields from './SetFields.vue';
import { dateTime, entryTime, toDateInput } from './format';
import type { ChartSeries } from './progress';
import { blankSet, editSet, highestWeight, maxSetGrams, parseSets, type Exercise, type SetDraft, type TrainingEntry, type TrainingRecord } from './training';
import { toDisplayWeight, weightInput, weightUnit } from './units';
import type { ViewRow } from './vault';

type TrainingRow = ViewRow<TrainingRecord>;
const localOnly = __OPENFIT_OFFLINE__;
const props = defineProps<{
  progress: boolean;
  running: boolean;
  rows: TrainingRow[];
  busy: boolean;
  saveRecord: (id: string, value: TrainingRecord | null, stamp?: string) => Promise<boolean>;
  useServer: (row: TrainingRow) => Promise<boolean>;
}>();
const emit = defineEmits<{ start: [ExerciseChoice]; history: []; browse: []; navigate: [restore: () => void] }>();
const logging = ref(false);
const selected = defineModel<string>('exercise', { required: true });
const browsing = ref(false);
const browser = useTemplateRef<InstanceType<typeof ExerciseBrowser>>('browser');
const activeSelect = useTemplateRef<HTMLSelectElement>('activeSelect');
const exerciseForm = ref<'new' | 'rename'>();
const exerciseRevision = ref<{ id: string; stamp: string; initial: Exercise }>();
const editing = ref<TrainingRow>();
const trainingDate = ref<string | null>(null);
const sets = ref<SetDraft[]>([]);
const error = ref(false);

const source = (row: TrainingRow) => row.local ?? row.remote ?? row.previous;
const getExercise = (value: TrainingRecord | null) => value?.kind === 'exercise' ? value : null;
const getSession = (value: TrainingRecord | null) => value?.kind === 'session' ? value : null;
const personal = computed(() => props.rows.flatMap(row => {
  const exercise = getExercise(source(row));
  return exercise ? [{ row, exercise }] : [];
}));
const personalChoices = computed<ExerciseChoice[]>(() => personal.value.map(({ row, exercise }) => ({
  id: row.id, name: exercise.name, muscleGroup: exercise.muscleGroup,
})));
const exercises = computed(() => [...personalChoices.value, ...catalogExercises]);
const quickChoices = computed(() => {
  const used = new Set(props.rows.map(row => getSession(source(row))?.exerciseId));
  const catalog = catalogExercises.filter(item => used.has(item.id) || item.id === selected.value);
  return [...personalChoices.value, ...catalog].sort(compareExercises);
});
const active = computed(() => quickChoices.value.find(item => item.id === selected.value) ?? quickChoices.value[0]);
const activePersonal = computed(() => personal.value.find(item => item.row.id === active.value?.id));
const conflictExercises = computed(() => new Set(props.rows
  .filter(row => row.conflict)
  .map(row => getSession(source(row))?.exerciseId ?? row.id)));
const history = computed(() => props.rows.flatMap(row => {
  const session = getSession(source(row));
  return session && session.exerciseId === active.value?.id ? [{ row, session }] : [];
}).sort((a, b) => Number(b.row.conflict) - Number(a.row.conflict) ||
  Date.parse(b.session.measuredAt) - Date.parse(a.session.measuredAt)));
const workouts = computed(() => history.value.flatMap(({ row }) => {
  const session = getSession(row.local);
  return session ? [{ session, id: row.id, measuredAt: session.measuredAt, pending: row.pending || row.conflict }] : [];
}));
const trainingSeries = computed<ChartSeries[]>(() => {
  const metrics: (Omit<ChartSeries, 'points'> & { measure: (session: TrainingEntry) => number })[] = [
    { label: 'Heaviest set', unit: weightUnit.value, measure: session => toDisplayWeight(highestWeight(session) / 1000) },
    { label: 'Volume', title: 'Training volume', unit: weightUnit.value,
      measure: session => toDisplayWeight(session.sets.reduce((sum, set) => sum + set.grams * set.reps, 0) / 1000),
      description: 'Weight × reps, added up across all sets.' },
    { label: 'Reps', title: 'Total reps', unit: 'reps', measure: session => session.sets.reduce((sum, set) => sum + set.reps, 0) },
    { label: 'Sets', title: 'Total sets', unit: 'sets', measure: session => session.sets.length },
  ];
  return metrics.map(({ measure, ...metric }) => ({
    ...metric, points: workouts.value.map(({ session, ...point }) => ({ ...point, value: measure(session) })),
  }));
});

function resetEntry() {
  editing.value = undefined;
  trainingDate.value = null;
  sets.value = [blankSet()];
}
function resetExercise() {
  exerciseForm.value = undefined;
  exerciseRevision.value = undefined;
}
const backAction = computed(() => {
  if (props.progress) {
    if (editing.value) return resetEntry;
    if (logging.value) return () => { logging.value = false; };
  } else {
    if (exerciseForm.value) return resetExercise;
    if (browser.value?.backAction) return browser.value.backAction;
    if (browsing.value) return toggleBrowser;
  }
});
defineExpose({ backAction });
watch(() => active.value?.id, id => {
  if (id) selected.value = id;
  resetEntry();
  if (exerciseForm.value === 'rename') resetExercise();
  error.value = false;
}, { immediate: true });

async function toggleBrowser() {
  resetExercise();
  browsing.value = !browsing.value;
  await nextTick();
  if (browsing.value) browser.value?.focusOverview();
  else activeSelect.value?.focus();
}

async function chooseExercise(id: string) {
  if (window.HybridWebView && browser.value) {
    const search = browser.value.searchView();
    const wasBrowsing = browsing.value;
    emit('navigate', () => {
      browsing.value = true;
      void nextTick(() => {
        // Logging a set may have added the first exercise to the quick choices.
        browsing.value = wasBrowsing || !!active.value;
        browser.value?.restoreSearch(search);
      });
    });
  }
  resetExercise();
  selected.value = id;
  browsing.value = false;
  await nextTick();
  activeSelect.value?.focus();
}

function openExercise(form: 'new' | 'rename') {
  error.value = false;
  browsing.value = false;
  exerciseForm.value = form;
  const item = activePersonal.value;
  exerciseRevision.value = form === 'rename' && item ? {
    id: item.row.id, stamp: item.row.stamp, initial: item.exercise,
  } : undefined;
}

async function saveExercise(exercise: Exercise) {
  const revision = exerciseRevision.value;
  const id = revision?.id ?? crypto.randomUUID();
  if (await props.saveRecord(id, exercise, revision?.stamp)) {
    selected.value = id;
    resetExercise();
  }
}

async function editEntry(row: TrainingRow) {
  const session = getSession(source(row));
  if (!session) return;
  error.value = false;
  editing.value = row;
  trainingDate.value = toDateInput(session.measuredAt);
  sets.value = session.sets.map(editSet);
  await nextTick();
  document.getElementById('training-date')?.focus();
}

async function saveEntry() {
  error.value = false;
  const exerciseId = active.value?.id;
  const original = editing.value ? getSession(source(editing.value)) : null;
  const measured = entryTime(trainingDate.value, original?.measuredAt);
  const last = sets.value.at(-1);
  const items = parseSets(last && !last.weight && !last.reps ? sets.value.slice(0, -1) : sets.value);
  if (!exerciseId || !Number.isFinite(measured.valueOf()) || !items) {
    error.value = true;
    return;
  }
  const session: TrainingEntry = { kind: 'session', exerciseId, measuredAt: measured.toISOString(), sets: items };
  if (await props.saveRecord(editing.value?.id ?? crypto.randomUUID(), session, editing.value?.stamp)) resetEntry();
}

async function remove(row: TrainingRow) {
  if (await props.saveRecord(row.id, null, row.stamp) && editing.value?.id === row.id) resetEntry();
}

async function acceptServer(row: TrainingRow) {
  if (!await props.useServer(row)) return;
  if (editing.value?.id === row.id) resetEntry();
  if (exerciseRevision.value?.id === row.id) resetExercise();
}
</script>

<template>
  <section class="training">
    <p v-if="error" class="notice error training-error" role="alert">
      Enter a valid date and time, 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps per set.
    </p>

    <template v-if="progress">
      <div v-if="active" class="progress-picker">
        <select aria-label="Select exercise" :value="active.id" @change="chooseExercise(($event.target as HTMLSelectElement).value)">
          <option v-for="item in quickChoices" :key="item.id" :value="item.id">
            {{ exerciseOptionLabel(item) }}{{ conflictExercises.has(item.id) ? ' · Conflict' : '' }}
          </option>
        </select>
        <button v-if="!editing" type="button" class="quiet" :aria-expanded="logging" @click="logging = !logging">{{ logging ? 'Close entry' : 'Log past workout' }}</button>
      </div>
      <div v-else class="card">
        <p>No workouts yet.</p>
        <button class="quiet" type="button" @click="emit('browse')">Browse exercises ›</button>
      </div>
    </template>
    <section v-else class="card exercise-card" :class="{ 'catalog-surface': !exerciseForm && (browsing || !active) }" aria-label="Exercises">
      <div class="exercise-heading">
        <h2>Exercises</h2>
        <div>
          <button type="button" class="quiet" :disabled="busy" @click="openExercise('new')">New exercise</button>
          <button v-if="browsing" type="button" class="catalog-close" aria-label="Close search" @click="toggleBrowser">×</button>
        </div>
      </div>
      <div v-if="active && !browsing" class="exercise-toolbar">
        <div class="exercise-control">
          <label for="active-exercise">Select exercise</label>
          <select id="active-exercise" ref="activeSelect" :value="active.id" :disabled="busy"
            @change="chooseExercise(($event.target as HTMLSelectElement).value)">
            <option v-for="item in quickChoices" :key="item.id" :value="item.id">
              {{ exerciseOptionLabel(item) }}{{ conflictExercises.has(item.id) ? ' · Conflict' : '' }}
            </option>
          </select>
        </div>
        <div class="exercise-actions">
          <button type="button" :disabled="busy" @click="toggleBrowser">Browse exercises</button>
          <button v-if="activePersonal && !activePersonal.row.conflict" type="button" class="quiet" :disabled="busy"
            @click="openExercise('rename')">Rename exercise</button>
        </div>
      </div>

      <ExerciseBrowser v-if="!exerciseForm && (browsing || !active)" ref="browser" :exercises="exercises"
        :selected-ids="active ? [active.id] : []" :busy="busy" @choose="chooseExercise" />
      <p v-if="activePersonal?.row.pending && !activePersonal.row.conflict" class="exercise-pending entry-status pending">Exercise pending</p>
      <div v-if="activePersonal?.row.conflict" class="exercise-conflict">
        <p><strong>Exercise conflict</strong> · Server: {{ getExercise(activePersonal.row.remote)?.name ?? 'deleted' }}</p>
        <div class="exercise-actions">
          <button type="button" class="quiet" :disabled="busy" @click="openExercise('rename')">Edit name</button>
          <button type="button" class="quiet" :disabled="busy" @click="acceptServer(activePersonal.row)">Use server version</button>
        </div>
      </div>
      <ExerciseForm v-if="exerciseForm" :key="exerciseForm" :initial="exerciseRevision?.initial" :busy="busy"
        @save="saveExercise" @cancel="resetExercise" />
      <div v-if="active && !browsing && !exerciseForm" class="exercise-actions library-actions">
        <button type="button" :disabled="busy" @click="emit('start', active)">{{ running ? 'Return to workout' : 'Start workout' }}</button>
        <button type="button" class="quiet" @click="emit('history')">View set history ›</button>
      </div>
    </section>

    <div v-if="progress && active" class="dashboard training-dashboard">
      <section v-if="logging || editing" class="card editor" aria-labelledby="training-editor-heading">
        <h2 id="training-editor-heading">{{ editing?.conflict ? 'Resolve workout conflict' : editing ? 'Edit workout' : 'Log workout' }}</h2>
        <form @submit.prevent="saveEntry">
          <EntryDate v-model="trainingDate" id="training-date" label="Workout date and time" :busy="busy" :editing="!!editing" />
          <SetFields v-model="sets" :busy="busy" />
          <button :disabled="busy">{{ editing?.conflict ? 'Save as new workout version' : 'Save workout' }}</button>
          <button v-if="editing" type="button" class="quiet" :disabled="busy" @click="resetEntry">Cancel</button>
        </form>
      </section>

      <ProgressChart :key="active.id" :subject="active.name" :series="trainingSeries"
        empty-message="Log a workout to see your progress over time."
        singular="workout" plural="workouts" />

      <section class="card history training-history" aria-labelledby="training-history-heading">
        <HistoryList :key="active.id" :items="history" label="Workouts">
          <template #heading><h2 id="training-history-heading">Set history</h2></template>
          <template #empty><p class="muted">There are no sets for this exercise yet.</p></template>
          <template #default="{ items }">
            <article v-for="{ row, session } in items" :key="row.id" class="training-history-entry"
              :class="{ 'training-conflict': row.conflict }">
              <div class="training-entry-header">
                <div>
                  <h3><time :datetime="session.measuredAt">{{ dateTime.format(new Date(session.measuredAt)) }}</time></h3>
                  <p v-if="!row.local" class="muted">Deleted</p>
                  <p v-if="row.conflict" class="entry-status pending">Conflict</p>
                  <p v-else-if="row.pending" class="entry-status pending">Pending</p>
                  <p v-else-if="!localOnly" class="entry-status">Up to date</p>
                </div>
                <div class="row-actions">
                  <button v-if="row.local || row.conflict" type="button" class="quiet" :disabled="busy"
                    @click="editEntry(row)">{{ row.conflict ? 'Edit workout version' : 'Edit workout' }}</button>
                  <ConfirmDelete v-if="row.local || row.conflict && row.remote" label="Delete workout"
                    question="Delete this workout?" :disabled="busy" @confirm="remove(row)" />
                </div>
              </div>
              <SetHistory v-if="getSession(row.local)" :sets="getSession(row.local)!.sets" label="Local sets" />
              <div v-if="row.conflict" class="server-training">
                <template v-if="getSession(row.remote)">
                  <strong>Server version</strong>
                  <p>{{ dateTime.format(new Date(getSession(row.remote)!.measuredAt)) }}</p>
                  <SetHistory :sets="getSession(row.remote)!.sets" label="Server sets" />
                </template>
                <p v-else>Server version deleted</p>
                <button type="button" class="quiet" :disabled="busy" @click="acceptServer(row)">Use server version</button>
              </div>
            </article>
          </template>
        </HistoryList>
      </section>
    </div>
  </section>
</template>
