<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ConfirmDelete from './ConfirmDelete.vue';
import { dateTime, displayLocale } from './format';
import { maxSetGrams, type SetDraft, type TrainingSet } from './training';
import { localToday } from './trainingPlans';
import { formatWeight, fromDisplayWeight, parseWeightGrams, unitSystem, weightInput, weightUnit } from './units';
import { estimateWeight, targetReps, type WeightProfile, type WeightTarget } from './weightSuggestion';

const props = defineProps<{
  exerciseId: string;
  set: SetDraft;
  first: boolean;
  previous?: TrainingSet;
  match?: { set: TrainingSet; time: number };
  target: WeightTarget;
  profile?: WeightProfile;
  workoutDate?: string;
  saveProfile: (id: string, profile?: WeightProfile) => Promise<boolean>;
}>();

const panel = ref<'closed' | 'why' | 'edit'>('closed');
const preferEstimate = ref(false);
const match = computed(() => preferEstimate.value ? undefined : props.match);
const reps = computed(() => targetReps(props.target.range, props.profile));
const canEstimate = computed(() => !props.target.range ||
  props.target.range[0] <= 20 && props.target.range[1] >= (props.target.model === 'leg' ? 6 : 5));
const latestDate = computed(() => props.workoutDate && props.workoutDate < localToday() ? props.workoutDate : localToday());
const estimate = computed(() => props.first && props.profile && props.profile.testedOn <= latestDate.value
  ? estimateWeight(props.target.model, reps.value, props.profile) : undefined);
const modelLabel = { bench: 'Bench press (Fig. 3)', leg: 'Leg press (Fig. 4)', general: 'General average across exercises (Fig. 2)' };
const suggested = computed(() => props.first ? match.value?.set.grams ?? estimate.value?.rounded : props.previous?.grams);
const dateLabel = (day: string) => new Date(day + 'T12:00').toLocaleDateString(displayLocale, { dateStyle: 'medium' });
const problem = computed(() => {
  if (props.profile && props.profile.testedOn > latestDate.value) return 'Your saved maximum is dated after this workout.';
  if (reps.value < 5 || reps.value > 20) return 'Estimates cover targets of 5–20 reps.';
  if (props.target.model === 'leg' && reps.value + (props.profile?.reserve ?? 2) < 9)
    return 'Leg press estimates need at least 9 reps including reserve.';
  return 'No close weight is available. Check the weight step or enter a weight yourself.';
});

function apply() {
  const grams = suggested.value;
  if (!grams || props.set.weight !== '') return;
  // Keep recorded weights exact, even when the display unit changes.
  const system = props.first && !match.value && props.profile ? props.profile.stepSystem : 'metric';
  props.set.weightSystem = system;
  props.set.weight = weightInput(grams, system);
  panel.value = 'closed';
}

const draft = ref({ maximum: '', testedOn: '', reps: '', reserve: 2, step: '' });
const error = ref('');
const savedStep = computed(() => props.profile
  ? weightInput(fromDisplayWeight(props.profile.step, props.profile.stepSystem) * 1000)
  : unitSystem.value === 'metric' ? '2.5' : '5');
function edit() {
  const profile = props.profile;
  draft.value = { maximum: profile ? weightInput(profile.maxGrams) : '', testedOn: profile?.testedOn ?? latestDate.value,
    reps: String(reps.value), reserve: profile?.reserve ?? 2, step: savedStep.value };
  error.value = '';
  panel.value = 'edit';
}
watch([unitSystem, () => props.target.range?.join('-')], () => { panel.value = 'closed'; });

async function persist(profile?: WeightProfile) {
  if (!await props.saveProfile(props.exerciseId, profile)) {
    error.value = 'Could not save changes on this device.';
    return;
  }
  preferEstimate.value = !!profile;
  panel.value = 'closed';
}

async function save() {
  const d = draft.value;
  const maxGrams = parseWeightGrams(d.maximum);
  const stepGrams = parseWeightGrams(d.step);
  const n = Number(d.reps);
  const range = props.target.range;
  if (!(maxGrams > 0 && maxGrams <= maxSetGrams)) error.value = 'Enter a known maximum up to ' + formatWeight(maxSetGrams) + '.';
  else if (!d.testedOn || d.testedOn > latestDate.value) error.value = 'Choose a date on or before ' + dateLabel(latestDate.value) + '.';
  else if (!/^\d+$/.test(d.reps) || n < 5 || n > 20) error.value = 'Estimates cover targets of 5–20 reps.';
  else if (range && (n < range[0] || n > range[1])) error.value = 'Choose a rep target within the plan range.';
  else if (props.target.model === 'leg' && n + d.reserve < 9) error.value = 'Leg press estimates need at least 9 reps including reserve.';
  else if (!(stepGrams > 0 && stepGrams < maxGrams)) error.value = 'Enter a positive weight step smaller than your maximum.';
  else {
    const unchanged = props.profile && d.step === savedStep.value ? props.profile : undefined;
    const profile: WeightProfile = { maxGrams, testedOn: d.testedOn, reps: n, reserve: d.reserve, rangeKey: range?.join('-') ?? '',
      step: unchanged?.step ?? Number(d.step.replace(',', '.')), stepSystem: unchanged?.stepSystem ?? unitSystem.value };
    if (!estimateWeight(props.target.model, n, profile)) error.value = 'No close weight is available with this step.';
    else await persist(profile);
  }
}
</script>

<template>
  <div v-if="suggested || first && canEstimate" class="set-suggestion" @keydown.enter.stop>
    <template v-if="panel === 'edit'">
      <strong>Estimate a starting weight</strong>
      <p>For exercises with external weights. Use a known maximum for one clean rep on the same equipment. No max test is needed.</p>
      <div class="suggestion-fields" @keydown.enter.prevent="save">
        <label>One-rep max ({{ weightUnit }})<input v-model="draft.maximum" inputmode="decimal" maxlength="8"></label>
        <label>Weight step ({{ weightUnit }})<input v-model="draft.step" inputmode="decimal" maxlength="8"></label>
        <label class="max-date">Date of max<input v-model="draft.testedOn" type="date" :max="latestDate"></label>
        <label>Rep target<input v-model="draft.reps" inputmode="numeric" maxlength="4"
          :readonly="!!target.range && target.range[0] === target.range[1]"></label>
        <label>Reserve<select v-model.number="draft.reserve"><option v-for="n in [0, 1, 2, 3]" :key="n">{{ n }}</option></select></label>
      </div>
      <p>Reserve means how many more clean reps you could do. These settings stay on this device.</p>
      <p v-if="error" role="alert" class="notice error">{{ error }}</p>
      <div class="suggestion-line">
        <button type="button" @click="save">Save estimate</button>
        <button type="button" class="quiet" @click="panel = 'closed'">Cancel</button>
        <ConfirmDelete v-if="profile" label="Remove max" question="Remove this maximum and its estimate settings?"
          :disabled="false" @confirm="persist()" />
      </div>
    </template>
    <template v-else-if="first">
      <div v-if="suggested" class="suggestion-line">
        <strong v-if="match">Last match · {{ match.set.reps }} reps</strong>
        <strong v-else>Estimate for {{ reps }} reps</strong>
        <button type="button" class="quiet" :aria-expanded="panel === 'why'" @click="panel = panel === 'why' ? 'closed' : 'why'">
          {{ panel === 'why' ? 'Close' : 'Why?' }}
        </button>
      </div>
      <div v-if="panel === 'why' && suggested" class="suggestion-detail">
        <template v-if="match">
          <p>{{ dateTime.format(match.time) }} · {{ formatWeight(match.set.grams) }} for {{ match.set.reps }} reps.
            Use this only with comparable equipment and technique.</p>
          <button v-if="estimate" type="button" class="quiet" @click="preferEstimate = true">Show estimate</button>
        </template>
        <template v-else-if="estimate && profile">
          <p>One-rep max · {{ formatWeight(profile.maxGrams) }} on {{ dateLabel(profile.testedOn) }}.</p>
          <p>{{ reps }} reps + {{ profile.reserve }} in reserve ≈ {{ estimate.percent }}% of your max.
            {{ formatWeight(estimate.raw) }} rounded to the nearest {{ formatWeight(estimate.stepGrams) }}.</p>
          <p>{{ modelLabel[target.model] }} · <a href="https://link.springer.com/article/10.1007/s40279-023-01937-7"
            target="_blank" rel="noopener noreferrer">Nuzzo et al.</a> We interpolate between group averages. Adjust to how the weight feels today.</p>
          <button v-if="props.match" type="button" class="quiet" @click="preferEstimate = false">Show last set</button>
        </template>
        <button v-if="canEstimate" type="button" class="quiet" @click="edit">{{ profile ? 'Edit estimate' : 'Use a known max' }}</button>
      </div>
      <button v-if="suggested" type="button" :disabled="!!set.weight" @click="apply">Use {{ formatWeight(suggested) }}</button>
      <template v-else>
        <p v-if="profile">{{ problem }}</p>
        <button class="quiet suggest-start" type="button" @click="edit">{{ profile ? 'Edit estimate' : 'Suggest weight' }}</button>
      </template>
    </template>
    <div v-else-if="previous" class="suggestion-line">
      <strong>Last set · {{ previous.reps }} reps</strong>
      <button type="button" class="quiet" :disabled="!!set.weight" @click="apply">Use {{ formatWeight(previous.grams) }}</button>
    </div>
  </div>
</template>

<style scoped>
.set-suggestion, .suggestion-detail { display: grid; gap: 6px; min-width: 0; font-size: 15px; }
.set-suggestion { margin-bottom: 10px; }
.set-suggestion p { margin: 0; font-size: 14px; line-height: 1.45; }
.suggestion-detail { padding-bottom: 6px; }
.suggestion-detail a { color: var(--accent); }
.suggestion-detail button, .suggest-start { justify-self: start; }
.suggestion-line { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; column-gap: 4px; }
.suggestion-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-block: 5px; }
.suggestion-fields label { display: grid; align-content: end; gap: 5px; min-width: 0; }
.suggestion-fields input, .suggestion-fields select { font-size: 16px; background: var(--surface); }
.max-date { grid-column: 1 / -1; }
</style>
