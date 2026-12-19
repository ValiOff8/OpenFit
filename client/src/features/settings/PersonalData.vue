<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { displayLocale } from '../../shared/utilities/format';
import { unitSystem } from './units';

const props = defineProps<{ heightCm?: number; busy: boolean; save: (cm?: number) => Promise<boolean> }>();
const imperial = computed(() => unitSystem.value === 'imperial');
const centimetresPerUnit = computed(() => imperial.value ? 2.54 : 1);
const number = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 2, useGrouping: false });
const stored = computed(() => props.heightCm === undefined ? '' : number.format(props.heightCm / centimetresPerUnit.value));
const input = ref(stored.value);
const error = ref('');
const status = ref('');
watch(stored, value => { input.value = value; });

async function saveHeight() {
  const text = input.value.trim().replace(',', '.');
  const cm = Number(text) * centimetresPerUnit.value;
  if (!/^\d+(\.\d{1,2})?$/.test(text) || cm <= 0 || cm > 300) {
    const maximum = number.format(300 / centimetresPerUnit.value);
    error.value = 'Enter a height greater than 0 and up to ' + maximum + (imperial.value ? ' inches.' : ' cm.');
    return;
  }
  if (await props.save(cm)) {
    input.value = stored.value;
    status.value = 'Height saved.';
  }
}

async function removeHeight() {
  if (await props.save(undefined)) {
    error.value = '';
    status.value = 'Height removed.';
  }
}
</script>

<template>
  <section class="card settings personal-data" aria-labelledby="personal-heading">
    <h2 id="personal-heading">Personal data</h2>
    <p id="height-privacy" class="muted">Your height is stored only on this device and is never uploaded.</p>
    <form @submit.prevent="saveHeight">
      <label for="height">Height in {{ imperial ? 'inches' : 'cm' }}</label>
      <input id="height" v-model="input" inputmode="decimal" :placeholder="imperial ? 'e.g. 69' : 'e.g. 175'"
        aria-describedby="height-privacy" :aria-invalid="!!error" :disabled="busy" required
        @input="error = ''; status = ''">
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <button :disabled="busy || input === stored">Save height</button>
      <button v-if="heightCm !== undefined" type="button" class="quiet" :disabled="busy" @click="removeHeight">Remove height</button>
      <p v-if="status" class="muted" role="status">{{ status }}</p>
    </form>
  </section>
</template>

<style scoped>
.personal-data h2 { margin-bottom: 8px; }
.personal-data p { font-size: 14px; line-height: 1.5; }
.personal-data form { margin-top: 20px; }
</style>
