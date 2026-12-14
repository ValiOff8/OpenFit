<script setup lang="ts">
import { reserveOptions } from './weightSuggestion';

defineProps<{ optional?: boolean }>();
defineEmits<{ skip: [] }>();
const left = defineModel<number>({ required: true });
</script>

<template>
  <div class="rep-reserve" role="group" aria-label="Remaining repetitions in the reference set">
    <button v-for="option in reserveOptions" :key="option.value" type="button" class="secondary"
      :aria-pressed="left === option.value" @click="left = option.value">{{ option.value }}</button>
    <button v-if="optional" type="button" class="secondary unsure" @click="$emit('skip')">Not sure</button>
  </div>
</template>

<style scoped>
.rep-reserve { display: flex; flex-wrap: wrap; gap: 5px; }
.rep-reserve button.secondary { flex: 1 0 44px; padding-inline: 2px; background: var(--field-bg); border: 1px solid var(--border); color: var(--text); }
.rep-reserve button[aria-pressed=true] { color: var(--button-text); background: var(--button-bg); border-color: var(--button-bg); }
.rep-reserve button.unsure { flex-basis: 64px; color: var(--accent); font-size: 13px; }
</style>
