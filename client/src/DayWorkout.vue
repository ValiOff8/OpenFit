<script setup lang="ts">
import { ref, watch } from 'vue';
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
const error = ref('');
const saved = ref('');

function reset() {
  date.value = toDateInput(new Date().toISOString());
  entries.value = props.exercises.map(exercise => ({ ...exercise, sets: [blankSet()] }));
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
  <form class="day-workout" @submit.prevent="submit" @input="saved = ''; error = ''">
    <div class="exercise-control">
      <label for="day-workout-date">Workout date and time</label>
      <input id="day-workout-date" v-model="date" type="datetime-local" :disabled="busy" required>
    </div>
    <div class="day-exercises">
      <section v-for="entry in entries" :key="entry.id" class="card day-exercise" :aria-labelledby="'day-ex-' + entry.id">
        <h3 :id="'day-ex-' + entry.id">{{ entry.name }}</h3>
        <SetFields v-model="entry.sets" :busy="busy" />
      </section>
    </div>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <p v-if="saved" class="notice" role="status">{{ saved }}</p>
    <button :disabled="busy || !entries.length">Save workout</button>
  </form>
</template>
