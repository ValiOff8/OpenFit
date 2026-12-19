<script setup lang="ts">
defineProps<{ label: string; placeholder?: string }>();
const query = defineModel<string>({ required: true });
</script>

<template>
  <label class="catalog-search">
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5" stroke-linecap="round"/>
    </svg>
    <input v-model="query" type="search" :aria-label="label" :placeholder="placeholder ?? label"
      maxlength="160" autocomplete="off" @keydown.enter.prevent>
  </label>
</template>
