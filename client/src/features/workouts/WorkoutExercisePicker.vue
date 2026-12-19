<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import ExerciseBrowser from '../training/ExerciseBrowser.vue';
import ExerciseForm from '../training/ExerciseForm.vue';
import { availableExercises, type ExerciseChoice } from '../training/exerciseCatalog';
import type { Exercise, TrainingRecord } from '../training/training';
import type { SavedRecord } from '../../shared/records';
import type { WorkoutAddition } from './workout';

const props = defineProps<{
  history: SavedRecord<TrainingRecord>[];
  selectedIds: string[];
  busy: boolean;
  add: (exercise: ExerciseChoice, addition: WorkoutAddition) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const newExercise = useTemplateRef<HTMLButtonElement>('newExercise');
const exercises = computed(() => availableExercises(props.history));
const creating = ref(false);
const saving = ref(false);
const busy = computed(() => props.busy || saving.value);
const error = ref('');
onMounted(() => dialog.value?.showModal());

async function add(exercise: ExerciseChoice, custom?: Exercise) {
  if (busy.value || props.selectedIds.includes(exercise.id)) return;
  saving.value = true;
  error.value = '';
  try {
    await props.add(exercise, { custom });
    dialog.value?.close();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not add this exercise. Try again.';
  } finally {
    saving.value = false;
  }
}

function choose(id: string) {
  const exercise = exercises.value.find(item => item.id === id);
  if (exercise) void add(exercise);
}

function save(exercise: Exercise) {
  void add({ ...exercise, id: crypto.randomUUID() }, exercise);
}

function cancelCreation() {
  creating.value = false;
  error.value = '';
  void nextTick(() => newExercise.value?.focus());
}

function back(event: Event) {
  if (busy.value) event.preventDefault();
  else if (creating.value) { event.preventDefault(); cancelCreation(); }
}
</script>

<template>
  <dialog ref="dialog" class="catalog-dialog" aria-labelledby="workout-picker-title"
    @click.self="!busy && dialog?.close()" @cancel.self="back" @close.self="emit('close')">
    <div class="catalog-page">
      <header>
        <div class="catalog-title">
          <div>
            <h2 id="workout-picker-title">{{ creating ? 'New exercise' : 'Add exercise' }}</h2>
            <small>This workout only · {{ creating ? 'Also saved to My exercises' : 'Your plan stays the same' }}</small>
          </div>
          <button class="catalog-close" type="button" aria-label="Close exercises" :disabled="busy" @click="dialog?.close()">×</button>
        </div>
        <p v-if="error" role="alert" class="notice error">{{ error }}</p>
      </header>
      <ExerciseBrowser v-show="!creating" adding :exercises="exercises" :selected-ids="selectedIds" :busy="busy" @choose="choose">
        <button ref="newExercise" type="button" class="quiet" :disabled="busy" @click="error = ''; creating = true">New exercise</button>
      </ExerciseBrowser>
      <div v-if="creating" class="catalog-list">
        <ExerciseForm :busy="busy" @save="save" @cancel="cancelCreation" />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.catalog-title { align-items: start; }
.catalog-title small {
  display: block; color: var(--muted); font-size: 14px; font-weight: 400; overflow-wrap: anywhere;
}
.notice { margin: 0 0 10px; }
</style>
