<script setup lang="ts">
import { numberedSets, type TrainingSet } from './training';
import { formatWeight } from '../settings/units';

defineProps<{ sets: TrainingSet[]; label: string; planned?: number }>();
</script>

<template>
  <ol class="set-history" :aria-label="label">
    <li v-for="({ set, label: setLabel, ordinal }, index) in numberedSets(sets)" :key="index">
      <span>{{ setLabel }}{{ planned && !set.warmup && ordinal > planned ? ' · Extra' : '' }}</span>
      <strong>{{ formatWeight(set.grams) }}</strong>
      <span>{{ set.reps }} {{ set.reps === 1 ? 'rep' : 'reps' }}</span>
    </li>
  </ol>
</template>
