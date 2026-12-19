<script setup lang="ts">
import { watch } from 'vue';
import SetInputs from './SetInputs.vue';
import { blankSet, maxSets, numberedSets, parseSets, type SetDraft } from './training';
import { weightUnit } from '../settings/units';

const sets = defineModel<SetDraft[]>({ required: true });
defineProps<{ busy: boolean }>();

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
      <span>Set</span><span>Weight ({{ weightUnit }})</span><span>Reps</span>
    </div>
    <fieldset v-for="({ set, label, ordinal }, index) in numberedSets(sets)" :key="set.id" class="training-set" :disabled="busy">
      <legend class="visually-hidden">{{ label }}</legend>
      <div class="set-fields">
        <span class="set-number" aria-hidden="true">{{ set.warmup ? 'Warm-up' : ordinal }}</span>
        <SetInputs :set="set" />
        <button v-if="sets.length > 1 && (index < sets.length - 1 || set.weight || set.reps)" type="button" class="quiet danger"
          :aria-label="'Remove ' + label.toLowerCase()" @click="sets.splice(index, 1)">×</button>
      </div>
    </fieldset>
  </div>
</template>
