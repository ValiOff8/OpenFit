<script setup lang="ts">
import { computed, nextTick, reactive, ref, useTemplateRef } from 'vue';
import ConfirmDelete from '../../shared/components/ConfirmDelete.vue';
import SetInputs from '../training/SetInputs.vue';
import SetSuggestion from './SetSuggestion.vue';
import RestTimer from './RestTimer.vue';
import { blankSet, countSets, maxSetGrams, maxSets, numberedSets, parseSets, type SetDraft } from '../training/training';
import { convertWeightInput, weightInput, weightUnit } from '../settings/units';
import type { SaveWeightProfile, StartingWeights } from './weightSuggestion';
import { exerciseResult, hasInput, reached, type ExerciseDraft } from './workout';

const props = defineProps<{
  entry: ExerciseDraft;
  busy: boolean;
  weights?: StartingWeights;
  saveProfile: SaveWeightProfile;
}>();
const emit = defineEmits<{ finish: [] }>();
const editor = useTemplateRef<HTMLFieldSetElement>('editor');
const warning = useTemplateRef<HTMLDialogElement>('warning');
const invalid = ref(false);
const expanded = ref(false);
const lastLog = ref<{ id: string; time: number }>();
const rows = computed(() => numberedSets(props.entry.sets));
const count = computed(() => countSets(props.entry.sets).working);
const full = computed(() => reached(props.entry));
const capped = computed(() => rows.value.length >= maxSets);
const finishLabel = computed(() => rows.value.length ? 'Finish exercise' : props.entry.added ? 'Remove exercise' : 'Skip exercise');

// Carry the previous weight without creating a pending entry until the user types.
const current = computed<SetDraft | undefined>(() => {
  const entry = props.entry;
  if (entry.done) return;
  if (entry.inputs.length) return entry.inputs[0];
  if (capped.value || full.value && !entry.extraOpen) return;
  const previous = entry.sets.filter(set => !set.warmup).at(-1);
  return reactive({ ...blankSet(), weight: previous?.weight ?? '', weightSystem: previous?.weightSystem ?? 'metric' });
});
const editIndex = computed(() => props.entry.sets.findIndex(set => set.id === current.value?.id));
const editing = computed(() => editIndex.value !== -1);
const label = computed(() => rows.value[editIndex.value]?.label ??
  (current.value?.warmup ? 'Warm-up' : 'Set ' + (count.value + 1)));
const extra = (n: number) => !!props.entry.plannedSets && n > props.entry.plannedSets;
const canLog = computed(() => !!current.value && !!parseSets([current.value]) && (editing.value || !capped.value));
function stage() {
  invalid.value = false;
  if (!props.entry.inputs.length && current.value) props.entry.inputs.push(current.value);
}
function focusReps() {
  editor.value?.querySelector<HTMLInputElement>('.current-inputs input[inputmode="numeric"]')?.focus();
}
function edit(set: SetDraft) {
  invalid.value = false;
  props.entry.inputs.unshift({ ...set });
  void nextTick(() => editor.value?.querySelector<HTMLInputElement>('.current-inputs input')?.focus());
}
function cancel() {
  invalid.value = false;
  props.entry.inputs.shift();
}
function remove() {
  clearReference();
  props.entry.sets.splice(editIndex.value, 1);
  cancel();
}
function clearReference(replacement?: SetDraft) {
  const entry = props.entry;
  const reference = entry.suggestion?.estimate?.source;
  if (reference?.origin !== 'first' || editIndex.value !== entry.sets.findIndex(set => !set.warmup)) return;
  const updated = replacement && parseSets([replacement])?.[0];
  if (updated?.grams !== reference.grams || updated.reps !== reference.reps) delete entry.suggestion;
}
function revealSet() {
  void nextTick(() => editor.value?.scrollIntoView({ block: 'nearest' }));
}
function log() {
  const set = current.value;
  if (!set || !canLog.value) { invalid.value = true; return; }
  if (editing.value) {
    clearReference(set);
    props.entry.sets[editIndex.value] = set;
  } else {
    if (!set.warmup && props.entry.suggestion) delete props.entry.suggestion.reserve;
    props.entry.sets.push(set);
    lastLog.value = { id: set.id, time: Date.now() };
    props.entry.extraOpen = false;
    expanded.value = false;
  }
  cancel();
  revealSet();
}
function enter(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  if (event.target.inputMode === 'decimal') focusReps();
  else log();
}
function finish() {
  if (hasInput(props.entry)) warning.value?.showModal();
  else emit('finish');
}
function resolveDraft(save: boolean) {
  warning.value?.close();
  if (save) log();
  else cancel();
  if (!hasInput(props.entry)) emit('finish');
}
</script>

<template>
  <template v-if="!editing && rows.length">
    <p role="status" :class="full ? 'recorded' : 'set-progress'">{{ full ? 'Target reached · ' : '' }}{{ exerciseResult(entry.sets, entry.plannedSets) }}</p>
    <div class="card set-log">
      <button v-if="rows.length > 3" type="button" class="quiet disclosure" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? 'Show last set' : (rows.length - 1) + ' earlier sets' }}
      </button>
      <ul class="logged-sets" aria-label="Logged sets">
        <li v-for="row in expanded || rows.length <= 3 ? rows : rows.slice(-1)" :key="row.set.id">
          <span>{{ row.label }}{{ !row.set.warmup && extra(row.ordinal) ? ' · Extra' : '' }}</span>
          <strong>{{ convertWeightInput(row.set.weight, row.set.weightSystem) }} {{ weightUnit }} × {{ row.set.reps }}</strong>
          <button v-if="!entry.done" type="button" class="quiet" :aria-label="'Edit ' + row.label.toLowerCase()" :disabled="busy" @click="edit(row.set)">Edit</button>
        </li>
      </ul>
    </div>
  </template>
  <fieldset v-if="current" ref="editor" class="current-set" :disabled="busy">
    <legend class="visually-hidden">{{ label }}</legend>
    <div class="card set-result">
      <div class="result-heading">
        <strong>{{ editing ? 'Edit ' : '' }}{{ label }}{{ !current.warmup && extra(rows[editIndex]?.ordinal ?? count + 1) ? ' · Extra' : '' }}</strong>
        <RestTimer v-if="!editing && lastLog && lastLog.id === entry.sets.at(-1)?.id" :since="lastLog.time" />
        <ConfirmDelete v-if="editing" label="Remove set" question="Remove this logged set?" :disabled="busy" @confirm="remove" />
      </div>
      <SetSuggestion v-if="!editing && !current.warmup && weights" :key="'suggestion-' + current.id"
        :set="current" :working-sets="count" :weights="weights" :save-profile="saveProfile"
        @applied="stage(); focusReps()" @expanded="revealSet" />
      <div :key="current.id" class="current-inputs" @keydown.enter="enter"><SetInputs :set="current" @changed="stage" /></div>
      <p v-if="invalid" class="error" role="alert">Enter a weight from 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps.</p>
      <button type="button" class="next-set" :disabled="!current.weight || !current.reps" @click="log">{{ editing ? 'Save changes' : 'Log set' }}</button>
    </div>
  </fieldset>
  <p v-if="capped && !entry.done && !editing" class="muted">{{ maxSets }}-set limit reached.</p>
  <button v-if="entry.done" type="button" :disabled="busy" @click="entry.done = false">
    {{ rows.length ? 'Reopen exercise' : 'Start exercise' }}
  </button>
  <button v-else-if="editing" type="button" class="quiet" :disabled="busy" @click="cancel">Cancel edit</button>
  <template v-else>
    <button type="button" :class="current ? (rows.length ? 'secondary' : 'quiet') : ''" :disabled="busy" @click="finish">{{ finishLabel }}</button>
    <button v-if="!current && full && !capped" type="button" class="secondary" :disabled="busy" @click="entry.extraOpen = true">
      <span aria-hidden="true">＋ </span>Add extra set
    </button>
  </template>
  <dialog ref="warning" class="sheet" aria-labelledby="pending-set">
    <h3 id="pending-set">This set hasn’t been logged</h3>
    <p v-if="current">{{ convertWeightInput(current.weight, current.weightSystem) || '–' }} {{ weightUnit }} × {{ current.reps || '–' }} reps</p>
    <button v-if="canLog" type="button" @click="resolveDraft(true)">Log set &amp; finish exercise</button>
    <button type="button" :class="{ secondary: canLog }" autofocus @click="warning?.close()">Keep editing</button>
    <button type="button" class="quiet" @click="resolveDraft(false)">Discard draft &amp; {{ finishLabel.toLowerCase() }}</button>
  </dialog>
</template>

<style scoped>
.set-progress, .recorded { font-size: 15px; font-weight: 650; color: var(--accent); }
.recorded { color: var(--recorded); }
.set-log { padding: 2px 13px; }
.logged-sets { list-style: none; padding: 0; margin: 0; }
.logged-sets li { display: flex; align-items: center; justify-content: space-between; gap: 4px 8px; flex-wrap: wrap; min-height: 44px; font-size: 14px; font-variant-numeric: tabular-nums; }
.logged-sets li + li, .disclosure + ul { border-top: 1px solid var(--border); }
.logged-sets span { color: var(--muted); }
.set-log button { padding-inline: 4px; font-size: 14px; }
.set-result { display: grid; gap: 12px; padding: 14px; }
.result-heading { display: flex; justify-content: space-between; align-items: center; }
.current-set { min-width: 0; padding: 0; margin: 0; border: 0; }
</style>
