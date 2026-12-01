<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { dateTime, displayLocale, kgNumber } from './format';
import { theme } from './theme';

interface Measurement {
  id: string;
  grams: number;
  measuredAt: string;
  pending: boolean;
}

const props = withDefaults(defineProps<{
  measurements: Measurement[];
  title?: string;
  emptyMessage?: string;
  singular?: string;
  plural?: string;
}>(), {
  title: 'Weight chart',
  emptyMessage: 'Your weight trend will appear here.',
  singular: 'measurement',
  plural: 'measurements',
});
const headingId = useId();
const periods = [30, 90, 0] as const;
const days = ref<(typeof periods)[number]>(0);
const canvas = ref<HTMLCanvasElement>();
const selection = ref<string>();
const day = 86_400_000;
const date = new Intl.DateTimeFormat(displayLocale, { day: '2-digit', month: 'short' });
const datedYear = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'short' });
const time = new Intl.DateTimeFormat(displayLocale, { hour: '2-digit', minute: '2-digit' });

const model = computed(() => {
  const ordered = props.measurements.map(measurement => ({
    ...measurement, time: Date.parse(measurement.measuredAt), kg: measurement.grams / 1000,
  })).sort((a, b) => a.time - b.time);
  if (!ordered.length) return;
  const to = ordered[ordered.length - 1].time;
  const from = days.value ? to - days.value * day : ordered[0].time;
  const values = ordered.filter(point => point.time >= from);

  let min = Infinity;
  let max = -Infinity;
  for (const point of values) {
    min = Math.min(min, point.kg);
    max = Math.max(max, point.kg);
  }
  const span = Math.max(max - min, 1);
  const step = niceStep(span / 3);
  const below = Math.max(0, Math.floor((min - span / 8) / step) * step);
  const above = Math.ceil((max + span / 8) / step) * step;
  return { values, from, to, below, above, step };
});

const active = computed(() => model.value?.values.find(point => point.id === selection.value));
const count = computed(() => model.value?.values.length ?? 0);

function niceStep(ideal: number) {
  const unit = 10 ** Math.floor(Math.log10(ideal));
  return ([1, 2, 5, 10].find(factor => factor * unit >= ideal) ?? 10) * unit;
}

function choosePeriod(period: (typeof periods)[number]) {
  days.value = period;
  selection.value = undefined;
}

function selectRelative(delta: number) {
  const values = model.value?.values;
  if (!values?.length) return;
  const index = values.findIndex(point => point.id === selection.value);
  const next = index === -1 ? (delta < 0 ? values.length - 1 : 0) : index + delta;
  selection.value = values[Math.max(0, Math.min(next, values.length - 1))].id;
}

function layout(width: number, height: number, scale: NonNullable<typeof model.value>) {
  const left = 44, right = width - 15, top = 23, bottom = height - 31;
  return {
    left, right, top, bottom,
    x: (timestamp: number) => scale.from === scale.to ? (left + right) / 2 :
      left + (timestamp - scale.from) / (scale.to - scale.from) * (right - left),
    y: (value: number) => bottom - (value - scale.below) / (scale.above - scale.below) * (bottom - top),
  };
}

function selectAt(event: PointerEvent) {
  const scale = model.value;
  const bounds = canvas.value?.getBoundingClientRect();
  if (!scale || !bounds) return;
  const plot = layout(bounds.width, bounds.height, scale);
  let nearest: string | undefined;
  let distance = Infinity;
  for (const point of scale.values) {
    const score = (plot.x(point.time) - (event.clientX - bounds.left)) ** 2 +
      (plot.y(point.kg) - (event.clientY - bounds.top)) ** 2;
    if (score < distance) { nearest = point.id; distance = score; }
  }
  selection.value = nearest;
}

function draw() {
  const element = canvas.value;
  const scale = model.value;
  if (!element || !scale) return;
  const { width, height } = element.getBoundingClientRect();
  if (width < 80 || height === 0) return;
  const ratio = window.devicePixelRatio || 1;
  element.width = Math.ceil(width * ratio);
  element.height = Math.ceil(height * ratio);
  const ctx = element.getContext('2d');
  if (!ctx) return;
  const style = getComputedStyle(element);
  const lineColor = style.getPropertyValue('--chart-line').trim();
  const surfaceColor = style.getPropertyValue('--surface').trim();
  ctx.scale(ratio, ratio);
  const { left, right, top, bottom, x, y } = layout(width, height, scale);
  ctx.font = '12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.strokeStyle = style.getPropertyValue('--chart-grid').trim();
  ctx.fillStyle = style.getPropertyValue('--muted').trim();
  ctx.fillText('kg', left - 8, 8);
  const tickCount = Math.round((scale.above - scale.below) / scale.step);
  for (let tick = 0; tick <= tickCount; tick++) {
    const value = scale.below + tick * scale.step;
    const position = y(value);
    ctx.beginPath();
    ctx.moveTo(left, position);
    ctx.lineTo(right, position);
    ctx.stroke();
    ctx.fillText(kgNumber.format(value), left - 8, position);
  }

  const sameDay = date.format(scale.from) === date.format(scale.to) && scale.to - scale.from < day;
  const acrossYears = new Date(scale.from).getFullYear() !== new Date(scale.to).getFullYear();
  const stamps = scale.from === scale.to ? [scale.to] : [scale.from, scale.to];
  stamps.forEach((stamp, index) => {
    ctx.textAlign = stamps.length === 1 ? 'center' : index === 0 ? 'left' : 'right';
    const labelFormat = sameDay && stamps.length === 2 ? time : acrossYears ? datedYear : date;
    ctx.fillText(labelFormat.format(stamp), x(stamp), bottom + 19);
  });

  if (active.value) {
    const cursor = x(active.value.time);
    ctx.strokeStyle = style.getPropertyValue('--chart-cursor').trim();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cursor, top);
    ctx.lineTo(cursor, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  scale.values.forEach((point, index) => {
    if (index === 0) ctx.moveTo(x(point.time), y(point.kg));
    else ctx.lineTo(x(point.time), y(point.kg));
  });
  ctx.stroke();

  for (const point of scale.values) {
    if (scale.values.length > 150 && !point.pending && point.id !== selection.value) continue;
    const selected = point.id === selection.value;
    ctx.beginPath();
    ctx.arc(x(point.time), y(point.kg), selected ? 6 : 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = point.pending ? surfaceColor : lineColor;
    ctx.fill();
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.stroke();
  }
}

let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(draw);
  if (canvas.value) observer.observe(canvas.value);
});
onUnmounted(() => observer?.disconnect());
watch([model, selection, theme], draw, { flush: 'post' });
</script>

<template>
  <section class="card chart-card" :aria-labelledby="headingId">
    <div class="chart-heading">
      <h2 :id="headingId">{{ title }}</h2>
      <div v-if="count" class="periods" role="group" aria-label="Date range ending at the latest entry">
        <button v-for="period in periods" :key="period" type="button" class="quiet"
          :aria-pressed="days === period" @click="choosePeriod(period)">
          {{ period ? period + ' days' : 'All time' }}
        </button>
      </div>
    </div>
    <p v-if="!count" class="chart-empty muted">{{ emptyMessage }}</p>
    <figure v-show="count" class="weight-figure">
      <canvas ref="canvas" class="weight-canvas" tabindex="0"
        aria-label="Weight in kilograms. Use the arrow keys or tap to select a value."
        @pointerup="selectAt" @keydown.left.prevent="selectRelative(-1)" @keydown.right.prevent="selectRelative(1)">
      </canvas>
      <figcaption class="chart-caption" aria-live="polite">
        <span v-if="active"><strong>{{ kgNumber.format(active.kg) }} kg</strong> · {{ dateTime.format(active.time) }}</span>
        <span v-else>{{ count + ' ' + (count === 1 ? singular : plural) }}</span>
        <span v-if="model?.values.some(point => point.pending)" class="chart-legend">Not synced yet</span>
      </figcaption>
    </figure>
  </section>
</template>
