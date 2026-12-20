<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import type { SavedRecord } from '../../shared/records';
import ConfirmDelete from '../../shared/components/ConfirmDelete.vue';
import HistoryList from '../../shared/components/HistoryList.vue';
import { dateTime, entryTime } from '../../shared/utilities/format';
import { bodyMassIndex } from '../progress/progress';
import { formatWeight, parseWeightGrams, weightInput, weightUnit } from '../settings/units';
import BmiScale from './BmiScale.vue';
import BodyWeightTrend from './BodyWeightTrend.vue';
import FeatureTip from '../tutorial/FeatureTip.vue';
import WeightEntryForm, { createWeightDraft, type WeightDraft } from './WeightEntryForm.vue';
import type { Weight } from './weight';

const props = defineProps<{
  visible: boolean;
  rows: SavedRecord<Weight>[];
  heightCm?: number;
  busy: boolean;
  save: (id: string, value: Weight | null, stamp?: string) => Promise<boolean>;
}>();
const emit = defineEmits<{ personal: [] }>();
const error = defineModel<string>('error', { required: true });
const weightDialog = useTemplateRef<HTMLDialogElement>('weightDialog');
const newWeight = ref(createWeightDraft());
const editedWeight = ref(createWeightDraft());
const editing = ref<SavedRecord<Weight>>();
const showWeightSheet = ref(false);

const sheetDraft = computed({
  get: () => editing.value ? editedWeight.value : newWeight.value,
  set(draft: WeightDraft) {
    if (editing.value) editedWeight.value = draft;
    else newWeight.value = draft;
  },
});

const sorted = computed(() => [...props.rows].sort((a, b) =>
  Date.parse(b.data.measuredAt) - Date.parse(a.data.measuredAt)));
const measurements = computed(() => sorted.value.map(({ data, id }) => ({ ...data, id })));
const latest = computed(() => measurements.value[0]);
const latestBmi = computed(() => {
  if (latest.value && props.heightCm !== undefined) {
    return bodyMassIndex(latest.value.grams / 1000, props.heightCm);
  }
});

function formatDate(value: Weight) {
  return dateTime.format(new Date(value.measuredAt));
}

async function openWeight(row?: SavedRecord<Weight>) {
  editing.value = row;
  if (row) editedWeight.value = createWeightDraft(row.data);
  error.value = '';
  showWeightSheet.value = true;
  await nextTick();
  weightDialog.value?.showModal();
}

function closeWeightSheet() {
  showWeightSheet.value = false;
  editing.value = undefined;
  editedWeight.value = createWeightDraft();
}

async function saveWeight(draft: WeightDraft, row?: SavedRecord<Weight>) {
  const grams = parseWeightGrams(draft.input, draft.system);
  const measured = entryTime(draft.date, row?.data.measuredAt);
  if (!Number.isInteger(grams) || grams < 100 || grams > 500_000 || !Number.isFinite(measured.valueOf())) {
    error.value = `Enter a weight from ${weightInput(100)} to ${weightInput(500_000)} ${weightUnit.value} and a valid date and time.`;
    return;
  }

  const weight = { grams, measuredAt: measured.toISOString() };
  const saved = await props.save(row?.id ?? crypto.randomUUID(), weight, row?.stamp);
  if (!saved) return;
  if (!row) newWeight.value = createWeightDraft();
  weightDialog.value?.close();
}

async function remove(row: SavedRecord<Weight>) {
  const removed = await props.save(row.id, null, row.stamp);
  if (removed && editing.value?.id === row.id) weightDialog.value?.close();
}

defineExpose({ latest, openWeight, showWeightSheet });
</script>

<template>
  <dialog v-if="showWeightSheet" ref="weightDialog" class="sheet" aria-labelledby="editor-heading" @close="closeWeightSheet">
    <section class="editor">
      <div class="home-heading">
        <h2 id="editor-heading">{{ editing ? 'Edit measurement' : 'Body weight' }}</h2>
        <button type="button" class="quiet" aria-label="Close" @click="weightDialog?.close()">×</button>
      </div>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <WeightEntryForm id="sheet-weight" v-model="sheetDraft" autofocus :busy="busy" :editing="!!editing"
        submit-label="Save measurement" @save="saveWeight(sheetDraft, editing)">
        <button v-if="editing" type="button" class="quiet" @click="weightDialog?.close()">Cancel</button>
      </WeightEntryForm>
      <ConfirmDelete v-if="editing" :key="editing.id + editing.stamp" label="Delete measurement"
        question="Delete this measurement?" :disabled="busy" @confirm="remove(editing)" />
    </section>
  </dialog>
  <div v-show="visible" class="dashboard progress-weight">
    <section v-if="visible" class="card weight-log" aria-label="Log body weight">
      <div class="weight-heading">
        <h2>Body weight</h2>
        <strong v-if="latest" class="latest">{{ formatWeight(latest.grams) }}</strong>
      </div>
      <p v-if="latest" class="muted">Latest measurement · {{ formatDate(latest) }}</p>
        <FeatureTip feature="bodyweight">Log your weight here. Change the date to add an earlier measurement and see how your weight changes over time.</FeatureTip>
      <WeightEntryForm id="weight" v-model="newWeight" :busy="busy" submit-label="Log body weight" @save="saveWeight(newWeight)" />
      <BmiScale :value="latestBmi" :has-height="heightCm !== undefined" @add-height="emit('personal')" />
    </section>
    <KeepAlive>
      <BodyWeightTrend v-if="visible" :measurements="measurements" :height-cm="heightCm" />
    </KeepAlive>

    <section v-if="visible && sorted.length" class="card history" aria-labelledby="history-heading">
      <HistoryList :items="sorted" label="Weight measurements">
        <template #heading><h2 id="history-heading">History</h2></template>
        <template #default="{ items }">
          <ul class="entries">
            <li v-for="row in items" :key="row.id">
              <div>
                <strong>{{ formatWeight(row.data.grams) }}</strong>
                <small><time :datetime="row.data.measuredAt">{{ formatDate(row.data) }}</time></small>
              </div>
              <div class="row-actions">
                <button type="button" class="quiet" :disabled="busy" @click="openWeight(row)">Edit</button>
              </div>
            </li>
          </ul>
        </template>
      </HistoryList>
    </section>
  </div>
</template>
