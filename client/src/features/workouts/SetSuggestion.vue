<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import EstimateFromSet from './EstimateFromSet.vue';
import FeatureTip from '../tutorial/FeatureTip.vue';
import ReserveChoices from './ReserveChoices.vue';
import WeightDetails from './WeightDetails.vue';
import WorkingWeight from './WorkingWeight.vue';
import { displayLocale } from '../../shared/utilities/format';
import type { SetDraft } from '../training/training';
import { convertWeightInput, formatWeight, parseWeightGrams, unitSystem, weightInput, weightUnit, type UnitSystem } from '../settings/units';
import { defaultEquipment, defaultReserve, estimateMax, formatEstimatedMax, reserveOptions,
  type SaveWeightProfile, type StartingWeights, type WorkoutEstimate } from './weightSuggestion';

const props = defineProps<{
  set: SetDraft;
  workingSets: number;
  weights: StartingWeights;
  saveProfile: SaveWeightProfile;
}>();
const emit = defineEmits<{ applied: []; expanded: [] }>();
const first = computed(() => props.workingSets === 0);
type Choice = { label: string; caption: string; grams: number; system: UnitSystem };
const shortDate = new Intl.DateTimeFormat(displayLocale, { day: 'numeric', month: 'short' });
const estimate = computed<Choice | undefined>(() => {
  const { estimate, load, reps } = props.weights;
  if (estimate && load) return { label: 'Estimate', caption: 'For ' + reps + ' reps',
    grams: estimate.rounded, system: load.stepSystem };
});
const match = computed<Choice | undefined>(() => {
  if (!first.value || props.weights.temporary) return;
  const m = props.weights.match;
  return m && { label: 'Last match', caption: m.set.reps + ' reps · ' + shortDate.format(m.time),
    grams: m.set.grams, system: 'metric' };
});
const expanded = ref(false);
const details = ref<'view' | 'edit' | 'estimate'>();
const left = ref(defaultReserve);
const source = computed(() => props.weights.source);
const optional = computed(() => !props.weights.profile && !props.weights.temporary && props.weights.canEstimate);
const eligible = computed(() => {
  const set = source.value;
  return set && reserveOptions.some(({ value }) => estimateMax(props.weights.target.model, set, value));
});
const maximum = computed(() => source.value && estimateMax(props.weights.target.model, source.value, left.value));
const revisiting = ref(false);
const asking = computed(() => eligible.value && (revisiting.value ||
  !props.weights.exercise.suggestion?.skipped && props.workingSets <= 1));
const belowInputs = computed(() => optional.value && !asking.value && !match.value);
watch(expanded, open => { if (open) emit('expanded'); });
watch([() => source.value?.grams, () => source.value?.reps, () => source.value?.time], () => { left.value = defaultReserve; });

function skip() {
  const exercise = props.weights.exercise;
  exercise.suggestion = { skipped: true };
  left.value = defaultReserve;
  revisiting.value = false;
}

function setEstimate(estimate?: WorkoutEstimate) {
  const exercise = props.weights.exercise;
  exercise.suggestion = estimate ? { ...exercise.suggestion, estimate } : undefined;
  expanded.value = !!estimate;
  left.value = defaultReserve;
  revisiting.value = false;
}

function useReference() {
  if (source.value && maximum.value) setEstimate({ source: source.value, left: left.value,
    ...defaultEquipment(unitSystem.value, props.weights.barbell) });
}

const saveKnown: SaveWeightProfile = async (id, profile) => {
  const exercise = props.weights.exercise;
  if (!await props.saveProfile(id, profile && { ...profile, reserve: defaultReserve })) return false;
  exercise.suggestion = profile?.reserve ? { reserve: profile.reserve } : undefined;
  return true;
};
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
  <div v-if="match || weights.canEstimate && (first || weights.load || optional)" class="set-suggestion"
    :class="{ 'after-entry': belowInputs }" @keydown.enter.stop>
    <button v-if="weights.load && !first" type="button" class="quiet disclosure" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? 'Hide estimate' : estimate ? 'Estimate · ' + formatWeight(estimate.grams) + ' for ' + weights.reps + ' reps' : 'Adjust estimate' }}
    </button>
    <WorkingWeight v-if="weights.canEstimate && weights.load && (first || expanded)" :weights="weights"
      :selected="!!estimate && selected === estimate" @use="estimate && choose(estimate)"
      @details="details = weights.temporary ? 'estimate' : 'view'" />
    <button v-if="match" class="quiet last-match" type="button" :aria-label="'Use ' + formatWeight(match.grams) + ' · Last match'"
      :aria-pressed="selected === match" :aria-description="match.caption" @click="choose(match)">
      <span>Last match<small>{{ match.caption }}</small></span><strong>{{ selected === match ? 'In set' : 'Use ' + formatWeight(match.grams) }}</strong>
    </button>
    <FeatureTip v-if="match || estimate && (first || expanded)" feature="weight">
      You can use a suggested weight and still change it before logging the set.
    </FeatureTip>
    <button v-if="first && weights.profile && !weights.load && weights.canEstimate" class="quiet" type="button"
      aria-haspopup="dialog" @click="details = 'view'">Estimate unavailable ›</button>

    <template v-if="optional">
      <section v-if="asking && source" class="prompt-max" aria-label="Estimate your 1RM">
        <div class="prompt-title"><h3>Estimate your 1RM</h3><button type="button" class="quiet" @click="skip">Skip</button></div>
        <FeatureTip v-if="!match" feature="maximum">Your one-rep max is the most you could lift once. Use a set to estimate it or tap Skip.</FeatureTip>
        <p v-if="first && !match && source.time">Previous set · {{ shortDate.format(source.time) }} · {{ formatWeight(source.grams) }} × {{ source.reps }} reps</p>
        <p>How many more reps could you have done in {{ first ? 'that set' : 'set 1' }}?</p>
        <ReserveChoices v-model="left" optional @skip="skip" />
        <div v-if="maximum" class="max-result" aria-live="polite">
          <div>Estimated 1RM<small>{{ formatWeight(source.grams) }} × {{ source.reps }} · {{ left }} in reserve</small></div>
          <strong>≈ {{ formatEstimatedMax(maximum) }}</strong>
        </div>
        <p v-else-if="weights.target.model === 'leg' && source.reps + left < 9">Leg press estimates need at least 9 reps including reserve.</p>
        <p v-else>This set is outside the estimate range.</p>
        <button v-if="maximum" type="button" @click="useReference">Use for this workout</button>
      </section>
      <button v-else-if="eligible" type="button" class="quiet" @click="revisiting = true">
        Estimate 1RM from {{ !first ? 'set 1' : match ? 'last match' : 'previous set' }}
      </button>
      <section v-else-if="first && !match" class="no-max">
        <div class="prompt-title"><h3>One-rep max (1RM)</h3><small>Optional</small></div>
        <p>After your first working set, you can estimate your 1RM or keep training without one.</p>
        <button type="button" class="quiet" aria-haspopup="dialog" @click="details = 'estimate'">Estimate from a previous set ›</button>
      </section>
      <button v-else type="button" class="quiet" aria-haspopup="dialog" @click="details = 'estimate'">Estimate 1RM from another set ›</button>
      <button v-if="first" class="quiet add-max" type="button" aria-haspopup="dialog" @click="details = 'edit'">＋ Add one-rep max</button>
    </template>

    <EstimateFromSet v-if="details === 'estimate'" :weights="weights" @apply="setEstimate" @close="details = undefined" />
    <WeightDetails v-else-if="details" :weights="weights" :save-profile="saveKnown" :start-editing="details === 'edit'"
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
.set-suggestion { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; font-size: 14px; }
.after-entry { order: 1; }
button.quiet { justify-self: start; padding-inline: 2px; font-size: 14px; }
.last-match, .prompt-title, .max-result { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 5px; width: 100%; }
.last-match { text-align: left; padding-block: 9px; }
.last-match span { color: var(--text); }
.last-match small { display: block; font-size: 13px; font-weight: 500; }
.last-match strong { padding: 8px 10px; background: var(--notice-bg); border-radius: 9px; }
.last-match[aria-pressed=true] strong { color: var(--recorded); }
.prompt-max, .no-max { padding: 4px 12px 12px; background: var(--notice-bg); border-radius: 12px; }
.no-max { padding-block: 13px 3px; }
.no-max .prompt-title { margin-bottom: 8px; }
h3 { font-size: 16px; margin: 0; letter-spacing: -.02em; }
.prompt-title button { min-width: 44px; }
p, small { color: var(--muted); line-height: 1.4; }
.prompt-max p { margin-bottom: 10px; text-wrap: balance; }
.max-result { border-top: 1px solid var(--border); margin: 12px 0; padding-top: 12px; }
.max-result strong { font-size: 23px; letter-spacing: -.035em; }
.max-result small { display: block; font-size: 13px; }
.prompt-max > button { width: 100%; }
@media (max-width: 380px) {
  .prompt-max { padding-inline: 6px; }
}
</style>
