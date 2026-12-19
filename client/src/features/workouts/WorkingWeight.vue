<script setup lang="ts">
import { computed } from 'vue';
import BarbellLoad from './BarbellLoad.vue';
import SelectMenu from '../../shared/components/SelectMenu.vue';
import { formatWeight } from '../settings/units';
import { estimateWeight, formatEstimatedMax, reserveOptions, type StartingWeights } from './weightSuggestion';

const props = defineProps<{ weights: StartingWeights; selected: boolean }>();
defineEmits<{ use: []; details: [] }>();
const options = computed(() => props.weights.targets.map(reps => {
  const { load, target } = props.weights;
  const value = load && estimateWeight(target.model, reps, load);
  return { value: reps, label: reps + ' reps', detail: value ? formatWeight(value.rounded) : '–' };
}));
function adjust(choice: { reps?: number; reserve?: number }) {
  const exercise = props.weights.exercise;
  exercise.suggestion = { ...exercise.suggestion, ...choice };
}
const comparison = computed(() => {
  const { source, reps, estimate } = props.weights;
  if (!estimate || !source || source.reps !== reps || source.origin !== 'history') return;
  const difference = estimate.grams - source.grams;
  return difference ? (difference > 0 ? '+' : '−') + formatWeight(Math.abs(difference)) + ' vs last match' : 'Same as last match';
});
</script>

<template>
  <div v-if="weights.load" class="weight-picker">
    <div class="picker-header">
      <strong>Rep target</strong>
      <SelectMenu :model-value="weights.reserve" label="Reserve" :options="reserveOptions"
        :caption="reserveOptions[weights.reserve].label + ' in reserve'" @update:model-value="adjust({ reserve: $event })" />
    </div>
    <div v-if="options.length <= 5 && options.length > 1" role="group" aria-label="Rep target" class="rep-targets">
      <button v-for="option in options" :key="option.value" type="button" :aria-pressed="weights.reps === option.value"
        :aria-label="option.label + ' · ' + option.detail" @click="adjust({ reps: option.value })">
        {{ option.value }}<small>{{ option.detail }}</small>
      </button>
    </div>
    <SelectMenu v-else-if="options.length > 5" :model-value="weights.reps" label="Target repetitions"
      :options="options" @update:model-value="adjust({ reps: $event })" />
    <section class="working-weight" aria-label="Estimated working weight">
      <div class="caption">
        <h3>Estimated weight</h3>
        <button type="button" class="quiet" aria-haspopup="dialog" @click="$emit('details')">
          {{ weights.temporary ? 'Est. 1RM · ' + formatEstimatedMax(weights.load.maxGrams) : 'One-rep max · ' + formatWeight(weights.load.maxGrams) }}
          <span aria-hidden="true"> ›</span>
        </button>
      </div>
      <template v-if="weights.estimate">
        <div class="estimate">
          <div aria-live="polite">
            <strong>{{ formatWeight(weights.estimate.rounded) }}</strong> for {{ weights.reps }} reps
            <small v-if="comparison">{{ comparison }}</small>
          </div>
          <button type="button" :aria-pressed="selected" :aria-label="'Use ' + formatWeight(weights.estimate.rounded) + ' · Estimate'"
            @click="$emit('use')">{{ selected ? 'In set' : 'Use weight ↓' }}</button>
        </div>
        <BarbellLoad v-if="weights.barbell" :equipment="weights.load" :rounded="weights.estimate.rounded" />
      </template>
      <p v-else-if="weights.target.model === 'leg' && weights.reps + weights.reserve < 9">
        Leg press estimates need at least 9 reps including reserve.
      </p>
      <p v-else>No close weight is available. Adjust the weight step or enter your own weight.</p>
    </section>
  </div>
</template>

<style scoped>
.weight-picker { display: grid; gap: 9px; min-width: 0; }
.picker-header, .caption, .estimate { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px; }
.rep-targets { display: flex; gap: 5px; }
.rep-targets button {
  flex: 1; background: var(--page); color: var(--text); font-size: 18px; min-width: 0; padding: 6px 1px;
  border: 1px solid var(--border); border-radius: 10px; overflow-wrap: anywhere;
}
.rep-targets small { display: block; font-size: 12px; font-weight: 500; color: var(--muted); }
.rep-targets button[aria-pressed=true] { color: var(--button-text); background: var(--button-bg); border-color: var(--button-bg); }
.rep-targets button[aria-pressed=true] small { color: inherit; }
.working-weight { border-radius: 12px; background: var(--notice-bg); padding: 0 12px 12px; color: var(--accent); }
h3 { font-size: 14px; margin: 0; }
.caption button { padding: 5px 0; font-size: 13px; }
.estimate { color: var(--muted); }
.estimate strong { color: var(--text); font-size: 29px; letter-spacing: -.04em; }
.estimate small { display: block; font-size: 13px; }
.estimate button { font-size: 14px; padding-inline: 12px; }
.estimate button[aria-pressed=true] { background: var(--surface); color: var(--recorded); }
@media (max-width: 380px) {
  .rep-targets { gap: 4px; }
  .rep-targets small { font-size: 11px; }
  .working-weight { padding-inline: 9px; }
  .estimate strong { font-size: 24px; }
  .estimate button { padding-inline: 8px; }
  .caption h3 { font-size: 13px; }
}
</style>
