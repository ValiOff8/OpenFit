<script setup lang="ts">
import type { TrainingSet } from './training';
import { formatWeight } from './units';

defineProps<{ sets: TrainingSet[]; label: string }>();
</script>

<template>
  <ol class="set-history" :aria-label="label">
    <li v-for="(set, index) in sets" :key="index">
      <span>Set {{ index + 1 }}</span>
      <strong>{{ formatWeight(set.grams) }}</strong>
      <span>{{ set.reps }} {{ set.reps === 1 ? 'rep' : 'reps' }}</span>
    </li>
  </ol>
</template>
