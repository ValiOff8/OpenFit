<script setup lang="ts">
import type { SetDraft } from './training';
import { convertWeightInput, unitSystem, weightUnit } from '../settings/units';

const props = defineProps<{ set: SetDraft }>();
const emit = defineEmits<{ changed: [] }>();
function updateWeight(event: Event) {
  props.set.weight = (event.target as HTMLInputElement).value;
  props.set.weightSystem = unitSystem.value;
  emit('changed');
}
</script>

<template>
  <label class="set-input"><span>Weight in {{ weightUnit }}</span>
    <input :value="convertWeightInput(set.weight, set.weightSystem)" inputmode="decimal"
      :maxlength="unitSystem === 'metric' ? 7 : 8" @input="updateWeight">
  </label>
  <label class="set-input"><span>Reps</span>
    <input v-model="set.reps" inputmode="numeric" maxlength="4" @input="emit('changed')">
  </label>
</template>
