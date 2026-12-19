<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { dateTime } from '../../shared/utilities/format';
import HistoryList from '../../shared/components/HistoryList.vue';
import SetHistory from '../training/SetHistory.vue';
import type { TrainingEntry, TrainingRecord } from '../training/training';
import type { SavedRecord } from '../../shared/records';

const props = defineProps<{
  exercises: { id: string; name: string }[];
  rows: SavedRecord<TrainingRecord>[];
}>();
const expanded = ref('');
const completed = computed(() => {
  const sessions = new Map<string, { row: SavedRecord<TrainingRecord>; session: TrainingEntry }[]>();
  for (const row of props.rows) {
    if (row.data.kind !== 'session') continue;
    const list = sessions.get(row.data.exerciseId) ?? [];
    list.push({ row, session: row.data });
    sessions.set(row.data.exerciseId, list);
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
  <details class="day-history" aria-label="Completed exercises">
    <summary>Exercise history</summary>
    <p v-if="!completed.length" class="muted">No workouts yet.</p>
    <template v-else>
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
              <article v-for="{ row, session } in items" :key="row.id" class="training-history-entry">
                <div class="training-entry-header">
                  <h3><time :datetime="session.measuredAt">{{ dateTime.format(new Date(session.measuredAt)) }}</time></h3>
                </div>
                <SetHistory :sets="session.sets" :planned="session.workout?.plannedSets" label="Saved sets" />
              </article>
            </HistoryList>
          </section>
        </li>
      </ul>
    </template>
  </details>
</template>
