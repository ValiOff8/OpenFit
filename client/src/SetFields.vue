<script setup lang="ts">
import { computed, nextTick, onDeactivated, ref, useTemplateRef, watch } from 'vue';
import SetInputs from './SetInputs.vue';
import { blankSet, maxSets, parseSets, type SetDraft, type TrainingSet } from './training';
import { convertWeightInput, weightUnit } from './units';

const sets = defineModel<SetDraft[]>({ required: true });
const props = defineProps<{ busy: boolean; saved?: ReadonlyMap<string, TrainingSet>; saving?: boolean; failed?: boolean }>();
const pinned = ref('');
const editor = useTemplateRef<HTMLFieldSetElement>('editor');
const rows = computed(() => sets.value.map((draft, index) => {
  const parsed = parseSets([draft])?.[0];
  const stored = props.saved?.get(draft.id);
  return { draft, number: index + 1, parsed, stored: !!stored && parsed?.grams === stored.grams && parsed.reps === stored.reps };
}));
const current = computed(() => rows.value.find(row => row.draft.id === pinned.value) ?? rows.value.find(row => !row.stored));
const summaries = computed(() => rows.value.filter(row => row !== current.value &&
  (row.draft.weight || row.draft.reps || props.saved?.has(row.draft.id))));
const savedCount = computed(() => rows.value.filter(row => row.stored).length);

async function openSet(id: string) {
  pinned.value = id;
  await nextTick();
  editor.value?.querySelector<HTMLInputElement>('.current-inputs input')?.focus();
}
function releaseSet(event: FocusEvent) {
  // Keep the layout steady while another control receives a click or keyboard focus.
  if (!event.relatedTarget && current.value?.parsed) pinned.value = '';
}
onDeactivated(() => { pinned.value = ''; });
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
  <template v-if="saved">
    <fieldset v-if="current" ref="editor" class="current-set" :disabled="busy"
      @focusin="pinned = current.draft.id" @focusout="releaseSet" @keydown.enter="enterField">
      <legend>Set {{ current.number }}</legend>
      <slot v-if="!saved.has(current.draft.id)" name="suggestion" :draft="current.draft" :number="current.number"
        :previous="rows[current.number - 2]?.parsed" />
      <div class="current-inputs"><SetInputs :set="current.draft" /></div>
      <div v-if="current.parsed || saved.has(current.draft.id)" class="current-actions">
        <button v-if="saved.has(current.draft.id)" type="button" class="quiet danger" :aria-label="'Remove set ' + current.number" @click="removeCurrent">Remove</button>
        <button v-if="current.parsed" type="button" class="quiet" @click="advance">{{ sets.length === maxSets && rows.at(-1)?.parsed ? 'Done' : 'Next set' }}</button>
      </div>
    </fieldset>
    <p class="workout-save-status muted" role="status">
      <template v-if="saving">Saving…</template>
      <template v-else-if="failed">Changes not saved.</template>
      <template v-else-if="savedCount"><span aria-hidden="true">✓ </span>{{ savedCount }} {{ savedCount === 1 ? 'set' : 'sets' }} saved on this device</template>
      <template v-else>Complete sets save automatically.</template>
    </p>
    <ul v-if="summaries.length" class="logged-sets" aria-label="Entered sets">
      <li v-for="row in summaries" :key="row.draft.id">
        <span>Set {{ row.number }}</span>
        <strong>{{ convertWeightInput(row.draft.weight, row.draft.weightSystem) || '–' }} {{ weightUnit }} × {{ row.draft.reps || '–' }}</strong>
        <button type="button" class="quiet" :aria-label="'Edit set ' + row.number" :disabled="busy" @click="openSet(row.draft.id)">Edit</button>
      </li>
    </ul>
  </template>
  <div v-else class="compact-set-list">
    <div class="compact-set-heading" aria-hidden="true">
      <span>Set</span>
      <span>Weight ({{ weightUnit }})</span>
      <span>Reps</span>
    </div>
    <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
      <legend class="visually-hidden">Set {{ index + 1 }}</legend>
      <div class="set-fields">
        <span class="set-number" aria-hidden="true">{{ index + 1 }}</span>
        <SetInputs :set="set" />
        <button v-if="sets.length > 1 && (index < sets.length - 1 || set.weight || set.reps)" type="button" class="quiet danger"
          :aria-label="'Remove set ' + (index + 1)" @click="sets.splice(index, 1)">×</button>
      </div>
    </fieldset>
  </div>
</template>
