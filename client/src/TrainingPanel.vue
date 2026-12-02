<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import EntryDate from './EntryDate.vue';
import HistoryList from './HistoryList.vue';
import ProgressChart from './ProgressChart.vue';
import SetHistory from './SetHistory.vue';
import SetFields from './SetFields.vue';
import { dateTime, displayLocale, entryTime, toDateInput } from './format';
import type { ChartSeries } from './progress';
import { blankSet, editSet, highestWeight, maxExerciseName, maxSetGrams, parseSets, type Exercise, type SetDraft, type TrainingEntry, type TrainingRecord } from './training';
import { toDisplayWeight, weightInput, weightUnit } from './units';
import type { ViewRow } from './vault';

type TrainingRow = ViewRow<TrainingRecord>;
const localOnly = __OPENFIT_OFFLINE__;
const props = defineProps<{
  rows: TrainingRow[];
  busy: boolean;
  saveRecord: (id: string, value: TrainingRecord | null, stamp?: string) => Promise<boolean>;
  useServer: (row: TrainingRow) => Promise<boolean>;
}>();
const selected = ref('');
const exerciseForm = ref<'new' | 'rename'>();
const exerciseName = ref('');
const exerciseRevision = ref<{ id: string; stamp: string }>();
const editing = ref<TrainingRow>();
const trainingDate = ref<string | null>(null);
const sets = ref<SetDraft[]>([]);
const error = ref<'exercise' | 'workout' | ''>('');

const source = (row: TrainingRow) => row.local ?? row.remote ?? row.previous;
const getExercise = (value: TrainingRecord | null) => value?.kind === 'exercise' ? value : null;
const getSession = (value: TrainingRecord | null) => value?.kind === 'session' ? value : null;
const exercises = computed(() => props.rows.flatMap(row => {
  const exercise = getExercise(source(row));
  return exercise ? [{ row, exercise }] : [];
}).sort((a, b) => a.exercise.name.localeCompare(b.exercise.name, displayLocale) || a.row.id.localeCompare(b.row.id)));
const active = computed(() => exercises.value.find(item => item.row.id === selected.value) ?? exercises.value[0]);
const conflictExercises = computed(() => new Set(props.rows
  .filter(row => row.conflict)
  .map(row => getSession(source(row))?.exerciseId ?? row.id)));
const history = computed(() => props.rows.flatMap(row => {
  const session = getSession(source(row));
  return session?.exerciseId === active.value?.row.id && session ? [{ row, session }] : [];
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
  exerciseName.value = '';
  exerciseRevision.value = undefined;
}
watch(() => active.value?.row.id, () => {
  resetEntry();
  resetExercise();
  error.value = '';
}, { immediate: true });

function openExercise(form: 'new' | 'rename') {
  error.value = '';
  exerciseForm.value = form;
  exerciseName.value = form === 'rename' ? active.value?.exercise.name ?? '' : '';
  exerciseRevision.value = form === 'rename' && active.value ? {
    id: active.value.row.id, stamp: active.value.row.stamp,
  } : undefined;
}

async function saveExercise() {
  error.value = '';
  const name = exerciseName.value.trim();
  if (!name || name.length > maxExerciseName) {
    error.value = 'exercise';
    return;
  }
  const revision = exerciseRevision.value;
  const id = revision?.id ?? crypto.randomUUID();
  const exercise: Exercise = { kind: 'exercise', name };
  if (await props.saveRecord(id, exercise, revision?.stamp)) {
    selected.value = id;
    resetExercise();
  }
}

async function editEntry(row: TrainingRow) {
  const session = getSession(source(row));
  if (!session) return;
  error.value = '';
  editing.value = row;
  trainingDate.value = toDateInput(session.measuredAt);
  sets.value = session.sets.map(editSet);
  await nextTick();
  document.getElementById('training-date')?.focus();
}

async function saveEntry() {
  error.value = '';
  const exerciseId = active.value?.row.id;
  const original = editing.value ? getSession(source(editing.value)) : null;
  const measured = entryTime(trainingDate.value, original?.measuredAt);
  const last = sets.value.at(-1);
  const items = parseSets(last && !last.weight && !last.reps ? sets.value.slice(0, -1) : sets.value);
  if (!exerciseId || !Number.isFinite(measured.valueOf()) || !items) {
    error.value = 'workout';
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
      <template v-if="error === 'exercise'">Enter an exercise name of up to 64 characters.</template>
      <template v-else>Enter a valid date and time, 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps per set.</template>
    </p>

    <section class="card exercise-card" aria-labelledby="exercises-heading">
      <h2 id="exercises-heading">Exercises</h2>
      <div class="exercise-toolbar">
        <div v-if="active" class="exercise-control">
          <label for="active-exercise">Select exercise</label>
          <select id="active-exercise" :value="active.row.id" :disabled="busy"
            @change="selected = ($event.target as HTMLSelectElement).value">
            <option v-for="item in exercises" :key="item.row.id" :value="item.row.id">
              {{ item.exercise.name }}{{ conflictExercises.has(item.row.id) ? ' · Conflict' : '' }}
            </option>
          </select>
        </div>
        <p v-else-if="!exerciseForm" class="muted">Add your first exercise to log sets.</p>
        <div class="exercise-actions">
          <button v-if="active && !active.row.conflict" type="button" class="quiet" :disabled="busy"
            @click="openExercise('rename')">Rename exercise</button>
          <button type="button" :disabled="busy" @click="openExercise('new')">New exercise</button>
        </div>
      </div>

      <p v-if="active?.row.pending && !active.row.conflict" class="exercise-pending entry-status pending">Exercise pending</p>
      <div v-if="active?.row.conflict" class="exercise-conflict">
        <p><strong>Exercise conflict</strong> · Server: {{ getExercise(active.row.remote)?.name ?? 'deleted' }}</p>
        <div class="exercise-actions">
          <button type="button" class="quiet" :disabled="busy" @click="openExercise('rename')">Edit name</button>
          <button type="button" class="quiet" :disabled="busy" @click="acceptServer(active.row)">Use server version</button>
        </div>
      </div>
      <form v-if="exerciseForm" class="exercise-form" @submit.prevent="saveExercise">
        <label for="exercise-name">Exercise name</label>
        <input id="exercise-name" v-model="exerciseName" :maxlength="maxExerciseName" :disabled="busy" required>
        <div class="exercise-actions">
          <button :disabled="busy">{{ exerciseForm === 'new' ? 'Save exercise' : 'Save name' }}</button>
          <button type="button" class="quiet" :disabled="busy" @click="resetExercise">Cancel</button>
        </div>
      </form>
    </section>

    <div v-if="active" class="dashboard training-dashboard">
      <section class="card editor" aria-labelledby="training-editor-heading">
        <h2 id="training-editor-heading">{{ editing?.conflict ? 'Resolve workout conflict' : editing ? 'Edit workout' : 'Log workout' }}</h2>
        <form @submit.prevent="saveEntry">
          <EntryDate v-model="trainingDate" id="training-date" label="Workout date and time" :busy="busy" :editing="!!editing" />
          <SetFields v-model="sets" :busy="busy" />
          <button :disabled="busy">{{ editing?.conflict ? 'Save as new workout version' : 'Save workout' }}</button>
          <button v-if="editing" type="button" class="quiet" :disabled="busy" @click="resetEntry">Cancel</button>
        </form>
      </section>

      <ProgressChart :key="active.row.id" :subject="active.exercise.name" :series="trainingSeries"
        empty-message="Log a workout to see your progress over time."
        singular="workout" plural="workouts" />

      <section class="card history training-history" aria-labelledby="training-history-heading">
        <HistoryList :key="active.row.id" :items="history" label="Workouts">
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
