<script setup lang="ts">
import { numberedSets, type TrainingSet } from './training';
import { formatWeight } from './units';

defineProps<{ sets: TrainingSet[]; label: string }>();
</script>

<template>
  <ol class="set-history" :aria-label="label">
    <li v-for="({ set, label: setLabel }, index) in numberedSets(sets)" :key="index">
      <span>{{ setLabel }}</span>
      <strong>{{ formatWeight(set.grams) }}</strong>
      <span>{{ set.reps }} {{ set.reps === 1 ? 'rep' : 'reps' }}</span>
    </li>
  </ol>
</template>
