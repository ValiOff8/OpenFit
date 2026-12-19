<script setup lang="ts">
import { computed } from 'vue';
import SetHistory from '../training/SetHistory.vue';
import { dateTime, entryTime } from '../../shared/utilities/format';
import { countSets, describeSets } from '../training/training';
import { exerciseResult, type WorkoutDraft } from './workout';

const props = defineProps<{ workout: WorkoutDraft }>();
defineEmits<{ close: [] }>();
const rows = computed(() => props.workout.entries.map(item => ({
  item, sets: props.workout.saved[item.workoutId]?.entry?.sets ?? [],
})));
const total = computed(() => describeSets(countSets(rows.value.flatMap(row => row.sets))));
const extra = computed(() => rows.value.reduce((n, { item, sets }) =>
  n + (item.plannedSets ? Math.max(0, countSets(sets).working - item.plannedSets) : 0), 0));
</script>

<template>
  <section class="workout-summary" aria-label="Workout summary">
    <p class="done">✓ Workout finished</p>
    <h1>{{ workout.name }}</h1>
    <p class="muted">{{ dateTime.format(entryTime(workout.date, workout.startedAt)) }}</p>
    <p>{{ total }}<template v-if="extra"> including {{ extra }} extra</template></p>
    <div class="card">
      <template v-for="{ item, sets } in rows" :key="item.id">
        <details v-if="sets.length">
          <summary>{{ item.name }}<small>{{ exerciseResult(sets, item.plannedSets) }}<template v-if="item.added"> · Added for this workout</template></small></summary>
          <SetHistory :label="item.name" :sets="sets" :planned="item.plannedSets" />
        </details>
        <div v-else class="skip">{{ item.name }}<small>Skipped</small></div>
      </template>
    </div>
    <p v-if="workout.source" class="muted">Your training plan is unchanged.</p>
    <button type="button" @click="$emit('close')">Back to training</button>
  </section>
</template>

<style scoped>
.workout-summary { display: grid; gap: 12px; padding-top: 14px; overflow-wrap: anywhere; }
.done { color: var(--recorded); font-weight: 700; }
.card { padding-block: 3px; }
.card > * + * { border-top: 1px solid var(--border); }
summary, .skip { padding: 13px 0; font-weight: 650; }
summary { color: var(--accent); cursor: pointer; }
small { display: block; color: var(--muted); font-size: 14px; font-weight: 500; margin-top: 4px; }
</style>
