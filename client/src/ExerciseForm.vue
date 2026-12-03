<script setup lang="ts">
import { nextTick, onMounted, ref, useId, useTemplateRef } from 'vue';
import MuscleTiles from './MuscleTiles.vue';
import { muscleGroups, regions } from './exerciseCatalog';
import { maxExerciseName, type Exercise } from './training';

const props = defineProps<{ initial?: Exercise; busy: boolean }>();
const emit = defineEmits<{ save: [exercise: Exercise]; cancel: [] }>();
const id = useId();
const input = useTemplateRef<HTMLInputElement>('input');
const name = ref(props.initial?.name ?? '');
const group = ref(props.initial?.muscleGroup ?? '');
const picker = useTemplateRef<HTMLDialogElement>('picker');
const picking = ref(false);
const region = ref('');
const error = ref('');
onMounted(() => input.value?.focus());

async function showGroups() {
  region.value = muscleGroups.find(g => g.key === group.value)?.region ?? '';
  picking.value = true;
  await nextTick();
  picker.value?.showModal();
  picker.value?.querySelector('.muscle-tile[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}
function setGroup(key: string) {
  group.value = key;
  picker.value?.close();
}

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
    <button :id="id + '-group'" class="catalog-trigger" type="button" :disabled="busy" aria-haspopup="dialog"
      :aria-describedby="id + '-group-name'" @click="showGroups">
      <span :id="id + '-group-name'">{{ muscleGroups.find(g => g.key === group)?.label ?? 'Unassigned' }}</span>
      <span class="catalog-chevron" aria-hidden="true"></span>
    </button>
    <dialog v-if="picking" ref="picker" class="catalog-dialog" :aria-labelledby="id + '-title'"
      @click.self="picker?.close()" @close="picking = !!picker?.open">
      <div class="catalog-page">
        <header>
          <div class="catalog-title">
            <h2 :id="id + '-title'">Muscle group</h2>
            <button class="catalog-close" type="button" aria-label="Close muscle groups" @click="picker?.close()">×</button>
          </div>
          <div class="catalog-tabs" role="group" aria-label="Body region">
            <button v-for="key in ['', ...regions.map(r => r.key)]" :key="key" type="button"
              :aria-pressed="region === key" @click="region = key">{{ key || 'All' }}</button>
          </div>
        </header>
        <div :key="region" class="catalog-list">
          <button type="button" class="quiet" :aria-pressed="!group" @click="setGroup('')">
            Unassigned <span v-if="!group" aria-hidden="true">✓</span>
          </button>
          <MuscleTiles :region="region" :active="group" @choose="setGroup" />
        </div>
      </div>
    </dialog>
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <div class="exercise-actions">
      <button :disabled="busy">{{ initial ? 'Save name' : 'Save exercise' }}</button>
      <button type="button" class="quiet" :disabled="busy" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
