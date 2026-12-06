<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { availableExercises, type ExerciseChoice } from './exerciseCatalog';
import type { Exercise, TrainingRecord } from './training';
import type { ViewRow } from './vault';

const props = defineProps<{
  history: ViewRow<TrainingRecord>[];
  selectedIds: string[];
  busy: boolean;
  saveExercise: (id: string, value: Exercise) => Promise<boolean>;
}>();
const emit = defineEmits<{ add: [exercise: ExerciseChoice]; close: [] }>();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const newExercise = useTemplateRef<HTMLButtonElement>('newExercise');
const exercises = computed(() => availableExercises(props.history));
const creating = ref(false);
const failed = ref(false);
onMounted(() => dialog.value?.showModal());

function choose(id: string) {
  const exercise = exercises.value.find(item => item.id === id);
  if (!exercise || props.selectedIds.includes(id)) return;
  dialog.value?.close();
  emit('add', exercise);
}

async function save(exercise: Exercise) {
  const id = crypto.randomUUID();
  if (await props.saveExercise(id, exercise)) choose(id);
  else failed.value = true;
}

function cancelCreation() {
  creating.value = failed.value = false;
  void nextTick(() => newExercise.value?.focus());
}

function back(event: Event) {
  if (props.busy || creating.value) event.preventDefault();
  if (!props.busy && creating.value) cancelCreation();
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
            <small>{{ creating ? 'Also saved to My exercises' : 'For this workout only' }}</small>
          </div>
          <button class="catalog-close" type="button" aria-label="Close exercises" :disabled="busy" @click="dialog?.close()">×</button>
        </div>
      </header>
      <ExerciseBrowser v-show="!creating" adding :exercises="exercises" :selected-ids="selectedIds" :busy="busy" @choose="choose">
        <button ref="newExercise" type="button" class="quiet" :disabled="busy" @click="creating = true">New exercise</button>
      </ExerciseBrowser>
      <div v-if="creating" class="catalog-list">
        <ExerciseForm :busy="busy" @save="save" @cancel="cancelCreation" />
        <p v-if="failed" role="alert" class="notice error">Could not save this exercise. Try again.</p>
      </div>
    </div>
  </dialog>
</template>
