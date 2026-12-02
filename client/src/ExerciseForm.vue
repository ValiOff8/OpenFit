<script setup lang="ts">
import { onMounted, ref, useId, useTemplateRef } from 'vue';
import { muscleGroups } from './exerciseCatalog';
import { maxExerciseName, type Exercise } from './training';

const props = defineProps<{ initial?: Exercise; busy: boolean }>();
const emit = defineEmits<{ save: [exercise: Exercise]; cancel: [] }>();
const id = useId();
const input = useTemplateRef<HTMLInputElement>('input');
const name = ref(props.initial?.name ?? '');
const group = ref(props.initial?.muscleGroup ?? '');
const error = ref('');
onMounted(() => input.value?.focus());

function submit() {
  const value = name.value.trim();
  if (!value || value.length > maxExerciseName) {
    error.value = 'Enter an exercise name of up to ' + maxExerciseName + ' characters.';
    return;
  }
  const exercise: Exercise = { kind: 'exercise', name: value };
  if (group.value) exercise.muscleGroup = group.value;
  emit('save', exercise);
}
</script>

<template>
  <form class="exercise-form" @submit.prevent="submit">
    <label :for="id + '-name'">Exercise name</label>
    <input :id="id + '-name'" ref="input" v-model="name" :maxlength="maxExerciseName" :disabled="busy" required>
    <label :for="id + '-group'">Muscle group (optional)</label>
    <select :id="id + '-group'" v-model="group" :disabled="busy">
      <option value="">Unassigned</option>
      <option v-for="item in muscleGroups" :key="item.key" :value="item.key">{{ item.label }}</option>
    </select>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <div class="exercise-actions">
      <button :disabled="busy">{{ initial ? 'Save name' : 'Save exercise' }}</button>
      <button type="button" class="quiet" :disabled="busy" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
