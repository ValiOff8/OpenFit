<script setup lang="ts">
import { computed, nextTick, onActivated, ref, toRefs, useTemplateRef, watch } from 'vue';
import EntryDate from '../../shared/components/EntryDate.vue';
import { catalogById, exerciseOptionLabel, type ExerciseChoice } from '../training/exerciseCatalog';
import { dateTime, entryTime, toDateInput } from '../../shared/utilities/format';
import WorkoutSets from './WorkoutSets.vue';
import WorkoutExercisePicker from './WorkoutExercisePicker.vue';
import { maxDayExercises, parseSets, type TrainingEntry, type TrainingRecord, type WorkoutChange } from '../training/training';
import { blockTitle, dayExercise } from '../plans/trainingPlans';
import { beginTrainingDay, type TrainingDayChoice } from '../plans/trainingDayChoices';
import type { SavedRecord } from '../../shared/records';
import { startingWeights, type SaveWeightProfile, type WeightProfile } from './weightSuggestion';
import {
  exerciseResult, hasInput, reached, workoutEntry, WorkoutChangedError,
  type ExerciseDraft, type WorkoutAddition, type WorkoutDraft,
} from './workout';

const props = defineProps<{
  workout: WorkoutDraft;
  days: TrainingDayChoice[];
  history: SavedRecord<TrainingRecord>[];
  profiles?: Record<string, WeightProfile>;
  saveProfile: SaveWeightProfile;
  busy: boolean;
  finish: (summary?: WorkoutDraft, nextWorkout?: WorkoutDraft) => Promise<boolean>;
  save: (changes: WorkoutChange[], draft: WorkoutDraft, addition?: WorkoutAddition) => Promise<Record<string, string | null>>;
}>();
const emit = defineEmits<{ navigate: [restore: () => void] }>();
const { date, entries, selected, overview } = toRefs(props.workout);
const startedAt = props.workout.startedAt;
const workoutTime = computed(() => entryTime(date.value, startedAt));
const adding = ref(false);
const editor = useTemplateRef<HTMLElement>('editor');
const finishDialog = useTemplateRef<HTMLDialogElement>('finishDialog');
const prompt = ref<'finish' | 'change' | 'discard'>('finish');
const active = computed(() => entries.value.find(entry => entry.id === selected.value) ?? entries.value[0]);
const finished = computed(() => entries.value.filter(item => item.done && item.sets.length).length);
const skipped = computed(() => entries.value.filter(item => item.done && !item.sets.length).length);
const ready = computed(() => entries.value.every(item => item.done));
const hasSets = computed(() => entries.value.some(item => item.sets.length));
const hasDrafts = computed(() => entries.value.some(hasInput));
const empty = computed(() => !hasSets.value && !hasDrafts.value);
const otherDays = computed(() => {
  const source = props.workout.source;
  return props.days.filter(({ value, disabled, personal, day }) => {
    if (disabled || !source) return !disabled;
    if ('dayId' in source) return value !== source.dayId && personal?.row.id !== source.dayId;
    return day.template?.planId !== source.planId || day.template.sessionId !== source.sessionId;
  });
});
const unstarted = computed(() => entries.value.filter(item => !item.done && !item.sets.length && !hasInput(item)));
const atLimit = computed(() => entries.value.length >= maxDayExercises);
const activeTargets = computed(() => active.value?.targets.map(({ block, text }) =>
  [block && block.format !== 'sets' && blockTitle(block), text].filter(Boolean).join(' · ')
) ?? []);
const weights = computed(() => active.value && startingWeights(active.value, catalogById.get(active.value.id),
  props.history, props.profiles?.[active.value.id], workoutTime.value));
function status(entry: ExerciseDraft) {
  const label = entry.done ? (entry.sets.length ? 'Finished' : 'Skipped')
    : hasInput(entry) ? 'Draft' : reached(entry) ? 'Target reached' : entry.sets.length ? 'In progress' : '';
  const detail = entry.sets.length ? exerciseResult(entry.sets, entry.plannedSets)
    : !label ? entry.targets[0]?.text : '';
  return [label, detail, entry.added ? 'Added for this workout' : ''].filter(Boolean).join(' · ');
}

const error = ref('');
const workoutChanged = ref(false);

const saving = ref(false);
const finishing = ref(false);
const busy = computed(() => props.busy || finishing.value);
let lastSaved = props.workout.saved;
const optionsOpen = ref(false);
let dirty = false;
let writing: Promise<boolean> | undefined;

function checkpoint(saved = lastSaved): WorkoutDraft {
  return { ...props.workout, saved };
}

function selectExercise(id: string, showOverview = false) {
  const previous = selected.value;
  const wasOverview = overview.value;
  emit('navigate', () => {
    const exists = entries.value.some(item => item.id === previous);
    selected.value = exists ? previous : entries.value[0]?.id ?? '';
    overview.value = !exists || wasOverview;
  });
  selected.value = id;
  overview.value = showOverview;
  optionsOpen.value = false;
  window.scrollTo(0, 0);
}

function finishExercise() {
  const entry = active.value;
  entry.done = true;
  entry.inputs = [];
  entry.extraOpen = false;
  if (entry.added && !entry.sets.length && entries.value.length > 1) {
    entries.value.splice(entries.value.indexOf(entry), 1);
  }
  selectExercise(active.value.id, true);
}

async function addExercise(exercise: ExerciseChoice, addition: WorkoutAddition) {
  if (atLimit.value || entries.value.some(entry => entry.id === exercise.id)) throw new Error('Cannot add this exercise.');
  if (!await flush()) throw new Error(error.value);
  const entry = workoutEntry(dayExercise({ id: exercise.id, name: exerciseOptionLabel(exercise) }));
  entry.added = true;
  await props.save([], { ...checkpoint(), entries: [...entries.value, entry], selected: exercise.id, overview: false }, addition);
  entries.value.push(entry);
  selectExercise(exercise.id);
}

async function persist() {
  error.value = '';
  workoutChanged.value = false;
  const measured = workoutTime.value;
  if (!Number.isFinite(measured.valueOf())) {
    await props.save([], checkpoint(lastSaved));
    error.value = 'Enter a valid workout date and time.';
    optionsOpen.value = true;
    return false;
  }
  const changes: WorkoutChange[] = [];
  const snapshot: WorkoutDraft['saved'] = {};
  const measuredAt = measured.toISOString();
  for (const { id, workoutId, sets } of entries.value) {
    const previous = lastSaved[workoutId];
    if (!sets.length && !previous) continue;
    const parsed = parseSets(sets);
    if (sets.length && !parsed) throw new Error('Could not read a logged set. Check this exercise before finishing.');
    const entry: TrainingEntry | null = parsed ? { kind: 'session', exerciseId: id, measuredAt,
      sets: parsed, workout: previous?.entry?.workout } : null;
    const stamp = previous?.stamp ?? null;
    snapshot[workoutId] = { entry, stamp, setIds: sets.map(set => set.id) };
    if (JSON.stringify(entry) !== JSON.stringify(previous?.entry ?? null)) changes.push({ id: workoutId, entry, stamp });
  }
  // Removing an added exercise after deleting its last set must delete its history row too.
  for (const [id, saved] of Object.entries(lastSaved)) {
    if (!snapshot[id] && saved.entry) {
      snapshot[id] = { entry: null, stamp: saved.stamp, setIds: [] };
      changes.push({ id, entry: null, stamp: saved.stamp });
    }
  }
  try {
    const stamps = await props.save(changes, checkpoint(snapshot));
    for (const { id } of changes) snapshot[id].stamp = stamps[id];
    lastSaved = snapshot;
    return true;
  } catch (reason) {
    if (!(reason instanceof WorkoutChangedError)) throw reason;
    // Keep the draft without overwriting a newer edit from Progress.
    await props.save([], checkpoint(lastSaved));
    workoutChanged.value = true;
    error.value = reason.message;
    return false;
  }
}

async function drain() {
  saving.value = true;
  let ok = true;
  try {
    while (dirty) {
      dirty = false;
      ok = await persist();
    }
    return ok;
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not save this workout on this device.';
    return false;
  } finally {
    writing = undefined;
    saving.value = false;
  }
}

function flush() {
  if (writing) return writing;
  if (error.value) dirty = true;
  if (!dirty) return Promise.resolve(true);
  return writing = drain();
}

// Start writing on the input tick. A second input during a write joins the next snapshot.
watch(() => props.workout, () => { dirty = true; void flush(); }, { deep: true, immediate: true });

async function showPrompt(action: typeof prompt.value) {
  prompt.value = action;
  await nextTick();
  finishDialog.value?.showModal();
}

async function finish(nextDay?: TrainingDayChoice) {
  if (busy.value) return;
  finishing.value = true;
  const discard = prompt.value === 'discard' && workoutChanged.value;
  try {
    await nextTick();
    if (await flush() || discard && workoutChanged.value) {
      if (nextDay) {
        const day = toDateInput(workoutTime.value.toISOString()).slice(0, 10);
        await props.finish(undefined, beginTrainingDay(nextDay, day));
      } else {
        await props.finish(!discard && hasSets.value ? checkpoint() : undefined);
      }
    }
  } finally {
    finishing.value = false;
    finishDialog.value?.close();
  }
}
function revealSet() {
  editor.value?.querySelector('.current-inputs')?.scrollIntoView({ block: 'nearest' });
}
onActivated(revealSet);
defineExpose({ flush, workoutChanged, revealSet, deferPlanUpdates: computed(() => adding.value || finishing.value) });
</script>

<template>
  <section ref="editor" class="day-workout" :aria-label="workout.name" :aria-busy="saving || busy">
    <template v-if="overview">
      <div class="home-heading">
        <h1>{{ workout.name }}</h1>
        <button v-if="otherDays.length && !workoutChanged" type="button" class="quiet" :disabled="busy"
          aria-haspopup="dialog" @click="showPrompt('change')">Change day</button>
        <button v-else-if="empty && !workoutChanged" type="button" class="quiet" :disabled="busy" @click="finish()">Back to training</button>
      </div>
      <p class="muted">{{ finished }} of {{ entries.length }} exercises finished<template v-if="skipped"> · {{ skipped }} skipped</template></p>
      <div class="exercise-meter" aria-hidden="true">
        <span v-for="item in entries" :key="item.id" :class="item.done ? (item.sets.length ? 'recorded' : 'skipped') : item.sets.length || hasInput(item) ? 'here' : ''"></span>
      </div>
      <button v-if="!workoutChanged" type="button" :disabled="busy"
        @click="ready && hasSets && !hasDrafts ? finish() : showPrompt('finish')">Finish workout</button>
      <h2 v-if="!entries.length">No exercises planned</h2>
      <h2 v-else>{{ ready ? (finished ? 'Ready to finish' : 'No sets logged') : empty ? 'Choose an exercise' : 'Choose your next exercise' }}</h2>
      <ul class="card training-choices" aria-label="Workout exercises">
        <li v-for="(item, index) in entries" :key="item.id">
          <button type="button" class="quiet" :disabled="busy" @click="selectExercise(item.id)">
            <span class="choice-index" :class="{ recorded: item.done && item.sets.length }" aria-hidden="true">
              {{ item.done ? (item.sets.length ? '✓' : '–') : index + 1 }}
            </span>
            <span><strong>{{ item.name }}</strong><small v-if="status(item)">{{ status(item) }}</small></span>
            <span aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <button v-if="!atLimit" type="button" class="secondary" aria-haspopup="dialog" :disabled="busy" @click="adding = true">
        <span aria-hidden="true">＋ </span>Add exercise
      </button>
      <p v-else class="muted">This workout has reached the limit of {{ maxDayExercises }} exercises.</p>
    </template>
    <template v-else>
      <div class="workout-title">
        <button type="button" class="quiet" :disabled="busy" @click="selectExercise(selected, true)">
          <span aria-hidden="true">‹ </span>Switch exercise
        </button>
        <h1>{{ workout.name }}</h1>
      </div>
      <section class="day-exercise" :aria-label="active.name">
        <h2>{{ active.name }}</h2>
        <p v-if="active.added" class="muted">Added for this workout · No set target</p>
        <p v-for="(target, index) in activeTargets" :key="index" class="workout-target">{{ target }}</p>
        <WorkoutSets :key="active.workoutId" :entry="active" :busy="busy" :weights="weights"
          :save-profile="saveProfile" @finish="finishExercise" />
      </section>
    </template>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <button v-if="workoutChanged" type="button" class="quiet" :disabled="busy" @click="showPrompt('discard')">Close changed workout</button>
    <button v-else-if="error" type="button" class="quiet" :disabled="busy || saving" @click="flush">Retry save</button>
    <div class="workout-options">
      <button class="quiet disclosure" type="button" :aria-expanded="optionsOpen" aria-controls="workout-options" @click="optionsOpen = !optionsOpen">Workout options</button>
      <div v-show="optionsOpen" id="workout-options" class="workout-option-fields">
        <p class="workout-name muted">
          <time v-if="Number.isFinite(workoutTime.valueOf())" :datetime="workoutTime.toISOString()">{{ dateTime.format(workoutTime) }}</time>
        </p>
        <EntryDate v-model="date" id="day-workout-date" label="Workout date and time" :busy="busy" :current-time="startedAt" />
        <button v-if="overview && !empty && unstarted.length" type="button" class="quiet" :disabled="busy"
          @click="unstarted.forEach(item => item.done = true); optionsOpen = false">Skip unstarted exercises</button>
      </div>
    </div>
  </section>
  <WorkoutExercisePicker v-if="adding" :history="history" :selected-ids="entries.map(entry => entry.id)"
    :busy="busy" :add="addExercise" @close="adding = false" />
  <dialog ref="finishDialog" class="sheet" aria-labelledby="finish-title">
    <h2 id="finish-title">{{ prompt === 'change' ? 'Change training day' : prompt === 'finish' ? 'Finish workout?' : 'Close changed workout?' }}</h2>
    <template v-if="prompt === 'discard'">
      <p>This workout changed elsewhere. Closing discards unsaved changes and keeps the latest saved sets in Progress.</p>
      <button type="button" :disabled="busy" @click="finish()">Close workout</button>
    </template>
    <template v-else>
      <p v-if="prompt === 'change' && hasSets">Choosing another day finishes {{ workout.name }} and keeps its logged sets in history.</p>
      <p v-if="prompt === 'finish'">{{ hasSets ? 'Your logged sets will be saved. Exercises without logged sets will be marked as skipped.' : 'No sets have been logged. This workout will close without a history entry.' }}</p>
      <p v-if="hasDrafts" class="notice">Unlogged sets and edits will be discarded.</p>
      <ul v-if="prompt === 'change'" class="card training-choices" aria-label="Training days">
        <li v-for="(choice, index) in otherDays" :key="choice.value">
          <button type="button" class="quiet" :disabled="busy" @click="finish(choice)">
            <span class="choice-index" aria-hidden="true">{{ index + 1 }}</span>
            <span>{{ choice.day.name }}</span><span aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <button v-else type="button" :disabled="busy" @click="finish()">Finish workout</button>
    </template>
    <button type="button" class="quiet" autofocus :disabled="busy" @click="finishDialog?.close()">Keep training</button>
  </dialog>
</template>
