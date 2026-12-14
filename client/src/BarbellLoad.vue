<script setup lang="ts">
import { computed } from 'vue';
import { barLoad, type Equipment } from './weightSuggestion';

const props = defineProps<{ equipment: Equipment; rounded: number }>();
const load = computed(() => barLoad(props.rounded, props.equipment));
</script>

<template>
  <div v-if="load" class="bar-load">
    <div class="bar" aria-hidden="true">
      <div v-for="side in 2" :key="side" class="sleeve">
        <span v-for="(size, i) in load.plates" :key="i" :class="'plate size-' + size"></span>
      </div>
    </div>
    {{ load.bar }} {{ load.unit }} bar<template v-if="load.label"> · <strong>{{ load.label }} {{ load.unit }}</strong> per side</template>
  </div>
</template>

<style scoped>
.bar-load { font-size: 13px; color: var(--muted); text-align: center; text-wrap: balance; }
.bar-load strong { color: var(--text); }
.bar {
  --steel: linear-gradient(#8093ad, #dde8f6 25%, #b8c6db 50%, #627793);
  margin: 8px auto; display: flex; justify-content: space-between; align-items: center;
  width: min(100%, 286px); height: 54px; position: relative;
}
.bar::before { content: ""; position: absolute; inset-inline: 25%; height: 7px; background: var(--steel); border-block: 1px solid #72859c; }
.sleeve {
  background: var(--steel); position: relative; width: 27%; border: 1px solid #72859c; border-radius: 2px 4px 4px 2px;
  display: flex; align-items: center; gap: 1px; height: 14px; padding-right: 5px;
}
.sleeve:first-child { transform: scaleX(-1); }
.sleeve::before { content: ""; flex: 0 0 5px; background: var(--steel); height: 22px; border-radius: 2px; }
.plate { border-radius: 4px; background-image: linear-gradient(#fff3, transparent 20% 75%, #0002); box-shadow: inset -2px 0 #0002, inset 0 0 0 1px #172f5340; }
.size-0 { width: 17px; height: 54px; background-color: #356bcc; }
.size-1 { width: 14px; height: 48px; background-color: #eab342; }
.size-2 { width: 12px; height: 42px; background-color: #26977d; }
.size-3 { width: 10px; height: 36px; background-color: #f4f7fc; }
.size-4 { width: 8px; height: 29px; background-color: #d75d54; }
.size-5 { width: 7px; height: 24px; background-color: #8a99ae; }
</style>
