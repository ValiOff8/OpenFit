<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, shallowReactive, watch } from 'vue';
import EntryDate from './EntryDate.vue';
import { catalogById } from './exerciseCatalog';
import { entryTime, toDateInput } from './format';
import SetFields from './SetFields.vue';
import SetSuggestion from './SetSuggestion.vue';
import { blankSet, editSet, maxSetGrams, parseSets, type RecordedExercise, type SetDraft, type TrainingEntry, type TrainingRecord, type TrainingSet, type WorkoutChange } from './training';
import { blockTitle, type DayExercise } from './trainingPlans';
import { parseWeightGrams, weightInput, weightUnit } from './units';
import { type ViewRow, WorkoutChangedError } from './vault';
import { lastMatchingSet, weightTarget, type WeightProfile } from './weightSuggestion';

type ExerciseDraft = DayExercise & { workoutId: string; sets: SetDraft[] };
type SavedWorkout = { entry: TrainingEntry | null; stamp: string | null; sets: Map<string, TrainingSet> };

const props = defineProps<{
  exercises: DayExercise[];
  history: ViewRow<TrainingRecord>[];
  profiles?: Record<string, WeightProfile>;
  saveProfile: (id: string, profile?: WeightProfile) => Promise<boolean>;
  trainingDate?: string;
  resume?: RecordedExercise[];
  busy: boolean;
  save: (changes: WorkoutChange[]) => Promise<Record<string, string | null>>;
}>();
const date = ref<string | null>(null);
const startedAt = ref<string>();
const entries = ref<ExerciseDraft[]>([]);
const selected = ref('');
const activeIndex = computed(() => Math.max(0, entries.value.findIndex(entry => entry.id === selected.value)));
const active = computed(() => entries.value[activeIndex.value]);
const exercise = computed(() => props.exercises.find(item => item.id === active.value?.id) ?? active.value);
const activeTargets = computed(() => exercise.value?.targets.map(({ block, text }) =>
  [block && block.format !== 'sets' && blockTitle(block), text].filter(Boolean).join(' · ')
) ?? []);
const target = computed(() => exercise.value && weightTarget(exercise.value, catalogById.get(exercise.value.id)));
const profile = computed(() => props.profiles?.[active.value?.id]);
const historyRange = computed(() => target.value?.range ?? (profile.value?.rangeKey === ''
  ? [profile.value.reps, profile.value.reps] : undefined));
const historySet = computed(() => lastMatchingSet(props.history, active.value.id, active.value.workoutId,
  Math.min(Date.now(), entryTime(date.value, startedAt.value).valueOf()), historyRange.value));
const error = ref('');
const workoutChanged = ref(false);
const savedCount = ref(0);
const pending = ref(false);
const saving = ref(false);
const starting = ref(false);
const busy = computed(() => props.busy || starting.value);
const lastSaved = shallowReactive(new Map<string, SavedWorkout>());
const drafts = computed(() => entries.value.map(({ id, workoutId, name, sets }) => ({
  id, workoutId, name,
  sets: sets.filter(set => set.weight || set.reps || lastSaved.get(workoutId)?.sets.has(set.id))
    .map(set => ({ id: set.id, value: parseSets([set])?.[0] })),
})));
const hasWorkout = computed(() => savedCount.value > 0 || drafts.value.some(entry => entry.sets.length > 0));
const incomplete = computed(() => drafts.value.find(entry => entry.sets.some(set => {
  if (set.value) return false;
  // A valid weight awaiting reps in the open exercise is normal between sets.
  const draft = entry.id === active.value?.id && active.value.sets.find(item => item.id === set.id);
  if (!draft || draft.reps || lastSaved.get(entry.workoutId)?.sets.has(set.id)) return true;
  const grams = parseWeightGrams(draft.weight, draft.weightSystem);
  return !(grams >= 0 && grams <= maxSetGrams);
})));
const noSavedSets: ReadonlyMap<string, TrainingSet> = new Map();
const optionsOpen = ref(false);
let timer: number | undefined;
let writing: Promise<boolean> | undefined;

const makeDraft = (exercise: DayExercise) => ({ ...exercise, workoutId: crypto.randomUUID(), sets: [blankSet()] });

function reset() {
  const now = toDateInput(new Date().toISOString());
  date.value = props.trainingDate && props.trainingDate !== now.slice(0, 10) ? props.trainingDate + now.slice(10) : null;
  startedAt.value = undefined;
  entries.value = props.exercises.map(makeDraft);
  selected.value = '';
  optionsOpen.value = false;
  lastSaved.clear();
  savedCount.value = 0;
  error.value = '';
  workoutChanged.value = false;
}
watch(() => props.exercises, () => {
  // Keep the exercise list for a workout in progress if its template changes on another device.
  if (!hasWorkout.value && !saving.value && !entries.value.some(entry => entry.sets.length > 1)) {
    entries.value = props.exercises.map(exercise => {
      const current = entries.value.find(entry => entry.id === exercise.id);
      return current ? { ...current, ...exercise } : makeDraft(exercise);
    });
  }
});
reset();
// Hydrate once. Subsequent vault refreshes must not replace inputs being edited.
if (props.resume?.length) {
  startedAt.value = props.resume[0].entry.measuredAt;
  date.value = toDateInput(startedAt.value);
  for (const { id, entry, stamp } of props.resume) {
    const draft = entries.value.find(item => item.id === entry.exerciseId);
    if (!draft) continue;
    draft.workoutId = id;
    draft.sets = entry.sets.map(editSet);
    lastSaved.set(id, { entry, stamp, sets: new Map(draft.sets.map((set, i) => [set.id, entry.sets[i]])) });
    savedCount.value++;
  }
}

function moveExercise(offset: number) {
  const entry = entries.value[activeIndex.value + offset];
  if (entry) selected.value = entry.id;
}

async function persist() {
  error.value = '';
  workoutChanged.value = false;
  const automaticTime = startedAt.value ?? new Date().toISOString();
  const measured = entryTime(date.value, automaticTime);
  if (!Number.isFinite(measured.valueOf())) {
    if (hasWorkout.value) error.value = 'Enter a valid workout date and time.';
    return !hasWorkout.value;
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
    if (valid.size) startedAt.value ??= automaticTime;
    const entry: TrainingEntry | null = valid.size ? { kind: 'session', exerciseId: id, measuredAt, sets: [...valid.values()] } : null;
    if (!entry && !previous) continue;
    const stamp = previous?.stamp ?? null;
    snapshot.set(workoutId, { entry, stamp, sets: valid });
    if (JSON.stringify(entry) !== JSON.stringify(previous?.entry ?? null)) changes.push({ id: workoutId, entry, stamp });
  }
  try {
    if (changes.length) {
      const stamps = await props.save(changes);
      for (const { id } of changes) snapshot.get(id)!.stamp = stamps[id];
    }
    for (const [id, workout] of snapshot) lastSaved.set(id, workout);
    savedCount.value = [...snapshot.values()].filter(workout => workout.entry).length;
    return true;
  } catch (reason) {
    workoutChanged.value = reason instanceof WorkoutChangedError;
    error.value = reason instanceof Error ? reason.message : 'Could not save this workout on this device.';
    return false;
  }
}

async function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  while (writing) await writing;
  pending.value = false;
  saving.value = true;
  writing = persist();
  try { return await writing; }
  finally {
    writing = undefined;
    saving.value = false;
  }
}

watch([date, entries], () => {
  if (!hasWorkout.value && !writing) return;
  window.clearTimeout(timer);
  pending.value = true;
  timer = window.setTimeout(() => { void flush(); }, 400);
}, { deep: true });

async function newWorkout() {
  starting.value = true;
  try { if (await flush() || workoutChanged.value) reset(); }
  finally { starting.value = false; }
}

function savePending() {
  if (timer !== undefined) void flush();
}
onDeactivated(savePending);
onBeforeUnmount(savePending);
const workoutDate = computed(() => date.value?.slice(0, 10) || (startedAt.value && toDateInput(startedAt.value).slice(0, 10)));
function containsRecord(record: RecordedExercise) {
  const saved = lastSaved.get(record.id);
  return !!saved?.entry && saved.stamp === record.stamp;
}
defineExpose({ flush, workoutDate, containsRecord });
</script>

<template>
  <form class="card day-workout" @submit.prevent="flush">
    <section v-if="active" class="day-exercise" :aria-label="active.name">
      <div class="exercise-heading">
        <span class="muted">Exercise {{ activeIndex + 1 }} of {{ entries.length }}</span>
        <label v-if="entries.length > 1" class="exercise-switch disclosure">Change
          <select id="day-workout-exercise" :value="active.id" :disabled="busy" aria-label="Select exercise"
            @change="selected = ($event.target as HTMLSelectElement).value">
            <option v-for="entry in entries" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
        </label>
      </div>
      <h2>{{ active.name }}</h2>
      <p v-for="(target, index) in activeTargets" :key="index" class="workout-target">{{ target }}</p>
      <SetFields :key="active.workoutId" v-model="active.sets" :busy="busy" :saved="lastSaved.get(active.workoutId)?.sets ?? noSavedSets"
        :saving="pending || saving" :failed="!!error">
        <template #suggestion="{ draft, number, previous }">
          <SetSuggestion v-if="target" :key="draft.id" :set="draft" :first="number === 1" :previous="previous"
            :match="number === 1 ? historySet : undefined" :target="target" :exercise-id="active.id"
            :profile="profile" :save-profile="saveProfile" :workout-date="workoutDate" />
        </template>
      </SetFields>
      <div v-if="entries.length > 1" class="exercise-steps">
        <button type="button" class="quiet" aria-label="Previous exercise" :disabled="busy || activeIndex === 0" @click="moveExercise(-1)">‹ Previous</button>
        <button type="button" class="quiet next-exercise" aria-label="Next exercise" :disabled="busy || activeIndex === entries.length - 1" @click="moveExercise(1)">Next exercise ›</button>
      </div>
    </section>
    <p v-else class="muted">No exercises are available for this training day.</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="incomplete && !pending && !saving" class="muted workout-save-status">
      {{ incomplete.name }} needs 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps in each set.
    </p>
    <div v-if="active" class="workout-options">
      <button class="quiet disclosure" type="button" :aria-expanded="optionsOpen" aria-controls="workout-options" @click="optionsOpen = !optionsOpen">Workout options</button>
      <div v-show="optionsOpen" id="workout-options" class="workout-option-fields">
        <EntryDate v-model="date" id="day-workout-date" label="Workout date and time" :busy="busy" :current-time="startedAt" />
        <button v-if="hasWorkout" type="button" class="quiet" :disabled="busy" @click="newWorkout">New workout</button>
      </div>
    </div>
  </form>
</template>
