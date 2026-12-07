<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import WeightDetails from './WeightDetails.vue';
import { displayLocale } from './format';
import type { SetDraft } from './training';
import { convertWeightInput, formatWeight, parseWeightGrams, weightInput, weightUnit, type UnitSystem } from './units';
import type { SaveWeightProfile, StartingWeights } from './weightSuggestion';

const props = defineProps<{
  set: SetDraft;
  first: boolean;
  weights: StartingWeights;
  saveProfile: SaveWeightProfile;
}>();
const emit = defineEmits<{ applied: [] }>();
type Choice = { label: string; caption: string; grams: number; system: UnitSystem };
const shortDate = new Intl.DateTimeFormat(displayLocale, { day: 'numeric', month: 'short' });
const estimate = computed<Choice | undefined>(() => {
  const { estimate, profile, reps } = props.weights;
  if (estimate && profile) return { label: 'Estimate', caption: 'For ' + reps + ' reps',
    grams: estimate.rounded, system: profile.stepSystem };
});
const match = computed<Choice | undefined>(() => {
  const m = props.weights.match;
  return m && { label: 'Last match', caption: m.set.reps + ' reps · ' + shortDate.format(m.time),
    grams: m.set.grams, system: 'metric' };
});
const expanded = ref(false);
const details = ref<'view' | 'edit'>();
const replacement = useTemplateRef<HTMLDialogElement>('replacement');
const pending = ref<Choice>();
const picked = ref('');
const sameWeight = (choice: Choice) => parseWeightGrams(props.set.weight, props.set.weightSystem) === Math.round(choice.grams);
const selected = computed(() => {
  const matches = [estimate.value, match.value].filter(choice => choice && sameWeight(choice));
  return matches.length === 1 ? matches[0] : matches.find(choice => choice?.label === picked.value);
});

function apply(choice: Choice) {
  replacement.value?.close();
  // Preserve the recorded grams or the exact increment on the original equipment.
  props.set.weightSystem = choice.system;
  props.set.weight = weightInput(choice.grams, choice.system);
  picked.value = choice.label;
  emit('applied');
}

function choose(choice: Choice) {
  if (props.set.weight && !sameWeight(choice)) {
    pending.value = choice;
    replacement.value?.showModal();
  } else apply(choice);
}
</script>

<template>
  <div v-if="estimate || first && (match || weights.canEstimate)" class="set-suggestion" @keydown.enter.stop>
    <button v-if="estimate && !first" type="button" class="quiet disclosure" :aria-expanded="expanded" @click="expanded = !expanded">
      Estimate · {{ formatWeight(estimate.grams) }} for {{ weights.reps }} reps
    </button>
    <section v-if="estimate && (first || expanded)" class="working-weight" aria-label="Estimated working weight">
      <h3>Estimated working weight</h3>
      <div>
        <span><strong>{{ formatWeight(estimate.grams) }}</strong> for {{ weights.reps }} reps</span>
        <button type="button" :aria-label="'Use ' + formatWeight(estimate.grams) + ' · Estimate'"
          :aria-pressed="selected === estimate" @click="choose(estimate)">Use</button>
      </div>
      <button type="button" class="quiet" aria-haspopup="dialog" @click="details = 'view'">
        One-rep max · {{ formatWeight(weights.profile!.maxGrams) }} <span aria-hidden="true">›</span>
      </button>
    </section>
    <button v-if="first && match" class="quiet last-match" type="button" :aria-label="'Use ' + formatWeight(match.grams) + ' · Last match'"
      :aria-pressed="selected === match" :aria-description="match.caption" @click="choose(match)">
      <span>Last match · {{ match.caption }}</span><strong>Use {{ formatWeight(match.grams) }}</strong>
    </button>
    <button v-if="first && !estimate && weights.canEstimate" class="quiet" type="button" aria-haspopup="dialog"
      @click="details = weights.profile ? 'view' : 'edit'">
      {{ weights.profile ? 'Estimate unavailable ›' : '＋ Add one-rep max' }}
    </button>

    <WeightDetails v-if="details" :weights="weights" :save-profile="saveProfile" :start-editing="details === 'edit'"
      @close="details = undefined" v-slot="{ close }">
      <button v-if="estimate && !sameWeight(estimate)" type="button" @click="close(); choose(estimate)">Use {{ formatWeight(estimate.grams) }}</button>
      <button v-else type="button" @click="close">Back to set</button>
    </WeightDetails>
    <dialog ref="replacement" class="sheet" aria-labelledby="replace-weight-title">
      <h3 id="replace-weight-title">Replace weight?</h3>
      <p>This set already has {{ convertWeightInput(set.weight, set.weightSystem) }} {{ weightUnit }}. Reps will stay unchanged.</p>
      <button v-if="pending" type="button" @click="apply(pending)">Replace with {{ formatWeight(pending.grams) }}</button>
      <button type="button" class="quiet" autofocus @click="replacement?.close()">Keep weight</button>
    </dialog>
  </div>
</template>

<style scoped>
.set-suggestion { display: grid; min-width: 0; font-size: 14px; }
button.quiet { justify-self: start; padding-inline: 2px; font-size: 14px; }
.working-weight { border-radius: 12px; background: var(--notice-bg); padding: 12px 12px 0; color: var(--accent); }
.working-weight h3 { font-size: 14px; margin: 0; }
.working-weight > div, .last-match { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 5px; width: 100%; }
.working-weight strong { color: var(--text); font-size: 21px; letter-spacing: -.025em; }
.working-weight div button { background: var(--surface); color: var(--accent); min-width: 56px; }
.working-weight button.quiet, .last-match span { font-size: 13px; font-weight: 550; }
</style>
