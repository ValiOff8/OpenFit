<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import DayHistory from './DayHistory.vue';
import DayWorkout from './DayWorkout.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { catalogExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { displayLocale } from './format';
import { maxDayExercises, maxExerciseName, type Exercise, type TrainingDay, type TrainingRecord, type WorkoutChange } from './training';
import type { ViewRow } from './vault';

const props = defineProps<{
  days: ViewRow<TrainingDay>[];
  training: ViewRow<TrainingRecord>[];
  busy: boolean;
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
}).sort((a, b) => a.day.name.localeCompare(b.day.name, displayLocale)));
const selected = ref('');
watch(days, list => {
  if (!list.some(({ row }) => row.id === selected.value)) selected.value = list[0]?.row.id ?? '';
}, { immediate: true });
const active = computed(() => days.value.find(({ row }) => row.id === selected.value));
const members = computed(() => (active.value?.day.exerciseIds ?? []).flatMap(id => byId.value.get(id) ?? []));
const form = ref<{ id: string; stamp?: string; name: string; exerciseIds: string[] }>();
const creatingExercise = ref(false);
const browser = useTemplateRef<InstanceType<typeof ExerciseBrowser>>('browser');
const error = ref('');
const workout = useTemplateRef<InstanceType<typeof DayWorkout>>('workout');

function flushWorkout() { return workout.value?.flush() ?? Promise.resolve(true); }
defineExpose({ flushWorkout });

async function selectDay(id: string) {
  await flushWorkout();
  selected.value = id;
}

function openForm(edit = false) {
  creatingExercise.value = false;
  const item = edit ? active.value : undefined;
  form.value = {
    id: item?.row.id ?? crypto.randomUUID(), stamp: item?.row.stamp,
    name: item?.day.name ?? '', exerciseIds: item?.day.exerciseIds.filter(id => byId.value.has(id)) ?? [],
  };
  error.value = '';
}
function toggleExercise(id: string) {
  const draft = form.value;
  if (!draft) return;
  if (draft.exerciseIds.includes(id)) draft.exerciseIds = draft.exerciseIds.filter(selectedId => selectedId !== id);
  else if (draft.exerciseIds.length < maxDayExercises) draft.exerciseIds.push(id);
}
async function addCustomExercise(exercise: Exercise) {
  const draft = form.value;
  if (!draft || draft.exerciseIds.length >= maxDayExercises) return;
  const id = crypto.randomUUID();
  if (await props.saveExercise(id, exercise)) {
    draft.exerciseIds.push(id);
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
  if (await props.saveDay(draft.id, { name, exerciseIds: [...draft.exerciseIds] }, draft.stamp)) {
    selected.value = draft.id;
    form.value = undefined;
  }
}
function describe(day: TrainingDay | null) {
  return day ? day.name + ' · ' + day.exerciseIds.map(id => byId.value.get(id)?.name ?? 'Unavailable exercise').join(', ') : 'Deleted';
}
async function remove() {
  const draft = form.value;
  if (draft?.stamp && await props.saveDay(draft.id, null, draft.stamp)) form.value = undefined;
}
</script>

<template>
  <section class="training-days">
    <div class="card exercise-card">
      <div v-if="!form" class="exercise-toolbar">
        <div v-if="active" class="exercise-control">
          <label for="selected-day">Select training day</label>
          <select id="selected-day" :value="active.row.id" :disabled="busy" @change="selectDay(($event.target as HTMLSelectElement).value)">
            <option v-for="{ row, day } in days" :key="row.id" :value="row.id">{{ day.name }}{{ row.conflict ? ' · Conflict' : '' }}</option>
          </select>
        </div>
        <p v-else class="muted">Group your exercises into a reusable training day.</p>
        <div class="exercise-actions">
          <button v-if="active" type="button" class="quiet" :disabled="busy" @click="openForm(true)">Edit day</button>
          <button type="button" :disabled="busy" @click="openForm()">New training day</button>
          <button v-if="!active" type="button" class="quiet" :disabled="busy" @click="emit('exercises')">Manage exercises</button>
        </div>
      </div>
      <form v-else v-show="!creatingExercise" class="day-form" @submit.prevent="save">
        <h2>{{ form.stamp ? 'Edit training day' : 'New training day' }}</h2>
        <label for="day-name">Training day name</label>
        <input id="day-name" v-model="form.name" placeholder="e.g. Legday" :maxlength="maxExerciseName" :disabled="busy" required>
        <div class="exercise-heading day-exercise-heading">
          <h3>Exercises</h3>
          <button class="quiet" type="button" :disabled="busy || form.exerciseIds.length >= maxDayExercises"
            @click="creatingExercise = true">New exercise</button>
        </div>
        <ExerciseBrowser ref="browser" multiple :exercises="exercises" :selected-ids="form.exerciseIds" :busy="busy" @choose="toggleExercise" />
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
      <div v-if="active?.row.conflict && !form" class="exercise-conflict">
        <strong>Training day conflict</strong>
        <p>Local: {{ describe(active.row.local) }}</p>
        <p>Server: {{ describe(active.row.remote) }}</p>
        <button type="button" class="quiet" :disabled="busy" @click="useServer(active.row)">Use server version</button>
        <button type="button" class="quiet" :disabled="busy" @click="saveDay(active.row.id, active.row.local, active.row.stamp)">Keep local version</button>
      </div>
      <p v-else-if="active?.row.pending && !form" class="exercise-pending entry-status pending">Training day pending</p>
    </div>
    <KeepAlive>
      <DayWorkout v-if="active?.row.local" v-show="!form" :key="active.row.id" ref="workout"
        :exercises="members" :busy="busy" :save="saveWorkout" />
    </KeepAlive>
    <DayHistory v-if="active?.row.local" v-show="!form" :key="active.row.id" :exercises="members" :rows="training" />
  </section>
</template>
