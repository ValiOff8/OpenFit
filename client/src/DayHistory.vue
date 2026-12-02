<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { dateTime } from './format';
import HistoryList from './HistoryList.vue';
import SetHistory from './SetHistory.vue';
import type { TrainingEntry, TrainingRecord } from './training';
import type { ViewRow } from './vault';

const localOnly = __OPENFIT_OFFLINE__;
const props = defineProps<{
  exercises: { id: string; name: string }[];
  rows: ViewRow<TrainingRecord>[];
}>();
const expanded = ref('');
const completed = computed(() => {
  const sessions = new Map<string, { row: ViewRow<TrainingRecord>; session: TrainingEntry }[]>();
  for (const row of props.rows) {
    if (row.local?.kind !== 'session') continue;
    const list = sessions.get(row.local.exerciseId) ?? [];
    list.push({ row, session: row.local });
    sessions.set(row.local.exerciseId, list);
  }
  return props.exercises.flatMap(exercise => {
    const history = sessions.get(exercise.id);
    return history?.length ? [{ ...exercise, history: history.sort((a, b) =>
      Date.parse(b.session.measuredAt) - Date.parse(a.session.measuredAt) || a.row.id.localeCompare(b.row.id)
    ) }] : [];
  });
});
watch(completed, list => {
  if (!list.some(exercise => exercise.id === expanded.value)) expanded.value = '';
});
</script>

<template>
  <section class="card day-history" aria-labelledby="completed-exercises-heading">
    <h2 id="completed-exercises-heading">Completed exercises</h2>
    <p v-if="!completed.length" class="muted">Your completed exercises will appear here after saving a workout.</p>
    <template v-else>
      <p class="muted">All saved workouts for the exercises in this training day.</p>
      <ul class="completed-exercises">
        <li v-for="exercise in completed" :key="exercise.id">
          <div class="completed-exercise-header">
            <div>
              <h3>{{ exercise.name }}</h3>
              <p class="muted">Trained {{ exercise.history.length }} {{ exercise.history.length === 1 ? 'time' : 'times' }}</p>
            </div>
            <button type="button" class="quiet" :aria-label="'History for ' + exercise.name"
              :aria-expanded="expanded === exercise.id" :aria-controls="'day-history-' + exercise.id"
              @click="expanded = expanded === exercise.id ? '' : exercise.id">History</button>
          </div>
          <section v-if="expanded === exercise.id" :id="'day-history-' + exercise.id" :aria-label="'History for ' + exercise.name">
            <HistoryList :items="exercise.history" label="Workouts" v-slot="{ items }">
              <article v-for="{ row, session } in items" :key="row.id" class="training-history-entry"
                :class="{ 'training-conflict': row.conflict }">
                <div class="training-entry-header">
                  <h3><time :datetime="session.measuredAt">{{ dateTime.format(new Date(session.measuredAt)) }}</time></h3>
                  <p v-if="row.conflict" class="entry-status pending">Conflict · Review this workout under Training.</p>
                  <p v-else-if="row.pending" class="entry-status pending">Pending</p>
                  <p v-else-if="!localOnly" class="entry-status">Up to date</p>
                </div>
                <SetHistory :sets="session.sets" label="Saved sets" />
              </article>
            </HistoryList>
          </section>
        </li>
      </ul>
    </template>
  </section>
</template>
