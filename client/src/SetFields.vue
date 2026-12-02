<script setup lang="ts">
import { watch } from 'vue';
import { blankSet, maxSets, parseSets, type SetDraft } from './training';
import { convertWeightInput, unitSystem, weightUnit } from './units';

const sets = defineModel<SetDraft[]>({ required: true });
defineProps<{ busy: boolean }>();

function updateWeight(set: SetDraft, event: Event) {
  set.weight = (event.target as HTMLInputElement).value;
  set.weightSystem = unitSystem.value;
}

watch(() => {
  const last = sets.value.at(-1);
  if (!last) return;
  const previous = sets.value.at(-2);
  if (!last.weight && !last.reps && previous && !previous.weight && !previous.reps) {
    return 'remove';
  }
  if (sets.value.length < maxSets && parseSets([last])) return 'append';
}, action => {
  if (action === 'remove') sets.value.pop();
  if (action === 'append') sets.value.push(blankSet());
}, { immediate: true });
</script>

<template>
  <div class="compact-set-list">
    <div class="compact-set-heading" aria-hidden="true">
      <span>Set</span>
      <span>Weight ({{ weightUnit }})</span>
      <span>Reps</span>
    </div>
    <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
      <legend class="visually-hidden">Set {{ index + 1 }}</legend>
      <div class="set-fields">
        <span class="set-number" aria-hidden="true">{{ index + 1 }}</span>
        <div>
          <label class="visually-hidden" :for="'set-kg-' + set.id">Weight in {{ weightUnit }}</label>
          <input :id="'set-kg-' + set.id" :value="convertWeightInput(set.weight, set.weightSystem)" inputmode="decimal"
            :maxlength="unitSystem === 'metric' ? 7 : 8" @input="updateWeight(set, $event)">
        </div>
        <div>
          <label class="visually-hidden" :for="'set-reps-' + set.id">Reps</label>
          <input :id="'set-reps-' + set.id" v-model="set.reps" inputmode="numeric" maxlength="4">
        </div>
        <button v-if="sets.length > 1 && (index < sets.length - 1 || set.weight || set.reps)" type="button" class="quiet danger"
          :aria-label="'Remove set ' + (index + 1)" @click="sets.splice(index, 1)">×</button>
      </div>
    </fieldset>
  </div>
</template>
