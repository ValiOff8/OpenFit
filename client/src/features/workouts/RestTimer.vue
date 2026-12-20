<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';

const props = defineProps<{ since: number }>();
const now = ref(Date.now());
const tick = window.setInterval(() => { now.value = Date.now(); }, 1000);
onUnmounted(() => window.clearInterval(tick));
const seconds = computed(() => Math.max(0, Math.floor((now.value - props.since) / 1000)));
</script>

<template>
  <small role="timer" aria-label="Rest time">Rest {{ Math.floor(seconds / 60) }}:{{ String(seconds % 60).padStart(2, '0') }}</small>
</template>

<style scoped>
small { font-variant-numeric: tabular-nums; font-weight: 600; }
</style>
