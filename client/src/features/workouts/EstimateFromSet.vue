<script setup lang="ts">
import { computed, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import ReserveChoices from './ReserveChoices.vue';
import SelectMenu from '../../shared/components/SelectMenu.vue';
import { maxSetGrams } from '../training/training';
import { formatWeight, parseWeightGrams, unitSystem, weightInput, weightUnit } from '../settings/units';
import { barOptions, defaultEquipment, defaultReserve, estimateMax, estimateWeight, formatEstimatedMax,
  type ReferenceSet, type StartingWeights, type WorkoutEstimate } from './weightSuggestion';

const props = defineProps<{ weights: StartingWeights }>();
const emit = defineEmits<{ apply: [estimate?: WorkoutEstimate]; close: [] }>();
const sheet = useTemplateRef<HTMLDialogElement>('sheet');
const previous = props.weights.temporary;
const equipment = previous ?? defaultEquipment(unitSystem.value, props.weights.barbell);
const system = equipment.stepSystem;
const bar = ref(equipment.bar ?? barOptions(system)[0].value);
const step = ref(String(equipment.step));
const initialWeight = previous ? weightInput(previous.source.grams) : '';
const weight = ref(initialWeight);
const reps = ref(previous ? String(previous.source.reps) : '');
const left = ref(previous?.left ?? defaultReserve);
const source = computed<ReferenceSet>(() => {
  if (previous && weight.value === initialWeight && reps.value === String(previous.source.reps)) return previous.source;
  return { origin: 'manual', grams: parseWeightGrams(weight.value), reps: /^\d+$/.test(reps.value) ? Number(reps.value) : 0 };
});
const maximum = computed(() => estimateMax(props.weights.target.model, source.value, left.value));
const result = computed(() => {
  const { target, reserve, reps: count, barbell } = props.weights;
  const maxGrams = maximum.value;
  if (!(source.value.grams > 0 && source.value.grams <= maxSetGrams)) return 'Enter the weight from a previous working set.';
  if (source.value.reps < 5 || source.value.reps > 20) return 'Use a set of 5–20 reps for this estimate.';
  if (!maxGrams) return target.model === 'leg' && source.value.reps + left.value < 9
    ? 'Leg press estimates need at least 9 reps including reserve.' : 'This set is outside the estimate range.';
  const stepGrams = parseWeightGrams(step.value, system);
  if (!(stepGrams > 0 && stepGrams < maxGrams)) return 'Enter a positive weight step smaller than the estimated max.';
  const session: WorkoutEstimate = { source: source.value, left: left.value, bar: barbell ? bar.value : undefined,
    step: Number(step.value.replace(',', '.')), stepSystem: system };
  const preview = estimateWeight(target.model, count, { ...session, maxGrams, reserve });
  if (!preview && !(target.model === 'leg' && count + reserve < 9)) return 'No close weight is available with this step.';
  return { session, preview };
});
function close() { sheet.value?.close(); }
function apply() {
  if (typeof result.value === 'string') return;
  emit('apply', result.value.session);
  close();
}
watch([unitSystem, () => props.weights.exercise.id, () => props.weights.target.range?.join('-')], close);
onMounted(() => sheet.value?.showModal());
onDeactivated(close);
</script>

<template>
  <dialog ref="sheet" class="sheet from-set" aria-labelledby="from-set-title" @close="emit('close')" @keydown.enter.stop>
    <header>
      <h3 id="from-set-title">Estimate your 1RM</h3>
      <button type="button" class="quiet" aria-label="Close" @click="close">×</button>
    </header>
    <p>{{ weights.exercise.name }} · {{ source.origin === 'first' ? 'Set 1' : 'Previous set' }}</p>
    <div class="fields">
      <label>Weight in {{ weightUnit }}<input v-model="weight" inputmode="decimal" maxlength="8"></label>
      <label>Reps<input v-model="reps" inputmode="numeric" maxlength="4"></label>
    </div>
    <strong>How many more reps could you have done?</strong>
    <ReserveChoices v-model="left" />
    <div class="maximum"><span>Estimated 1RM</span><strong aria-live="polite">{{ maximum ? '≈ ' + formatEstimatedMax(maximum) : '–' }}</strong></div>
    <div class="fields">
      <label v-if="weights.barbell">Bar weight<SelectMenu v-model="bar" label="Bar weight" :options="barOptions(system)" /></label>
      <label>Weight step ({{ system === 'metric' ? 'kg' : 'lb' }})<input v-model="step" inputmode="decimal" maxlength="8"></label>
    </div>
    <div class="preview" aria-live="polite">
      <template v-if="typeof result === 'string'">{{ result }}</template>
      <template v-else-if="result.preview">
        <strong>{{ formatWeight(result.preview.rounded) }}</strong> for {{ weights.reps }} reps · {{ weights.reserve }} in reserve
      </template>
      <template v-else>Choose a target with at least 9 reps including reserve after applying.</template>
    </div>
    <p>This estimate uses group averages. It won’t be saved as a tested max.</p>
    <button type="button" :disabled="typeof result === 'string'" @click="apply">Use for this workout</button>
    <button v-if="previous" type="button" class="quiet" @click="emit('apply'); close()">Stop using this estimate</button>
  </dialog>
</template>

<style scoped>
.from-set[open] { display: grid; gap: 12px; font-size: 14px; overflow-wrap: anywhere; }
header, .maximum { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
h3, .maximum strong { font-size: 20px; letter-spacing: -.025em; margin: 0; }
header button { font-size: 23px; min-width: 44px; }
.from-set > button { margin: 0; }
.fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
label { display: grid; gap: 5px; min-width: 0; }
input, .select-field { font-size: 16px; }
p, .maximum span { color: var(--muted); line-height: 1.4; }
.preview { background: var(--notice-bg); color: var(--accent); padding: 12px; border-radius: 12px; }
</style>
