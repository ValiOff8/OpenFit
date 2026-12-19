<script setup lang="ts">
import { computed, ref } from 'vue';
import ProgressChart from '../progress/ProgressChart.vue';
import { bodyMassIndex, weeklyWeightAverage, type ChartSeries, type WeightSample } from '../progress/progress';
import { toDisplayWeight, weightUnit } from '../settings/units';

const props = defineProps<{ measurements: WeightSample[]; heightCm?: number }>();
const metrics = ['Weight', 'BMI'] as const;
const selected = ref<(typeof metrics)[number]>('Weight');
const bmi = computed(() => selected.value === 'BMI');
const series = computed<ChartSeries[]>(() => {
  const height = props.heightCm;
  const samples = bmi.value && height === undefined ? [] : props.measurements;
  const unit = bmi.value ? 'kg/m²' : weightUnit.value;
  const display = (kg: number) => bmi.value && height !== undefined ? bodyMassIndex(kg, height) : toDisplayWeight(kg);
  return [
    { label: 'Measurements', unit,
      points: samples.map(({ grams, ...point }) => ({ ...point, value: display(grams / 1000) })) },
    { label: '7-day average', unit,
      points: weeklyWeightAverage(samples).map(point => ({ ...point, value: display(point.value) })),
      description: 'Each point averages measurements from the previous seven days, including that reading.' },
  ];
});
const emptyMessage = computed(() => bmi.value && props.heightCm === undefined
  ? 'Add your height in Personal data to see your BMI trend.'
  : 'Log a body weight measurement to see your trend.');
</script>

<template>
  <ProgressChart :title="selected + ' trend'" :subject="bmi ? 'BMI' : 'Body weight'" :series="series" :empty-message="emptyMessage">
    <template #view>
      <div class="chart-buttons trend-view" role="group" aria-label="Trend measure">
        <button v-for="metric in metrics" :key="metric" type="button" class="quiet"
          :aria-pressed="selected === metric" @click="selected = metric">{{ metric }}</button>
      </div>
    </template>
  </ProgressChart>
</template>

<style scoped>
.trend-view { width: fit-content; margin: 12px 0 6px; }
.trend-view button { min-width: 64px; }
</style>
