<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue';
import SetInputs from './SetInputs.vue';
import { blankSet, countSets, describeSets, maxSets, numberedSets, parseSets, type SetDraft, type TrainingSet } from './training';
import { convertWeightInput, weightUnit } from './units';

const sets = defineModel<SetDraft[]>({ required: true });
const props = defineProps<{ busy: boolean; planned?: number; saved?: ReadonlyMap<string, TrainingSet>; saving?: boolean; failed?: boolean }>();
const pinned = defineModel<string>('cursor', { default: '' });
const editor = useTemplateRef<HTMLFieldSetElement>('editor');
const rows = computed(() => numberedSets(sets.value).map(({ set: draft, ordinal, label }, index) => {
  const parsed = parseSets([draft])?.[0];
  const stored = props.saved?.get(draft.id);
  return { draft, number: index + 1, ordinal, label, parsed,
    stored: !!stored && parsed?.grams === stored.grams && parsed.reps === stored.reps && parsed.warmup === stored.warmup };
}));
const current = computed(() => rows.value.find(row => row.draft.id === pinned.value) ?? rows.value.find(row => !row.stored));
const summaries = computed(() => rows.value.filter(row => row !== current.value &&
  (row.draft.weight || row.draft.reps || props.saved?.has(row.draft.id))));
const savedCounts = computed(() => countSets(rows.value.flatMap(row => row.stored && row.parsed ? [row.parsed] : [])));
const hasSaved = computed(() => savedCounts.value.working + savedCounts.value.warmups > 0);
const planMet = computed(() => !!props.planned && savedCounts.value.working >= props.planned);
const previous = computed(() => {
  const active = current.value;
  if (!active) return;
  return rows.value.slice(0, active.number - 1).reverse()
    .find(row => row.parsed && !!row.parsed.warmup === !!active.draft.warmup)?.parsed;
});

function focusReps() {
  editor.value?.querySelector<HTMLInputElement>('.current-inputs input[inputmode="numeric"]')?.focus();
}

async function openSet(id: string) {
  pinned.value = id;
  await nextTick();
  editor.value?.querySelector<HTMLInputElement>('.current-inputs input')?.focus();
}
async function advance() {
  if (!current.value?.parsed) return;
  const blank = sets.value.find(set => !set.weight && !set.reps);
  if (blank) await openSet(blank.id);
  else { editor.value?.querySelector<HTMLElement>(':focus')?.blur(); pinned.value = ''; }
}
function enterField(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  const inputs = editor.value?.querySelectorAll<HTMLInputElement>('.current-inputs input');
  if (inputs && event.target === inputs[0]) inputs[1]?.focus();
  else void advance();
}
async function removeCurrent() {
  if (!current.value) return;
  sets.value.splice(current.value.number - 1, 1);
  if (!sets.value.length) sets.value.push(blankSet());
  pinned.value = '';
  await nextTick();
  editor.value?.querySelector<HTMLInputElement>('.current-inputs input')?.focus();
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
  <div v-if="saved" class="set-card">
    <ul v-if="summaries.length" class="logged-sets" aria-label="Entered sets">
      <li v-for="row in summaries" :key="row.draft.id">
        <span>{{ row.label }}</span>
        <strong>{{ convertWeightInput(row.draft.weight, row.draft.weightSystem) || '–' }} {{ weightUnit }} × {{ row.draft.reps || '–' }}</strong>
        <button type="button" class="quiet" :aria-label="'Edit ' + row.label.toLowerCase()" :disabled="busy" @click="openSet(row.draft.id)">{{ row.stored ? '✓' : 'Edit' }}</button>
      </li>
    </ul>

    <fieldset v-if="current" ref="editor" class="current-set" :disabled="busy"
      @focusin="pinned = current.draft.id" @keydown.enter="enterField">
      <legend class="visually-hidden">{{ current.label }}</legend>
      <slot name="suggestion" :draft="current.draft" :number="current.ordinal"
        :previous="previous" :focus-reps="focusReps" />
      <div class="card set-result">
        <div class="result-heading">
          <strong>{{ current.label }}<template v-if="!current.draft.warmup && planned && current.ordinal <= planned"> of {{ planned }}</template></strong>
          <button type="button" class="quiet warmup-toggle" :aria-pressed="!!current.draft.warmup"
            @click="current.draft.warmup = !current.draft.warmup">
            <span aria-hidden="true">{{ current.draft.warmup ? '✓' : '' }}</span> Warm-up
          </button>
          <button v-if="saved.has(current.draft.id)" type="button" class="quiet danger" :aria-label="'Remove ' + current.label.toLowerCase()" @click="removeCurrent">Remove</button>
        </div>
        <small v-if="current.draft.warmup" class="muted">Logged separately from working sets.</small>
        <div class="current-inputs"><SetInputs :set="current.draft" /></div>
      </div>
    </fieldset>
    <p class="workout-save-status muted" :class="{ recorded: hasSaved && !saving && !failed }" role="status">
      <template v-if="saving">Saving…</template>
      <template v-else-if="failed">Changes not saved.</template>
      <template v-else-if="hasSaved"><span aria-hidden="true">✓ </span>{{ describeSets(savedCounts) }} saved on this device</template>
      <template v-else>Complete sets save automatically.</template>
    </p>
    <button v-if="current && (!planMet || current.parsed)" type="button" class="next-set" :class="{ quiet: planMet }"
      :disabled="busy || !current.parsed" @click="advance">
      {{ sets.length === maxSets && rows.at(-1)?.parsed ? 'Done' : planMet ? 'Add another set' : 'Next set' }}
      <span aria-hidden="true"> →</span>
    </button>
  </div>
  <div v-else class="compact-set-list">
    <div class="compact-set-heading" aria-hidden="true">
      <span>Warm-up</span>
      <span>Weight ({{ weightUnit }})</span>
      <span>Reps</span>
    </div>
    <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
      <legend class="visually-hidden">Set {{ index + 1 }}</legend>
      <div class="set-fields">
        <label class="set-number"><span aria-hidden="true">{{ index + 1 }}</span>
          <input type="checkbox" aria-label="Warm-up" v-model="set.warmup">
        </label>
        <SetInputs :set="set" />
        <button v-if="sets.length > 1 && (index < sets.length - 1 || set.weight || set.reps)" type="button" class="quiet danger"
          :aria-label="'Remove set ' + (index + 1)" @click="sets.splice(index, 1)">×</button>
      </div>
    </fieldset>
  </div>
</template>
