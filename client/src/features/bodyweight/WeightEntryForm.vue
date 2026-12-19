<script lang="ts">
import type { Weight } from '../../storage/encryption';
import { toDateInput } from '../../shared/utilities/format';
import { convertWeightInput, unitSystem, weightInput, weightUnit, type UnitSystem } from '../settings/units';

export interface WeightDraft { input: string; system: UnitSystem; date: string | null }

export function createWeightDraft(weight?: Weight | null): WeightDraft {
  return weight
    ? { input: weightInput(weight.grams, 'metric'), system: 'metric', date: toDateInput(weight.measuredAt) }
    : { input: '', system: unitSystem.value, date: null };
}
</script>

<script setup lang="ts">
import { computed } from 'vue';
import EntryDate from '../../shared/components/EntryDate.vue';

const draft = defineModel<WeightDraft>({ required: true });
defineProps<{ id: string; busy: boolean; submitLabel: string; editing?: boolean; autofocus?: boolean }>();
defineEmits<{ save: [] }>();
const weight = computed({
  get: () => convertWeightInput(draft.value.input, draft.value.system),
  set: (input: string) => { draft.value = { ...draft.value, input, system: unitSystem.value }; },
});
</script>

<template>
  <form class="weight-form" @submit.prevent="$emit('save')">
    <div class="weight-form-heading">
      <label :for="id">Weight in {{ weightUnit }}</label>
      <EntryDate :model-value="draft.date" :id="id + '-date'" label="Date and time" :busy="busy" :editing="editing"
        @update:model-value="date => draft = { ...draft, date }" />
    </div>
    <input :id="id" v-model="weight" :autofocus="autofocus" inputmode="decimal"
      :placeholder="unitSystem === 'metric' ? 'e.g. 72.5' : 'e.g. 160'"
      :maxlength="unitSystem === 'metric' ? 7 : 8" :disabled="busy" required>
    <button :disabled="busy">{{ submitLabel }}</button>
    <slot />
  </form>
</template>

<style scoped>
.weight-form-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
.weight-form-heading .entry-date { max-width: 100%; }
.weight-form > input { font-size: 24px; font-weight: 650; }
.weight-form > button { margin-top: 0; }
</style>
