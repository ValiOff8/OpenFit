<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { availableExercises, exerciseOptionLabel } from './exerciseCatalog';
import { dateTime, displayLocale } from './format';
import HistoryList from './HistoryList.vue';
import SetHistory from './SetHistory.vue';
import { countSets, describeSets, type TrainingRecord } from './training';
import { dayExercise } from './trainingPlans';
import type { ViewRow } from './vault';
import { beginWorkout, exerciseResult, recordedWorkouts, type RecordedWorkout, type WorkoutDraft } from './workout';

const props = defineProps<{
  rows: ViewRow<TrainingRecord>[];
  day?: string;
  active?: WorkoutDraft;
  busy: boolean;
}>();
const emit = defineEmits<{ edit: [WorkoutDraft] }>();
const time = new Intl.DateTimeFormat(displayLocale, { timeStyle: 'short' });
const workouts = computed(() => {
  const activeIds = new Set(props.active?.entries.map(item => item.workoutId));
  return recordedWorkouts(props.rows.filter(row => !activeIds.has(row.id)), props.day);
});
const names = computed(() => new Map(availableExercises(props.rows).map(item => [item.id, exerciseOptionLabel(item)])));
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const selectedKey = ref('');
const selected = computed(() => workouts.value.find(item => item.key === selectedKey.value));
const conflict = computed(() => selected.value?.exercises.some(item => props.rows.some(row => row.id === item.id && row.conflict)));
watch(selected, item => { if (!item) dialog.value?.close(); });

function exerciseName(id: string) { return names.value.get(id) ?? 'Unavailable exercise'; }
function title(item: RecordedWorkout) {
  if (item.name && item.name !== 'Free workout' && item.name !== 'Recorded workout') return item.name;
  const extra = item.exercises.length - 1;
  return exerciseName(item.exercises[0].entry.exerciseId) + (extra ? ' + ' + extra : '');
}
function counts(item: RecordedWorkout) {
  return describeSets(countSets(item.exercises.flatMap(row => row.entry.sets)));
}
async function show(item: RecordedWorkout) {
  selectedKey.value = item.key;
  await nextTick();
  dialog.value?.showModal();
}
function edit(item: RecordedWorkout) {
  const exercises = item.exercises.map(({ entry: { exerciseId: id } }) => dayExercise({ id, name: exerciseName(id) }));
  dialog.value?.close();
  emit('edit', beginWorkout(item.name ?? 'Recorded workout', exercises, undefined, item.exercises));
}
</script>

<template>
  <section v-if="workouts.length" class="card recorded-workouts" :class="{ 'all-records': !day }" aria-label="Workout history">
    <HistoryList :items="workouts" label="Recorded workouts">
      <template v-if="!day" #heading><h2>Workout history</h2><small class="muted">All time</small></template>
      <template #default="{ items }">
        <button v-for="item in items" :key="item.key" class="quiet workout-record" type="button"
          aria-haspopup="dialog" @click="show(item)">
          <span class="record-meta">
            <span :class="{ done: item.name }">{{ item.name ? '✓ Workout complete' : 'Recorded' }}</span>
            <time :datetime="item.measuredAt">{{ (day ? time : dateTime).format(new Date(item.measuredAt)) }}</time>
          </span>
          <strong>{{ title(item) }}</strong>
          <span class="record-meta">{{ counts(item) }} <span>View sets ›</span></span>
        </button>
      </template>
    </HistoryList>
    <dialog ref="dialog" class="sheet" aria-label="Recorded workout" @close="selectedKey = ''">
      <template v-if="selected">
        <div class="home-heading">
          <h2>{{ selected.name ?? 'Recorded workout' }}</h2>
          <button type="button" class="quiet" aria-label="Close" autofocus @click="dialog?.close()">×</button>
        </div>
        <p>{{ dateTime.format(new Date(selected.measuredAt)) }}</p>
        <p class="muted">{{ counts(selected) }}</p>
        <div class="saved-exercises">
          <article v-for="{ id, entry } in selected.exercises" :key="id">
            <h3>{{ exerciseName(entry.exerciseId) }}</h3>
            <small v-if="entry.workout?.plannedSets || entry.workout?.added" class="muted">
              {{ exerciseResult(entry.sets, entry.workout.plannedSets) }}{{ entry.workout.added ? ' · Added for this workout' : '' }}
            </small>
            <SetHistory :sets="entry.sets" :planned="entry.workout?.plannedSets" label="Saved sets" />
          </article>
        </div>
        <p v-if="active" class="muted">Finish the current workout before editing another.</p>
        <p v-else-if="conflict" class="muted">Resolve the conflict under By exercise before editing.</p>
        <button v-else type="button" :disabled="busy" @click="edit(selected)">Add or edit sets</button>
      </template>
    </dialog>
  </section>
</template>

<style scoped>
.recorded-workouts { padding-block: 6px; }
.all-records { margin-top: 16px; padding-top: 16px; }
.recorded-workouts h2, .recorded-workouts h3 { overflow-wrap: anywhere; }
.recorded-workouts h2 { font-size: 18px; }
.workout-record.quiet { width: 100%; display: grid; text-align: left; gap: 3px; padding: 10px 0; }
.workout-record + .workout-record, .saved-exercises article { border-top: 1px solid var(--border); }
.workout-record strong { font-size: 16px; color: var(--text); overflow-wrap: anywhere; }
.record-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 8px;
  font-size: 13px; color: var(--muted); }
.record-meta .done { color: var(--recorded); }
.record-meta span:last-child { color: var(--accent); }
.saved-exercises { max-height: 48dvh; overflow-y: auto; margin-block: 14px 4px; }
.saved-exercises article { padding: 10px 0; }
.saved-exercises h3 { margin: 2px 0; font-size: 16px; }
</style>
