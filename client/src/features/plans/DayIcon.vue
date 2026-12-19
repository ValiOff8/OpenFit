<script setup lang="ts">
import MuscleMap from '../training/MuscleMap.vue';
defineProps<{ icon: string }>();
</script>

<template>
  <span class="day-icon" :data-icon="icon" aria-hidden="true">
    <svg v-if="['dumbbell', 'kettlebell', 'stopwatch', 'rest'].includes(icon)" class="day-symbol" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <g v-if="icon === 'dumbbell'" transform="rotate(-35 12 12)">
        <path d="M7 12h10M2 9v6m20-6v6"/><rect x="4" y="6" width="3.5" height="12" rx="1"/><rect x="16.5" y="6" width="3.5" height="12" rx="1"/>
      </g>
      <g v-else-if="icon === 'kettlebell'"><path d="M8 10C4 3 8 2 12 2s8 1 4 8M9 8c-2-4 0-4 3-4s5 0 3 4"/><path d="M5 16a7 7 0 1 1 14 0c0 3-1.6 5-4 5H9c-2.4 0-4-2-4-5Z"/></g>
      <g v-else-if="icon === 'stopwatch'"><circle cx="12" cy="14" r="7.5"/><path d="M10 2h4m-2 0v4m6 2 2-2m-8 8 3-4"/></g>
      <path v-else d="M20 15.4A8.6 8.6 0 0 1 8.6 4a8.6 8.6 0 1 0 11.4 11.4Z"/>
    </svg>
    <MuscleMap v-else :group="icon" />
  </span>
</template>
