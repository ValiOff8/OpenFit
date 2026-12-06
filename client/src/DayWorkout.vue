<script setup lang="ts">
import { computed, onActivated, ref, shallowReactive, useTemplateRef, watch } from 'vue';
import EntryDate from './EntryDate.vue';
import { catalogById, exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { dateTime, entryTime } from './format';
import SelectMenu from './SelectMenu.vue';
import SetFields from './SetFields.vue';
import SetSuggestion from './SetSuggestion.vue';
import WorkoutExercisePicker from './WorkoutExercisePicker.vue';
import WorkoutList from './WorkoutList.vue';
import { countSets, maxDayExercises, maxSetGrams, parseSets, type TrainingDay, type TrainingEntry, type TrainingRecord, type TrainingSet, type WorkoutChange } from './training';
import { blockTitle, dayExercise, planCatalog } from './trainingPlans';
import { parseWeightGrams, weightInput, weightUnit } from './units';
import { type ViewRow, WorkoutChangedError } from './vault';
import { startingWeights, type SaveWeightProfile, type WeightProfile } from './weightSuggestion';
import { workoutDay, workoutEntry, type WorkoutAddition, type WorkoutDraft } from './workout';

type SavedWorkout = { entry: TrainingEntry | null; stamp: string | null; sets: Map<string, TrainingSet> };

const props = defineProps<{
  initial: WorkoutDraft;
  history: ViewRow<TrainingRecord>[];
  days: ViewRow<TrainingDay>[];
  profiles?: Record<string, WeightProfile>;
  saveProfile: SaveWeightProfile;
  busy: boolean;
  finish: () => Promise<boolean>;
  save: (changes: WorkoutChange[], draft: WorkoutDraft, addition?: WorkoutAddition) => Promise<Record<string, string | null>>;
}>();
const emit = defineEmits<{ navigate: [restore: () => void] }>();
const date = ref(props.initial.date);
const startedAt = props.initial.startedAt;
const workoutTime = computed(() => entryTime(date.value, startedAt));
const overview = ref(false);
const adding = ref(false);
const addedMessage = ref('');
const sourceDay = computed(() => workoutDay(props.initial.source, props.days)?.day);
const entries = ref(props.initial.entries);
const atLimit = computed(() => entries.value.length >= maxDayExercises);
const selected = ref(props.initial.selected);
const finishDialog = useTemplateRef<HTMLDialogElement>('finishDialog');
const editor = useTemplateRef<HTMLFormElement>('editor');
const activeIndex = computed(() => Math.max(0, entries.value.findIndex(entry => entry.id === selected.value)));
const active = computed(() => entries.value[activeIndex.value]);
const exerciseOptions = computed(() => entries.value.map(entry => ({
  value: entry.id, label: entry.name, detail: entry.targets[0]?.text
    ?? (sourceDay.value && !sourceDay.value.exerciseIds.includes(entry.id) ? 'This workout only' : undefined),
})));
const activeTargets = computed(() => active.value?.targets.map(({ block, text }) =>
  [block && block.format !== 'sets' && blockTitle(block), text].filter(Boolean).join(' · ')
) ?? []);
const weights = computed(() => active.value && startingWeights(active.value, catalogById.get(active.value.id),
  props.history, props.profiles?.[active.value.id], workoutTime.value));
const planned = computed(() => {
  const item = active.value;
  const block = item?.targets[0]?.block;
  if (item?.targets.length > 1 || block && block.format !== 'sets') return;
  return item?.override?.sets ?? block?.items.find(row => row.exerciseId === item.id)?.sets;
});
const error = ref('');
const workoutChanged = ref(false);

const saving = ref(false);
const finishing = ref(false);
const busy = computed(() => props.busy || finishing.value);
const lastSaved = shallowReactive(new Map<string, SavedWorkout>());
const counts = computed(() => entries.value.map(item => countSets(lastSaved.get(item.workoutId)?.entry?.sets ?? [])));
const drafts = computed(() => entries.value.map(({ id, workoutId, name, sets }) => ({
  id, workoutId, name,
  sets: sets.filter(set => set.weight || set.reps || lastSaved.get(workoutId)?.sets.has(set.id))
    .map(set => ({ id: set.id, value: parseSets([set])?.[0] })),
})));
const incomplete = computed(() => drafts.value.find(entry => entry.sets.some(set => {
  if (set.value) return false;
  // A valid first field is normal between sets, including a trailing decimal separator.
  const draft = entry.id === active.value?.id && active.value.sets.find(item => item.id === set.id);
  if (!draft || lastSaved.get(entry.workoutId)?.sets.has(set.id)) return true;
  if (draft.reps) return !!draft.weight || !/^\d+$/.test(draft.reps) || +draft.reps < 1 || +draft.reps > 1000;
  const grams = parseWeightGrams(draft.weight.replace(/[.,]$/, ''), draft.weightSystem);
  return !(grams >= 0 && grams <= maxSetGrams);
})));
const noSavedSets: ReadonlyMap<string, TrainingSet> = new Map();
const optionsOpen = ref(false);
let dirty = false;
let writing: Promise<boolean> | undefined;
for (const [id, { entry, stamp, setIds }] of Object.entries(props.initial.saved)) {
  lastSaved.set(id, { entry, stamp, sets: new Map(entry?.sets.map((set, index) => [setIds[index], set])) });
}

function checkpoint(saved: Map<string, SavedWorkout>): WorkoutDraft {
  return { ...props.initial, date: date.value, selected: selected.value, entries: entries.value,
    saved: Object.fromEntries([...saved].map(([id, { entry, stamp, sets }]) =>
      [id, { entry, stamp, setIds: [...sets.keys()] }])) };
}

function moveExercise(offset: number) {
  const entry = entries.value[activeIndex.value + offset];
  if (entry) selectExercise(entry.id);
}

function selectExercise(id: string, showOverview = false) {
  const previous = selected.value;
  const wasOverview = overview.value;
  if (id === previous && showOverview === wasOverview) return;
  addedMessage.value = '';
  emit('navigate', () => {
    addedMessage.value = '';
    selected.value = previous;
    overview.value = wasOverview;
  });
  selected.value = id;
  overview.value = showOverview;
  window.scrollTo(0, 0);
}

async function addExercise(exercise: ExerciseChoice, addition: WorkoutAddition) {
  if (atLimit.value || entries.value.some(entry => entry.id === exercise.id)) throw new Error('Cannot add this exercise.');
  if (!await flush()) throw new Error(error.value);
  const day = addition.permanent ? sourceDay.value : undefined;
  const entry = workoutEntry(dayExercise({ id: exercise.id, name: exerciseOptionLabel(exercise) },
    day?.template && planCatalog.sessions[day.template.sessionId], day?.targets?.[day.exerciseIds.indexOf(exercise.id)]));
  await props.save([], { ...checkpoint(lastSaved), entries: [...entries.value, entry], selected: exercise.id }, addition);
  entries.value.push(entry);
  selectExercise(exercise.id);
  addedMessage.value = addition.permanent ? 'Added to plan · ' + (day?.name ?? props.initial.name) : 'Added for this workout only';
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
  const snapshot = new Map<string, SavedWorkout>();
  const measuredAt = measured.toISOString();
  for (const { id, workoutId, sets } of drafts.value) {
    const previous = lastSaved.get(workoutId);
    const valid = new Map<string, TrainingSet>();
    for (const set of sets) {
      const value = set.value ?? previous?.sets.get(set.id);
      if (value) valid.set(set.id, value);
    }
    const entry: TrainingEntry | null = valid.size ? { kind: 'session', exerciseId: id, measuredAt,
      sets: [...valid.values()], workout: previous?.entry?.workout } : null;
    if (!entry && !previous) continue;
    const stamp = previous?.stamp ?? null;
    snapshot.set(workoutId, { entry, stamp, sets: valid });
    if (JSON.stringify(entry) !== JSON.stringify(previous?.entry ?? null)) changes.push({ id: workoutId, entry, stamp });
  }
  try {
    const stamps = await props.save(changes, checkpoint(snapshot));
    for (const { id } of changes) snapshot.get(id)!.stamp = stamps[id];
    for (const [id, workout] of snapshot) lastSaved.set(id, workout);
    return true;
  } catch (reason) {
    if (!(reason instanceof WorkoutChangedError)) throw reason;
    // Keep unsent input without overwriting a newer edit from Progress or sync.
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
watch([date, entries, selected], () => { dirty = true; void flush(); }, { deep: true, immediate: true });

async function finish() {
  finishing.value = true;
  const discard = workoutChanged.value;
  try {
    if (await flush() || discard && workoutChanged.value) await props.finish();
  } finally {
    finishing.value = false;
    finishDialog.value?.close();
  }
}
const unfinished = computed(() => drafts.value.some(entry => entry.sets.some(set => !set.value)));
function revealSet() {
  editor.value?.querySelector('.current-inputs')?.scrollIntoView({ block: 'nearest' });
}
onActivated(revealSet);
defineExpose({ flush, workoutChanged, revealSet });
</script>

<template>
  <div class="workout-title">
    <h1 v-if="overview">{{ initial.name }}</h1>
    <button v-else class="quiet" type="button" @click="selectExercise(selected, true)">‹ Overview</button>
    <button type="button" class="quiet" :disabled="busy" @click="finishDialog?.showModal()">Finish</button>
  </div>
  <div class="exercise-meter" aria-hidden="true">
    <span v-for="(item, index) in entries" :key="item.id" :class="{ here: item.id === active.id, recorded: counts[index].working }"></span>
  </div>
  <form ref="editor" class="day-workout" @submit.prevent="flush">
    <p v-if="atLimit" class="muted">This workout has reached the limit of {{ maxDayExercises }} exercises.</p>
    <div v-if="active" class="workout-context">
      <div class="muted workout-name">
        <h1 v-if="!overview">{{ initial.name }}</h1>
        <span>Exercise {{ activeIndex + 1 }} of {{ entries.length }}</span>
        <time v-if="Number.isFinite(workoutTime.valueOf())" :datetime="workoutTime.toISOString()">{{ dateTime.format(workoutTime) }}</time>
      </div>
      <SelectMenu id="day-workout-exercise" label="Select exercise" :caption="atLimit ? 'Change' : 'Change or add'"
        numbered :options="exerciseOptions" :model-value="active.id" :disabled="busy"
        @update:model-value="selectExercise" @reselect="selectExercise(active.id)">
        <template v-if="!atLimit" #footer="{ close }">
          <button type="button" class="workout-add" aria-haspopup="dialog" :disabled="busy" @click="close(); adding = true">
            <span aria-hidden="true">＋</span> Add exercise
          </button>
        </template>
      </SelectMenu>
    </div>
    <template v-if="overview">
      <WorkoutList class="card" :exercises="entries" :history="history" :time="workoutTime" :profiles="profiles"
        :counts="counts"
        :save-profile="saveProfile" :busy="busy" @select="selectExercise" />
      <button type="button" @click="selectExercise(selected)">Continue workout</button>
    </template>
    <section v-else-if="active" class="day-exercise" :aria-label="active.name">
      <h2>{{ active.name }}</h2>
      <p v-if="addedMessage" class="workout-target" role="status">{{ addedMessage }}</p>
      <p v-for="(target, index) in activeTargets" :key="index" class="workout-target">{{ target }}</p>
      <SetFields v-model:cursor="active.cursor" :key="active.workoutId" v-model="active.sets" :busy="busy" :saved="lastSaved.get(active.workoutId)?.sets ?? noSavedSets"
        :planned="planned" :saving="saving" :failed="!!error">
        <template #suggestion="{ draft, number, previous, focusReps }">
          <SetSuggestion v-if="weights" :key="draft.id" :set="draft" :first="!draft.warmup && number === 1" :previous="previous"
            :weights="weights" :save-profile="saveProfile" @applied="focusReps" />
        </template>
      </SetFields>
      <div v-if="entries.length > 1" class="exercise-steps">
        <button type="button" class="quiet" aria-label="Previous exercise" :disabled="busy || activeIndex === 0" @click="moveExercise(-1)">‹ Previous</button>
        <button type="button" :class="{ quiet: !planned || counts[activeIndex].working < planned }"
          aria-label="Next exercise" :disabled="busy || activeIndex === entries.length - 1" @click="moveExercise(1)">Next exercise ›</button>
      </div>
    </section>
    <p v-else class="muted">No exercises are available for this training day.</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="incomplete && !saving" class="muted workout-save-status">
      {{ incomplete.name }} needs 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps in each set.
    </p>
    <div v-if="active" class="workout-options">
      <button class="quiet disclosure" type="button" :aria-expanded="optionsOpen" aria-controls="workout-options" @click="optionsOpen = !optionsOpen">Workout options</button>
      <div v-show="optionsOpen" id="workout-options" class="workout-option-fields">
        <EntryDate v-model="date" id="day-workout-date" label="Workout date and time" :busy="busy" :current-time="startedAt" />
      </div>
    </div>
  </form>
  <WorkoutExercisePicker v-if="adding" :history="history" :selected-ids="entries.map(entry => entry.id)"
    :busy="busy" :linked="!!initial.source" :day="sourceDay" :add="addExercise" @close="adding = false" />
  <dialog ref="finishDialog" class="sheet" aria-labelledby="finish-title">
    <h2 id="finish-title">Finish workout?</h2>
    <p v-if="Number.isFinite(workoutTime.valueOf())">{{ initial.name }} · {{ dateTime.format(workoutTime) }}</p>
    <p>Saved sets stay in Progress.</p>
    <p v-if="workoutChanged">This workout changed elsewhere. Finishing discards your unsaved changes.</p>
    <p v-else-if="unfinished">Unfinished inputs will be discarded.</p>
    <button type="button" :disabled="busy" @click="finish">Finish workout</button>
    <button type="button" class="quiet" autofocus @click="finishDialog?.close()">Keep training</button>
  </dialog>
</template>
