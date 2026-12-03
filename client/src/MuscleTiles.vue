<script setup lang="ts">
import { computed } from 'vue';
import MuscleMap from './MuscleMap.vue';
import { muscleGroups, regions } from './exerciseCatalog';

const props = defineProps<{ region: string; counts?: Map<string, number>; active?: string }>();
defineEmits<{ choose: [key: string] }>();
const sections = computed(() => regions.filter(r => !props.region || r.key === props.region).map(region => {
  const groups = muscleGroups.filter(g => g.region === region.key && (!props.counts || props.counts.has(g.key)));
  return { ...region, groups, total: groups.reduce((n, g) => n + (props.counts?.get(g.key) ?? 0), 0) };
}));
</script>

<template>
  <section v-for="section in sections" :key="section.key">
    <div class="region-heading">
      <h3 class="catalog-overline">{{ section.name }}</h3>
      <small v-if="counts">{{ section.total }} exercises</small>
    </div>
    <div class="muscle-grid">
      <button v-for="group in section.groups" :key="group.key" type="button" class="muscle-tile" :value="group.key"
        :aria-pressed="active === undefined ? undefined : active === group.key" @click="$emit('choose', group.key)">
        <strong>{{ group.label }}</strong>
        <span v-if="counts">{{ counts.get(group.key) }}<span class="visually-hidden"> exercises</span></span>
        <span v-else-if="active === group.key" aria-hidden="true">✓</span>
        <MuscleMap :group="group.key" />
      </button>
    </div>
  </section>
</template>
