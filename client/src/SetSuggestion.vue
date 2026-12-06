<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import WeightDetails from './WeightDetails.vue';
import { displayLocale } from './format';
import type { SetDraft, TrainingSet } from './training';
import { convertWeightInput, formatWeight, parseWeightGrams, weightInput, weightUnit, type UnitSystem } from './units';
import type { SaveWeightProfile, StartingWeights } from './weightSuggestion';

const props = defineProps<{
  set: SetDraft;
  first: boolean;
  previous?: TrainingSet;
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
const choices = computed(() => {
  const list: Choice[] = [];
  const match = props.weights.match;
  if (!props.first) {
    if (props.previous?.grams) list.push({ label: 'Previous set', grams: props.previous.grams,
      caption: props.previous.reps + ' reps', system: 'metric' });
  } else {
    if (match) list.push({ label: 'Last match', caption: match.set.reps + ' reps · ' + shortDate.format(match.time),
      grams: match.set.grams, system: 'metric' });
    if (estimate.value) list.push(estimate.value);
  }
  return list;
});
const details = ref<'view' | 'edit'>();
const replacement = useTemplateRef<HTMLDialogElement>('replacement');
const pending = ref<Choice>();
const picked = ref('');
const sameWeight = (choice: Choice) => parseWeightGrams(props.set.weight, props.set.weightSystem) === Math.round(choice.grams);
const selected = computed(() => {
  const matching = choices.value.filter(sameWeight);
  return matching.length === 1 ? matching[0] : matching.find(c => c.label === picked.value);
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
  <div v-if="choices.length || !set.warmup && weights.canEstimate && (first || weights.profile)" class="set-suggestion" @keydown.enter.stop>
    <template v-if="choices.length">
      <strong v-if="first">Choose a starting weight</strong>
      <div class="weight-choices">
        <button v-for="choice in choices" :key="choice.label" type="button" class="weight-choice"
          :class="{ previous: !first }" :aria-pressed="choice === selected"
          :aria-label="'Use ' + formatWeight(choice.grams) + ' · ' + choice.label"
          :aria-description="choice.caption" @click="choose(choice)">
          <span>{{ choice.label }}</span>
          <strong>{{ formatWeight(choice.grams) }}</strong>
          <small>{{ choice.caption }}</small>
          <span aria-hidden="true">{{ choice === selected ? '✓' : '+' }}</span>
        </button>
      </div>
    </template>
    <button v-if="!set.warmup && weights.profile && weights.canEstimate" type="button" class="quiet weight-info"
      aria-haspopup="dialog" @click="details = 'view'">
      <span>{{ estimate ? '1RM · ' + formatWeight(weights.profile.maxGrams) : 'Estimate unavailable' }}</span>
      Calculation ›
    </button>
    <div v-else-if="first" class="profile-actions">
      <button v-if="weights.canEstimate" type="button" class="quiet" aria-haspopup="dialog" @click="details = 'edit'">＋ Add one-rep max</button>
      <button v-if="weights.match" type="button" class="quiet" aria-haspopup="dialog" @click="details = 'view'">Details ›</button>
    </div>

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
.set-suggestion { margin-bottom: 10px; }
.weight-choices { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; margin-top: 7px; }
.weight-choice { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: center; gap: 3px 4px; text-align: left;
  color: var(--accent); background: var(--surface); border: 1px solid var(--field-border); border-radius: 14px;
  padding: 10px clamp(10px, 3vw, 15px); font-size: 14px; font-variant-numeric: tabular-nums; }
.weight-choice[aria-pressed="true"], .weight-choice:hover { background: var(--notice-bg); border-color: var(--accent); }
.weight-choice[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--accent); }
.weight-choice strong { grid-area: 2 / 1 / 3 / -1; color: var(--text); font-size: clamp(19px, 5.5vw, 24px); letter-spacing: -.035em; }
.weight-choice small { grid-column: 1 / -1; color: var(--muted); font-size: 13px; font-weight: 500; }
.weight-choice span:last-child { grid-area: 1 / 2; }
.weight-choice.previous { grid-template-columns: 1fr auto auto; align-items: center; }
.previous strong { grid-area: 1 / 2 / 3 / 3; }
.previous small { grid-column: 1; }
.previous span:last-child { grid-area: 1 / 3 / 3 / 4; margin-left: 6px; }
.weight-info.quiet { display: flex; justify-content: space-between; align-items: center; gap: 6px; width: 100%; padding-inline: 2px; font-size: 14px; }
.weight-info span { color: var(--muted); font-size: 13px; font-weight: 500; text-align: left; }
.profile-actions { display: flex; flex-wrap: wrap; justify-content: space-between; }
.profile-actions .quiet { padding-inline: 2px; font-size: 14px; }
</style>
