<script setup lang="ts">
import { computed } from 'vue';
import { displayLocale } from '../../shared/utilities/format';

const props = defineProps<{ value?: number; hasHeight: boolean }>();
defineEmits<{ addHeight: [] }>();

const scaleStart = 12;
const scaleEnd = 48;
const bands = [
  { label: 'Underweight', upper: 18.5, colour: '#83c9ee' },
  { label: 'Normal', upper: 25, colour: '#56b784' },
  { label: 'Overweight', upper: 30, colour: '#f0d056' },
  { label: 'Obese', upper: 40, colour: '#ed9649' },
  { label: 'Extremely obese', upper: Infinity, colour: '#df625e' },
].map((band, i, all) => {
  const lower = i ? all[i - 1].upper : -Infinity;
  const width = Math.min(band.upper, scaleEnd) - Math.max(lower, scaleStart);
  const range = i === 0 ? 'Below ' + band.upper : band.upper === Infinity ? lower + ' and above' : lower + ' to under ' + band.upper;
  return { ...band, width, range };
});

const current = computed(() => bands.find(band => props.value !== undefined && props.value < band.upper));
const marker = computed(() => props.value === undefined ? undefined
  : 100 * (Math.max(scaleStart, Math.min(props.value, scaleEnd)) - scaleStart) / (scaleEnd - scaleStart));
const number = new Intl.NumberFormat(displayLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const reading = computed(() => {
  if (props.value === undefined || !current.value) return '';
  const label = number.format(props.value);
  // Keep the displayed reading on the same side of a threshold as the marker.
  return Number(label) === current.value.upper ? '<' + label : label;
});
</script>

<template>
  <section class="bmi-scale" aria-label="Body mass index">
    <div class="bmi-heading">
      <h3>BMI</h3>
      <strong v-if="current" aria-live="polite">{{ reading }}<span class="visually-hidden"> · {{ current.label }}</span></strong>
      <button v-else-if="!hasHeight" type="button" class="quiet" @click="$emit('addHeight')">Add height <span aria-hidden="true">›</span></button>
      <span v-else class="muted">Log a weight to see your BMI.</span>
    </div>
    <div class="bmi-track" aria-hidden="true">
      <div class="bmi-bands">
        <span v-for="band in bands" :key="band.label" class="bmi-band"
          :style="{ backgroundColor: band.colour, flexGrow: band.width }" />
      </div>
      <span v-if="marker !== undefined" class="bmi-marker" :style="{ left: marker + '%' }" />
    </div>
    <details>
      <summary>Adult BMI ranges</summary>
      <dl>
        <div v-for="band in bands" :key="band.label" :class="{ current: band === current }">
          <dt><i aria-hidden="true" :style="{ backgroundColor: band.colour }" />{{ band.label }}</dt>
          <dd>{{ band.range }}</dd>
        </div>
      </dl>
    </details>
  </section>
</template>

<style scoped>
.bmi-scale { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border); }
.bmi-heading, dl > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.bmi-heading h3 { margin: 0; font-size: 15px; }
.bmi-heading strong { font-size: 19px; font-variant-numeric: tabular-nums; }
.bmi-heading button, .bmi-heading .muted, summary, dl { font-size: 14px; }
.bmi-heading button { padding-inline: 4px; }
.bmi-track { position: relative; margin: 15px 4px 4px; }
.bmi-bands { display: flex; height: 8px; border-radius: 8px; overflow: hidden; }
.bmi-band { flex-basis: 0; }
.bmi-marker { position: absolute; top: 50%; width: 7px; height: 20px; border: 2px solid var(--surface);
  border-radius: 8px; background: var(--text); box-shadow: 0 0 0 1px var(--text); transform: translate(-50%, -50%); }
summary { width: fit-content; min-height: 44px; padding: 14px 0 8px; cursor: pointer; color: var(--accent); font-weight: 650; }
dl { margin: 0; }
dl > div { padding: 7px 0; border-top: 1px solid var(--border); }
dt { display: inline-flex; align-items: center; gap: 8px; }
dt i { width: 10px; height: 10px; border-radius: 50%; }
dd { margin: 0; color: var(--muted); font-variant-numeric: tabular-nums; }
.current { font-weight: 700; }
</style>
