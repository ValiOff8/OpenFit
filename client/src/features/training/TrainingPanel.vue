<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from '../../shared/components/ConfirmDelete.vue';
import EntryDate from '../../shared/components/EntryDate.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { catalogExercises, compareExercises, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import HistoryList from '../../shared/components/HistoryList.vue';
import ProgressChart from '../progress/ProgressChart.vue';
import SelectMenu from '../../shared/components/SelectMenu.vue';
import SetHistory from './SetHistory.vue';
import SetFields from './SetFields.vue';
import { dateTime, entryTime, toDateInput } from '../../shared/utilities/format';
import { trainingSeries } from '../progress/progress';
import { blankSet, editSet, maxSetGrams, parseSets, type Exercise, type SetDraft, type TrainingEntry, type TrainingRecord } from './training';
import { weightInput, weightUnit } from '../settings/units';
import type { SavedRecord } from '../../shared/records';

type TrainingRow = SavedRecord<TrainingRecord>;
const props = defineProps<{
  progress: boolean;
  running: boolean;
  rows: TrainingRow[];
  busy: boolean;
  saveRecord: (id: string, value: TrainingRecord | null, stamp?: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ start: [ExerciseChoice]; history: []; browse: []; navigate: [restore: () => void] }>();
const logging = ref(false);
const selected = defineModel<string>('exercise', { required: true });
const browsing = ref(false);
const browser = useTemplateRef<InstanceType<typeof ExerciseBrowser>>('browser');
const activeSelect = useTemplateRef<{ focus: () => void }>('activeSelect');
const exerciseForm = ref<'new' | 'rename'>();
const exerciseRevision = ref<{ id: string; stamp: string; initial: Exercise }>();
const editing = ref<{ row: TrainingRow; session: TrainingEntry }>();
const trainingDate = ref<string | null>(null);
const sets = ref<SetDraft[]>([]);
const error = ref(false);

const personal = computed(() => props.rows.flatMap(row =>
  row.data.kind === 'exercise' ? [{ row, exercise: row.data }] : []));
const personalChoices = computed<ExerciseChoice[]>(() => personal.value.map(({ row, exercise }) => ({
  id: row.id, name: exercise.name, muscleGroup: exercise.muscleGroup,
})));
const exercises = computed(() => [...personalChoices.value, ...catalogExercises]);
const quickChoices = computed(() => {
  const used = new Set(props.rows.flatMap(({ data }) => data.kind === 'session' ? [data.exerciseId] : []));
  const catalog = catalogExercises.filter(item => used.has(item.id) || item.id === selected.value);
  return [...personalChoices.value, ...catalog].sort(compareExercises);
});
const active = computed(() => quickChoices.value.find(item => item.id === selected.value) ?? quickChoices.value[0]);
const activePersonal = computed(() => personal.value.find(item => item.row.id === active.value?.id));
const exerciseOptions = computed(() => quickChoices.value.map(item => ({
  value: item.id, label: exerciseOptionLabel(item),
})));
const history = computed(() => props.rows.flatMap(row => {
  const session = row.data;
  return session.kind === 'session' && session.exerciseId === active.value?.id ? [{ row, session }] : [];
}).sort((a, b) => Date.parse(b.session.measuredAt) - Date.parse(a.session.measuredAt)));
const exerciseSeries = computed(() => trainingSeries(history.value.map(({ row }) => row), 'session'));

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

async function editEntry(row: TrainingRow, session: TrainingEntry) {
  error.value = false;
  editing.value = { row, session };
  trainingDate.value = toDateInput(session.measuredAt);
  sets.value = session.sets.map(editSet);
  await nextTick();
  document.getElementById('training-date')?.focus();
}

async function saveEntry() {
  error.value = false;
  const exerciseId = active.value?.id;
  const original = editing.value?.session;
  const measured = entryTime(trainingDate.value, original?.measuredAt);
  const last = sets.value.at(-1);
  const items = parseSets(last && !last.weight && !last.reps ? sets.value.slice(0, -1) : sets.value);
  if (!exerciseId || !Number.isFinite(measured.valueOf()) || !items) {
    error.value = true;
    return;
  }
  const id = editing.value?.row.id ?? crypto.randomUUID();
  const measuredAt = measured.toISOString();
  const workout = original?.measuredAt === measuredAt ? original.workout
    : { ...original?.workout, id: crypto.randomUUID(), name: original?.workout?.name ?? 'Recorded workout', position: 0 };
  const session: TrainingEntry = { kind: 'session', exerciseId, measuredAt, sets: items, workout };
  if (await props.saveRecord(id, session, editing.value?.row.stamp)) resetEntry();
}

async function remove(row: TrainingRow) {
  if (await props.saveRecord(row.id, null, row.stamp) && editing.value?.row.id === row.id) resetEntry();
}
</script>

<template>
  <section class="training">
    <p v-if="error" class="notice error training-error" role="alert">
      Enter a valid date and time, 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps per set.
    </p>

    <template v-if="progress">
      <div v-if="active" class="progress-picker">
        <SelectMenu label="Select exercise" :model-value="active.id" :options="exerciseOptions" @update:model-value="chooseExercise" />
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
          <SelectMenu id="active-exercise" ref="activeSelect" label="Select exercise" :model-value="active.id"
            :options="exerciseOptions" :disabled="busy" @update:model-value="chooseExercise" />
        </div>
        <div class="exercise-actions">
          <button type="button" :disabled="busy" @click="toggleBrowser">Browse exercises</button>
          <button v-if="activePersonal" type="button" class="quiet" :disabled="busy"
            @click="openExercise('rename')">Rename exercise</button>
        </div>
      </div>

      <ExerciseBrowser v-if="!exerciseForm && (browsing || !active)" ref="browser" :exercises="exercises"
        :selected-ids="active ? [active.id] : []" :busy="busy" @choose="chooseExercise" />
      <ExerciseForm v-if="exerciseForm" :key="exerciseForm" :initial="exerciseRevision?.initial" :busy="busy"
        @save="saveExercise" @cancel="resetExercise" />
      <div v-if="active && !browsing && !exerciseForm" class="exercise-actions library-actions">
        <button type="button" :disabled="busy" @click="emit('start', active)">{{ running ? 'Return to workout' : 'Start workout' }}</button>
        <button type="button" class="quiet" @click="emit('history')">View set history ›</button>
      </div>
    </section>

    <div v-if="progress && active" class="dashboard training-dashboard">
      <section v-if="logging || editing" class="card editor" aria-labelledby="training-editor-heading">
        <h2 id="training-editor-heading">{{ editing ? 'Edit workout' : 'Log workout' }}</h2>
        <form @submit.prevent="saveEntry">
          <EntryDate v-model="trainingDate" id="training-date" label="Workout date and time" :busy="busy" :editing="!!editing" />
          <small v-if="editing && trainingDate !== toDateInput(editing.session.measuredAt)" class="muted">
            Only this exercise moves. To change the whole workout, open it under Overall.
          </small>
          <SetFields v-model="sets" :busy="busy" />
          <button :disabled="busy">Save workout</button>
          <button v-if="editing" type="button" class="quiet" :disabled="busy" @click="resetEntry">Cancel</button>
        </form>
      </section>

      <ProgressChart :key="active.id" :subject="active.name" :series="exerciseSeries"
        empty-message="Log a workout to see your progress over time."
        singular="workout" plural="workouts" />

      <section class="card history training-history" aria-labelledby="training-history-heading">
        <HistoryList :key="active.id" :items="history" label="Workouts">
          <template #heading><h2 id="training-history-heading">Set history</h2></template>
          <template #empty><p class="muted">There are no sets for this exercise yet.</p></template>
          <template #default="{ items }">
            <article v-for="{ row, session } in items" :key="row.id" class="training-history-entry">
              <div class="training-entry-header">
                <h3><time :datetime="session.measuredAt">{{ dateTime.format(new Date(session.measuredAt)) }}</time></h3>
                <div class="row-actions">
                  <button type="button" class="quiet" :disabled="busy" @click="editEntry(row, session)">Edit workout</button>
                  <ConfirmDelete label="Delete workout"
                    question="Delete this workout?" :disabled="busy" @confirm="remove(row)" />
                </div>
              </div>
              <SetHistory :sets="session.sets" :planned="session.workout?.plannedSets" label="Saved sets" />
            </article>
          </template>
        </HistoryList>
      </section>
    </div>
  </section>
</template>
