<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';
import EntryDate from './EntryDate.vue';
import { entryTime, toDateInput } from './format';
import SetFields from './SetFields.vue';
import { blankSet, maxSetGrams, parseSets, type SetDraft, type TrainingEntry, type TrainingSet, type WorkoutChange } from './training';
import { blockTitle, type DayExercise } from './trainingPlans';
import { weightInput, weightUnit } from './units';
import { WorkoutChangedError } from './vault';

type ExerciseDraft = DayExercise & { workoutId: string; sets: SetDraft[] };
type SavedWorkout = { entry: TrainingEntry | null; stamp: string | null; sets: Map<string, TrainingSet> };

const props = defineProps<{
  exercises: DayExercise[];
  trainingDate?: string;
  busy: boolean;
  save: (changes: WorkoutChange[]) => Promise<Record<string, string | null>>;
}>();
const date = ref<string | null>(null);
const startedAt = ref<string>();
const entries = ref<ExerciseDraft[]>([]);
const selected = ref('');
const activeIndex = computed(() => Math.max(0, entries.value.findIndex(entry => entry.id === selected.value)));
const active = computed(() => entries.value[activeIndex.value]);
const activeTargets = computed(() => {
  const exercise = props.exercises.find(item => item.id === active.value?.id) ?? active.value;
  return exercise?.targets.map(({ block, text }) =>
    [block && block.format !== 'sets' && blockTitle(block), text].filter(Boolean).join(' · ')
  ) ?? [];
});
const error = ref('');
const workoutChanged = ref(false);
const savedCount = ref(0);
const pending = ref(false);
const saving = ref(false);
const starting = ref(false);
const busy = computed(() => props.busy || starting.value);
const drafts = computed(() => entries.value.map(({ id, workoutId, name, sets }) => ({
  id, workoutId, name, sets: sets.filter(set => set.weight || set.reps).map(set => ({ id: set.id, value: parseSets([set])?.[0] })),
})));
const hasWorkout = computed(() => savedCount.value > 0 || drafts.value.some(entry => entry.sets.length > 0));
const incomplete = computed(() => drafts.value.find(entry => entry.sets.some(set => !set.value)));
const lastSaved = new Map<string, SavedWorkout>();
let timer: number | undefined;
let writing: Promise<boolean> | undefined;

const makeDraft = (exercise: DayExercise) => ({ ...exercise, workoutId: crypto.randomUUID(), sets: [blankSet()] });

function reset() {
  const now = toDateInput(new Date().toISOString());
  date.value = props.trainingDate && props.trainingDate !== now.slice(0, 10) ? props.trainingDate + now.slice(10) : null;
  startedAt.value = undefined;
  entries.value = props.exercises.map(makeDraft);
  selected.value = '';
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
defineExpose({ flush });
</script>

<template>
  <form class="card day-workout" @submit.prevent="flush">
    <div v-if="active" class="day-workout-controls">
      <div class="exercise-control">
        <label for="day-workout-exercise">Select exercise</label>
        <div class="day-exercise-picker">
          <button v-if="entries.length > 1" type="button" class="quiet" aria-label="Previous exercise"
            :disabled="busy || activeIndex === 0" @click="moveExercise(-1)">‹</button>
          <select id="day-workout-exercise" :value="active.id" :disabled="busy"
            @change="selected = ($event.target as HTMLSelectElement).value">
            <option v-for="entry in entries" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
          <button v-if="entries.length > 1" type="button" class="quiet" aria-label="Next exercise"
            :disabled="busy || activeIndex === entries.length - 1" @click="moveExercise(1)">›</button>
        </div>
      </div>
      <EntryDate v-model="date" id="day-workout-date" label="Workout date and time" :busy="busy" :current-time="startedAt" />
    </div>
    <section v-if="active" class="day-exercise" :aria-label="active.name">
      <p v-for="(target, index) in activeTargets" :key="index" class="workout-target">Target · {{ target }}</p>
      <SetFields :key="active.id" v-model="active.sets" :busy="busy" />
      <button v-if="hasWorkout" type="button" :disabled="busy" @click="newWorkout">New workout</button>
    </section>
    <p v-else class="muted">No exercises are available for this training day.</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="incomplete && !pending && !saving" class="muted workout-save-status">
      {{ incomplete.name }} needs 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps in each set.
    </p>
    <p v-if="active" class="muted workout-save-status" role="status">
      <template v-if="pending || saving">Saving workout…</template>
      <template v-else-if="!error && savedCount">Autosaved for {{ savedCount }} {{ savedCount === 1 ? 'exercise' : 'exercises' }}.</template>
      <template v-else-if="!error">Complete sets save automatically.</template>
    </p>
  </form>
</template>
