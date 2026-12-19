<script setup lang="ts">
import { computed, onDeactivated, onMounted, ref, useTemplateRef, watch } from 'vue';
import ConfirmDelete from '../../shared/components/ConfirmDelete.vue';
import SelectMenu from '../../shared/components/SelectMenu.vue';
import { dateTime, displayLocale } from '../../shared/utilities/format';
import { maxSetGrams } from '../training/training';
import { formatWeight, fromDisplayWeight, parseWeightGrams, unitSystem, weightInput, weightUnit } from '../settings/units';
import { barOptions, defaultReserve, estimateWeight, reserveOptions, type SaveWeightProfile, type StartingWeights, type WeightProfile } from './weightSuggestion';

const props = defineProps<{ weights: StartingWeights; saveProfile: SaveWeightProfile; startEditing?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const sheet = useTemplateRef<HTMLDialogElement>('sheet');
const editing = ref(false);
const saving = ref(false);
const error = ref('');
const draft = ref({ maximum: '', testedOn: '', reps: '', reserve: defaultReserve, step: '', bar: 0 });
const dateLabel = (day: string) => new Date(day + 'T12:00').toLocaleDateString(displayLocale, { dateStyle: 'medium' });
const modelLabel = { bench: 'Bench press (Fig. 3)', leg: 'Leg press (Fig. 4)', general: 'General average across exercises (Fig. 2)' };
const problem = computed(() => {
  const { profile, latestDate, reps, target } = props.weights;
  if (profile && profile.testedOn > latestDate) return 'Your saved maximum is dated after this workout.';
  if (reps < 5 || reps > 20) return 'Estimates cover targets of 5–20 reps.';
  if (target.model === 'leg' && reps + props.weights.reserve < 9)
    return 'Leg press estimates need at least 9 reps including reserve.';
  return 'No close weight is available. Check the weight step or enter a weight yourself.';
});
const savedStep = computed(() => {
  const { profile } = props.weights;
  return profile ? weightInput(fromDisplayWeight(profile.step, profile.stepSystem) * 1000)
    : unitSystem.value === 'metric' ? '2.5' : '5';
});
function edit() {
  const { profile, latestDate, reps } = props.weights;
  draft.value = { maximum: profile ? weightInput(profile.maxGrams) : '', testedOn: profile?.testedOn ?? latestDate,
    reps: String(reps), reserve: props.weights.reserve, step: savedStep.value,
    bar: profile?.bar ?? barOptions(profile?.stepSystem ?? unitSystem.value)[0].value };
  error.value = '';
  editing.value = true;
}
const equipmentSystem = computed(() => draft.value.step === savedStep.value && props.weights.profile
  ? props.weights.profile.stepSystem : unitSystem.value);
watch(equipmentSystem, system => {
  const saved = props.weights.profile;
  draft.value.bar = saved?.stepSystem === system && saved.bar ? saved.bar : barOptions(system)[0].value;
});
const preview = computed(() => {
  const { target, latestDate, profile } = props.weights;
  const d = draft.value;
  const maxGrams = parseWeightGrams(d.maximum);
  const stepGrams = parseWeightGrams(d.step);
  const n = Number(d.reps);
  const range = target.range;
  if (!(maxGrams > 0 && maxGrams <= maxSetGrams)) return 'Enter a known maximum up to ' + formatWeight(maxSetGrams) + '.';
  if (!d.testedOn || d.testedOn > latestDate) return 'Choose a date on or before ' + dateLabel(latestDate) + '.';
  if (!/^\d+$/.test(d.reps) || n < 5 || n > 20) return 'Estimates cover targets of 5–20 reps.';
  if (range && (n < range[0] || n > range[1])) return 'Choose a rep target within the plan range.';
  if (target.model === 'leg' && n + d.reserve < 9) return 'Leg press estimates need at least 9 reps including reserve.';
  if (!(stepGrams > 0 && stepGrams < maxGrams)) return 'Enter a positive weight step smaller than your maximum.';
  const unchanged = d.step === savedStep.value ? profile : undefined;
  const next: WeightProfile = { maxGrams, testedOn: d.testedOn, reps: n, reserve: d.reserve, rangeKey: range?.join('-') ?? '',
    step: unchanged?.step ?? Number(d.step.replace(',', '.')), stepSystem: equipmentSystem.value,
    bar: props.weights.barbell ? d.bar : undefined };
  const estimate = estimateWeight(target.model, n, next);
  return estimate ? { profile: next, estimate } : 'No close weight is available with this step.';
});
async function persist(profile?: WeightProfile) {
  if (saving.value) return;
  saving.value = true;
  try {
    if (await props.saveProfile(props.weights.exercise.id, profile)) close();
    else error.value = 'Could not save changes on this device.';
  } finally {
    saving.value = false;
  }
}
function save() {
  if (typeof preview.value === 'string') error.value = preview.value;
  else void persist(preview.value.profile);
}
function close() { sheet.value?.close(); }
watch([unitSystem, () => props.weights.exercise.id, () => props.weights.target.range?.join('-')], close);
watch(editing, () => { if (sheet.value) sheet.value.scrollTop = 0; });
onMounted(() => {
  if (props.startEditing) edit();
  sheet.value?.showModal();
});
onDeactivated(close);
</script>

<template>
  <dialog ref="sheet" class="sheet weight-details" aria-labelledby="weight-details-title"
    @close="emit('close')" @keydown.enter.stop>
    <div class="detail-heading">
      <h3 id="weight-details-title">{{ editing ? 'One-rep max and target' : 'Working set weight' }}</h3>
      <button type="button" class="quiet" aria-label="Close" @click="close">×</button>
    </div>
    <strong>{{ weights.exercise.name }}</strong>
    <template v-if="editing">
      <p>Use a known maximum for one clean rep on the same equipment. No max test is needed.</p>
      <div class="suggestion-fields" @input="error = ''" @keydown.enter.prevent="save">
        <label>One-rep max ({{ weightUnit }})<input v-model="draft.maximum" inputmode="decimal" maxlength="8"></label>
        <label>Weight step ({{ weightUnit }})<input v-model="draft.step" inputmode="decimal" maxlength="8"></label>
        <label class="max-date">Date of max<input v-model="draft.testedOn" type="date" :max="weights.latestDate"></label>
        <label>Rep target<input v-model="draft.reps" inputmode="numeric" maxlength="4"
          :readonly="!!weights.target.range && weights.target.range[0] === weights.target.range[1]"></label>
        <label>Reserve<SelectMenu v-model="draft.reserve" label="Reserve" :options="reserveOptions"
          @update:model-value="error = ''" /></label>
        <label v-if="weights.barbell" class="max-date">Bar weight<SelectMenu v-model="draft.bar" label="Bar weight"
          :options="barOptions(equipmentSystem)" /></label>
      </div>
      <p>Reserve means how many more clean reps you could do. It starts at 0 for each new set.</p>
      <output v-if="typeof preview !== 'string'" class="estimate-result">Estimate · {{ formatWeight(preview.estimate.rounded) }}</output>
      <p v-if="error" role="alert" class="notice error">{{ error }}</p>
      <button type="button" :disabled="saving" @click="save">Save estimate</button>
      <div class="edit-actions">
        <button type="button" class="quiet" @click="startEditing ? close() : editing = false">Cancel</button>
        <ConfirmDelete v-if="weights.profile" label="Remove max" question="Remove this maximum and its estimate settings?"
          :disabled="saving" @confirm="persist()" />
      </div>
    </template>
    <template v-else>
      <p v-if="weights.match">Last match · {{ formatWeight(weights.match.set.grams) }} × {{ weights.match.set.reps }} reps
        · {{ dateTime.format(weights.match.time) }}</p>
      <template v-if="weights.estimate && weights.profile">
        <div class="estimate-result">Estimate for {{ weights.reps }} reps
          <strong>{{ formatWeight(weights.estimate.rounded) }}</strong>
        </div>
        <dl>
          <div><dt>One-rep max (1RM)<small>{{ dateLabel(weights.profile.testedOn) }}</small></dt><dd>{{ formatWeight(weights.profile.maxGrams) }}</dd></div>
          <div><dt>Target + reserve</dt><dd>{{ weights.reps }} + {{ weights.profile.reserve }} reps</dd></div>
          <div><dt>Before rounding</dt><dd>{{ weights.estimate.percent }}% · {{ formatWeight(weights.estimate.raw) }}</dd></div>
          <div><dt>Weight step</dt><dd>{{ formatWeight(weights.estimate.stepGrams) }}</dd></div>
        </dl>
        <p>This estimate uses group averages. Adjust to how the weight feels today.</p>
        <p>{{ modelLabel[weights.target.model] }} · <a href="https://link.springer.com/article/10.1007/s40279-023-01937-7"
          target="_blank" rel="noopener noreferrer">Nuzzo et al.</a></p>
      </template>
      <p v-else-if="weights.profile">{{ problem }}</p>
      <p v-else-if="weights.match">Use this only with comparable equipment and technique.</p>
      <p v-else>You can enter your own weight without a one-rep max.</p>
      <slot :close="close" />
      <button v-if="weights.canEstimate" type="button" class="quiet" @click="edit">{{ weights.profile ? 'Edit estimate' : 'Use a known max' }}</button>
    </template>
  </dialog>
</template>

<style scoped>
.weight-details[open] { display: grid; gap: 12px; overflow-wrap: anywhere; font-size: 15px; font-variant-numeric: tabular-nums; }
.weight-details > button, .weight-details .notice, .weight-details :slotted(button) { margin: 0; }
.detail-heading, .edit-actions, dl > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.detail-heading h3 { margin: 0; font-size: 21px; letter-spacing: -.03em; }
.detail-heading button { min-width: 44px; font-size: 24px; }
.weight-details p:not(.error), dt { font-size: 14px; line-height: 1.4; color: var(--muted); }
.weight-details a { color: var(--accent); }
.estimate-result { display: grid; padding: 12px 15px; color: var(--accent); background: var(--notice-bg); border-radius: 12px; font-weight: 650; }
.estimate-result strong { font-size: 30px; letter-spacing: -.04em; }
dl, dd { margin: 0; }
dd { font-weight: 680; text-align: right; }
dt small { display: block; }
dl > div { min-height: 40px; padding: 6px 0; flex-wrap: wrap; }
dl > div + div { border-top: 1px solid var(--border); }
.suggestion-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.suggestion-fields label { display: grid; gap: 5px; align-content: end; min-width: 0; }
.suggestion-fields input, .suggestion-fields .select-field { font-size: 16px; }
.max-date { grid-column: 1 / -1; }
.edit-actions { flex-wrap: wrap; }
</style>
