<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DraftWeek } from '../plans/useTrainingPlan';
import { dayLabels, scheduled } from './tourPlan';

const props = defineProps<{ week: DraftWeek }>();
defineEmits<{ next: [] }>();
const selected = ref('');
const options = computed(() => {
  const labels = dayLabels(props.week);
  const items = scheduled(props.week.days).map(i => ({ label: labels[i], name: props.week.days[i].name }));
  if (items.length === 1) items.push({ label: 'Example only', name: 'Another training day' });
  return items;
});
</script>

<template>
  <div class="tour-stack">
    <h1>Choose another training day</h1>
    <p class="intro">Imagine today’s workout doesn’t suit you. In Training, tap a different day to do it just this once.</p>
    <ul class="card training-choices">
      <li v-for="({ name, label }, i) in options" :key="i">
        <button type="button" class="quiet" :disabled="i === 0" :aria-pressed="selected === label" @click="selected = label">
          <span class="choice-index" aria-hidden="true">{{ i + 1 }}</span>
          <span>{{ name }}<small>{{ label }}{{ i === 0 ? ' · Scheduled' : '' }}</small></span>
          <span aria-hidden="true">{{ selected === label ? '✓' : i ? '›' : '' }}</span>
        </button>
      </li>
    </ul>
    <p v-if="selected" role="status" class="guide">You switched for today only. The order of your plan is unchanged.</p>
    <button type="button" :class="{ quiet: !selected }" @click="$emit('next')">{{ selected ? 'Next' : 'Skip example' }}</button>
  </div>
</template>

<style scoped>
.training-choices { padding: 4px 12px; list-style: none; margin: 0; }
.training-choices button[aria-pressed="true"] { background: var(--selected); }
</style>
