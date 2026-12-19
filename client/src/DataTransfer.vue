<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { readExport, type BackupData } from './dataBackup';
import { readAndroidDataFile, saveDataFile } from './dataFile';
import { decimalNumber } from './format';
import FeatureTip from './FeatureTip.vue';
import { theme } from './theme';
import { unitSystem } from './units';
import type { Vault } from './vault';

const props = defineProps<{ vault: Vault; busy: boolean; restore: (data: BackupData) => Promise<string> }>();
const emit = defineEmits<{ active: [value: boolean] }>();
const localOnly = __OPENFIT_OFFLINE__;
const fileInput = useTemplateRef<HTMLInputElement>('fileInput');
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const pending = shallowRef<BackupData>();
const task = ref<'export' | 'open' | 'import'>();
const status = ref('');
const error = ref('');
const disabled = computed(() => props.busy || !!task.value);
const setCount = computed(() => pending.value?.training.reduce((n, r) =>
  n + (r.value.kind === 'session' ? r.value.sets.length : 0), 0) ?? 0);
const calorieCount = computed(() => pending.value?.calories.filter(row => row.value.kind === 'entry').length ?? 0);
watch(() => !!task.value || !!pending.value, active => emit('active', active), { flush: 'sync' });
onUnmounted(() => emit('active', false));

function showError(reason: unknown) {
  error.value = reason instanceof Error ? reason.message : 'Could not transfer your data.';
}

async function exportFile() {
  if (disabled.value) return;
  task.value = 'export';
  status.value = error.value = '';
  try {
    const data = await props.vault.exportData({ theme: theme.value, units: unitSystem.value });
    if (await saveDataFile(data)) status.value = 'Data exported.';
  } catch (reason) { showError(reason); }
  finally { task.value = undefined; }
}

async function preview(text: Promise<string | null>) {
  try {
    const content = await text;
    if (content === null) return;
    pending.value = readExport(content);
    await nextTick();
    dialog.value?.showModal();
  } catch (reason) { showError(reason); }
  finally { task.value = undefined; }
}

function chooseFile() {
  if (disabled.value) return;
  task.value = 'open';
  error.value = status.value = '';
  if (window.HybridWebView) void preview(readAndroidDataFile());
  else fileInput.value?.click();
}

function fileChosen() {
  const file = fileInput.value?.files?.[0];
  if (fileInput.value) fileInput.value.value = '';
  void preview(file ? file.text() : Promise.resolve(null));
}

async function importFile() {
  if (disabled.value || !pending.value) return;
  task.value = 'import';
  error.value = '';
  try {
    status.value = await props.restore(pending.value);
    dialog.value?.close();
  } catch (reason) { showError(reason); }
  finally { task.value = undefined; }
}
</script>

<template>
  <section class="data-transfer" aria-labelledby="data-transfer-heading">
    <h2 id="data-transfer-heading">Data transfer</h2>
    <p>Save your OpenFit data in one readable JSON file or restore a previous export.</p>
    <FeatureTip feature="backup">Choose Export JSON to make a backup. Keep the file private.</FeatureTip>
    <div class="transfer-actions">
      <button type="button" class="quiet" :disabled="disabled" @click="exportFile">Export JSON</button>
      <button type="button" class="quiet" :disabled="disabled" @click="chooseFile">Import JSON</button>
    </div>
    <input ref="fileInput" type="file" accept=".json,application/json" hidden aria-label="OpenFit JSON file"
      @change="fileChosen" @cancel="task = undefined">
    <p v-if="task === 'export' || task === 'open' || status" role="status">{{
      task === 'export' ? 'Preparing export…' : task === 'open' ? 'Opening file…' : status }}</p>
    <p v-if="error && !pending" class="notice error" role="alert">{{ error }}</p>
    <dialog v-if="pending" ref="dialog" class="sheet" aria-labelledby="import-title"
      @cancel="task === 'import' && $event.preventDefault()" @close="pending = undefined">
      <h2 id="import-title">Replace your OpenFit data?</h2>
      <p>This file contains {{ decimalNumber.format(pending.weights.length) }} body weight {{ pending.weights.length === 1 ? 'measurement' : 'measurements' }},
        {{ decimalNumber.format(setCount) }} recorded training {{ setCount === 1 ? 'set' : 'sets' }} and
        {{ decimalNumber.format(calorieCount) }} calorie {{ calorieCount === 1 ? 'entry' : 'entries' }}<span v-if="pending.activeWorkout">, plus a workout in progress</span>.</p>
      <p>Your current history, plans, workout and settings will be replaced.
        <template v-if="!localOnly">Changes to your history and training days will also sync to your account.</template></p>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <button type="button" class="quiet" autofocus :disabled="task === 'import'" @click="dialog?.close()">Cancel</button>
      <button type="button" :disabled="disabled" @click="importFile">{{ task === 'import' ? 'Importing…' : 'Replace and import' }}</button>
    </dialog>
  </section>
</template>

<style scoped>
.data-transfer { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
.data-transfer h2 { font-size: 19px; }
.data-transfer p { font-size: 14px; line-height: 1.5; margin: 8px 0 12px; }
.transfer-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
