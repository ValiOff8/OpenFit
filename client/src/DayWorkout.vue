<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { toDateInput } from './format';
import SetFields from './SetFields.vue';
import { blankSet, parseSets, type SetDraft, type TrainingEntry } from './training';

const props = defineProps<{
  exercises: { id: string; name: string }[];
  busy: boolean;
  save: (sessions: TrainingEntry[]) => Promise<boolean>;
}>();
const date = ref('');
const entries = ref<{ id: string; name: string; sets: SetDraft[] }[]>([]);
const selected = ref('');
const activeIndex = computed(() => Math.max(0, entries.value.findIndex(entry => entry.id === selected.value)));
const active = computed(() => entries.value[activeIndex.value]);
const error = ref('');
const saved = ref('');

function reset() {
  date.value = toDateInput(new Date().toISOString());
  entries.value = props.exercises.map(exercise => ({ ...exercise, sets: [blankSet()] }));
  selected.value = '';
}
watch(() => props.exercises, () => {
  // Keep the exercise list for a workout in progress if its template changes on another device.
  if (!entries.value.some(entry => entry.sets.length > 1 || entry.sets.some(set => set.kg || set.reps))) {
    entries.value = props.exercises.map(exercise => ({
      ...exercise, sets: entries.value.find(entry => entry.id === exercise.id)?.sets ?? [blankSet()],
    }));
  }
});
reset();

function moveExercise(offset: number) {
  const entry = entries.value[activeIndex.value + offset];
  if (entry) selected.value = entry.id;
}

async function submit() {
  saved.value = '';
  error.value = '';
  const measured = new Date(date.value);
  if (!Number.isFinite(measured.valueOf())) {
    error.value = 'Enter a valid workout date and time.';
    return;
  }
  const sessions: TrainingEntry[] = [];
  for (const entry of entries.value) {
    if (entry.sets.every(set => !set.kg && !set.reps)) continue;
    const sets = parseSets(entry.sets);
    if (!sets) {
      selected.value = entry.id;
      error.value = entry.name + ' needs 0 to 500 kg and 1 to 1,000 reps for each set.';
      return;
    }
    sessions.push({ kind: 'session', exerciseId: entry.id, measuredAt: measured.toISOString(), sets });
  }
  if (!sessions.length) {
    error.value = 'Enter at least one set to save this workout.';
    return;
  }
  if (await props.save(sessions)) {
    saved.value = 'Workout saved for ' + sessions.length + (sessions.length === 1 ? ' exercise.' : ' exercises.');
    reset();
  }
}
</script>

<template>
  <form class="card day-workout" @submit.prevent="submit" @input="saved = ''; error = ''">
    <div v-if="active" class="day-workout-controls">
      <div class="exercise-control">
        <label for="day-workout-date">Workout date and time</label>
        <input id="day-workout-date" v-model="date" type="datetime-local" :disabled="busy" required>
      </div>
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
    </div>
    <section v-if="active" class="day-exercise" :aria-label="active.name">
      <SetFields :key="active.id" v-model="active.sets" :busy="busy" compact />
      <button type="submit" :disabled="busy">Save workout</button>
    </section>
    <p v-else class="muted">No exercises are available for this training day.</p>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="saved" class="notice" role="status">{{ saved }}</p>
  </form>
</template>
