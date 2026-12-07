<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId, watch } from 'vue';
import { exportChartPng } from './chartExport';
import { dateTime, decimalNumber, displayLocale } from './format';
import { millisecondsPerDay, type ChartSeries } from './progress';
import SelectMenu from './SelectMenu.vue';
import { theme } from './theme';

const props = withDefaults(defineProps<{
  series: ChartSeries[];
  subject: string;
  title?: string;
  dailyTotals?: boolean;
  emptyMessage?: string;
  singular?: string;
  plural?: string;
}>(), {
  emptyMessage: 'Your weight trend will appear here.',
  singular: 'measurement',
  plural: 'measurements',
});
const headingId = useId();
// Start with reps when all logged sets have zero added weight.
const metricIndex = ref(props.dailyTotals
  ? Math.max(0, props.series.findIndex(item => item.points.some(point => point.value > 0))) : 0);
const metric = computed(() => props.series[metricIndex.value]);
const countUnit = computed(() => metric.value.unit === 'reps' || metric.value.unit === 'sets');
const heading = computed(() => props.title ?? metric.value.title ?? metric.value.label);
const periods = [30, 90, 0] as const;
const periodOptions = periods.map(value => ({ value, label: periodLabel(value) }));
const days = ref<(typeof periods)[number]>(0);
const canvas = ref<HTMLCanvasElement>();
const selection = ref<string>();
const exporting = ref(false);
const exportFailed = ref(false);
const date = new Intl.DateTimeFormat(displayLocale, { day: '2-digit', month: 'short' });
const day = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'medium' });
const datedYear = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'short' });
const time = new Intl.DateTimeFormat(displayLocale, { hour: '2-digit', minute: '2-digit' });
const signedNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 3, signDisplay: 'exceptZero' });
const bmiNumber = new Intl.NumberFormat(displayLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedBmi = new Intl.NumberFormat(displayLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const compactNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 1, notation: 'compact' });

const model = computed(() => {
  const ordered = metric.value.points.map(point => ({
    ...point, time: Date.parse(point.measuredAt),
  })).sort((a, b) => a.time - b.time);
  if (!ordered.length) return;
  const to = ordered[ordered.length - 1].time;
  let from = ordered[0].time;
  if (days.value && props.dailyTotals) {
    // Include the latest local day and keep days whole across clock changes.
    const first = new Date(to);
    first.setDate(first.getDate() - days.value + 1);
    from = first.setHours(0, 0, 0, 0);
  } else if (days.value) from = to - days.value * millisecondsPerDay;
  const values = ordered.filter(point => point.time >= from);

  let min = Infinity;
  let max = -Infinity;
  for (const point of values) {
    min = Math.min(min, point.value);
    max = Math.max(max, point.value);
  }
  const span = Math.max(max - min, 1);
  const step = niceStep(Math.max(span / 3, countUnit.value ? 1 : 0));
  const below = Math.max(0, Math.floor((min - span / 8) / step) * step);
  const above = Math.ceil((max + span / 8) / step) * step;
  return { values, from, to, below, above, step };
});

const active = computed(() => model.value?.values.find(point => point.id === selection.value));
const count = computed(() => model.value?.values.length ?? 0);
const warmupLabel = computed(() => {
  const range = days.value && model.value;
  const total = metric.value.warmups?.reduce((sum, item) =>
    !range || item.time >= range.from && item.time <= range.to ? sum + item.count : sum, 0);
  return total ? total + (total === 1 ? ' warm-up' : ' warm-ups') + ' excluded' : '';
});
const countLabel = computed(() => count.value + ' ' + (count.value === 1 ? props.singular : props.plural));
const hasPending = computed(() => model.value?.values.some(point => point.pending));
const totals = computed(() => {
  const ids = new Set(model.value?.values.map(point => point.id));
  return props.series.map(item => item.points.reduce((sum, point) => ids.has(point.id) ? sum + point.value : sum, 0));
});
const shown = computed(() => active.value ?? model.value?.values.at(-1));
const changeLabel = computed(() => props.dailyTotals ? 'First to last day' : 'Change in range');
const change = computed(() => {
  const points = model.value?.values;
  if (!points?.length) return;
  const first = points[0];
  const latest = points[points.length - 1];
  if (first.time !== latest.time) return latest.value - first.value;
});

function valueLabel(value: number, signed = false) {
  const unit = metric.value.unit;
  const label = countUnit.value && Math.abs(value) === 1 ? unit.slice(0, -1) : unit;
  const format = unit === 'kg/m²' ? (signed ? signedBmi : bmiNumber) : (signed ? signedNumber : decimalNumber);
  return format.format(value) + ' ' + label;
}

function totalLabel(index: number) {
  const unit = props.series[index].unit;
  return decimalNumber.format(totals.value[index]) + (unit === 'kg' || unit === 'lb' ? ' ' + unit : '');
}

function niceStep(ideal: number) {
  const unit = 10 ** Math.floor(Math.log10(ideal));
  return ([1, 2, 5, 10].find(factor => factor * unit >= ideal) ?? 10) * unit;
}

function periodLabel(period: number) {
  return period ? period + ' days' : 'All time';
}

function choosePeriod(period: (typeof periods)[number]) {
  days.value = period;
  selection.value = undefined;
}

function chooseMetric(index: number) {
  metricIndex.value = index;
  if (!props.dailyTotals) selection.value = undefined;
}

function selectRelative(delta: number) {
  const values = model.value?.values;
  if (!values?.length) return;
  const index = values.findIndex(point => point.id === selection.value);
  const next = index === -1 ? (delta < 0 ? values.length - 1 : 0) : index + delta;
  selection.value = values[Math.max(0, Math.min(next, values.length - 1))].id;
}

function layout(width: number, height: number, scale: NonNullable<typeof model.value>) {
  const left = 56, right = width - 15, top = 23, bottom = height - 31;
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
      (plot.y(point.value) - (event.clientY - bounds.top)) ** 2;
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
  ctx.scale(ratio, ratio);
  drawPlot(ctx, width, height, scale, getComputedStyle(element));
}

function drawPlot(ctx: CanvasRenderingContext2D, width: number, height: number,
  scale: NonNullable<typeof model.value>, style: CSSStyleDeclaration) {
  const lineColor = style.getPropertyValue('--chart-line').trim();
  const surfaceColor = style.getPropertyValue('--surface').trim();
  const { left, right, top, bottom, x, y } = layout(width, height, scale);
  ctx.font = '12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.strokeStyle = style.getPropertyValue('--chart-grid').trim();
  ctx.fillStyle = style.getPropertyValue('--muted').trim();
  ctx.fillText(metric.value.unit, left - 8, 8);
  const tickCount = Math.round((scale.above - scale.below) / scale.step);
  for (let tick = 0; tick <= tickCount; tick++) {
    const value = scale.below + tick * scale.step;
    const position = y(value);
    ctx.beginPath();
    ctx.moveTo(left, position);
    ctx.lineTo(right, position);
    ctx.stroke();
    ctx.fillText((value >= 10_000 ? compactNumber : decimalNumber).format(value), left - 8, position);
  }

  const sameDay = date.format(scale.from) === date.format(scale.to) && scale.to - scale.from < millisecondsPerDay;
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
    if (index === 0) ctx.moveTo(x(point.time), y(point.value));
    else ctx.lineTo(x(point.time), y(point.value));
  });
  ctx.stroke();

  for (const point of scale.values) {
    if (scale.values.length > 150 && !point.pending && point.id !== selection.value) continue;
    const selected = point.id === selection.value;
    ctx.beginPath();
    ctx.arc(x(point.time), y(point.value), selected ? 6 : 3.5, 0, 2 * Math.PI);
    ctx.fillStyle = point.pending ? surfaceColor : lineColor;
    ctx.fill();
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.stroke();
  }
}

async function exportPng() {
  const scale = model.value;
  if (!scale || !canvas.value || exporting.value) return;
  exporting.value = true;
  exportFailed.value = false;
  try {
    const style = getComputedStyle(canvas.value);
    const caption = [
      props.dailyTotals ? 'Total ' + valueLabel(totals.value[metricIndex.value]) : '',
      active.value ? valueLabel(active.value.value) + ' · ' + (props.dailyTotals ? day : dateTime).format(active.value.time) : countLabel.value,
      change.value === undefined ? '' : changeLabel.value + ' ' + valueLabel(change.value, true),
      warmupLabel.value,
      hasPending.value ? '○ Not synced yet' : '',
    ].filter(Boolean).join('   ·   ');
    await exportChartPng({
      subject: props.subject, metric: metric.value.title ?? metric.value.label, period: periodLabel(days.value),
      dates: datedYear.formatRange(scale.from, scale.to), caption,
    }, style, (ctx, width, height) => drawPlot(ctx, width, height, scale, style));
  } catch {
    exportFailed.value = true;
  } finally {
    exporting.value = false;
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
      <h2 :id="headingId">{{ heading }}</h2>
      <div v-if="count" class="chart-buttons range-buttons" role="group" aria-label="Date range ending at the latest entry">
        <button v-for="period in periods" :key="period" type="button" class="quiet"
          :aria-pressed="days === period" @click="choosePeriod(period)">
          {{ periodLabel(period) }}
        </button>
      </div>
      <SelectMenu v-if="count" class="range-select" label="Date range" :model-value="days" :options="periodOptions"
        @update:model-value="choosePeriod" />
    </div>
    <slot name="view" />
    <template v-if="count && dailyTotals">
      <p class="chart-description muted">Totals for {{ countLabel }}</p>
      <div class="chart-totals" role="group" aria-label="Chart metric">
        <button v-for="(item, index) in series" :key="item.label" type="button" class="quiet"
          :aria-pressed="metricIndex === index" @click="chooseMetric(index)">
          {{ item.label }}
          <strong>{{ totalLabel(index) }}</strong>
        </button>
      </div>
    </template>
    <div v-if="shown" class="chart-summary">
      <p v-if="!title || dailyTotals" class="metric-value" aria-live="polite">
        {{ valueLabel(shown.value) }}
        <small v-if="dailyTotals">{{ day.format(shown.time) }}</small>
      </p>
      <p v-if="change !== undefined" class="chart-change" aria-live="polite">
        <strong>{{ valueLabel(change, true) }}</strong>{{ changeLabel }}
      </p>
    </div>
    <div v-if="count && !dailyTotals" class="chart-tools">
      <div class="chart-buttons" role="group" aria-label="Chart metric">
        <button v-for="(item, index) in series" :key="item.label" type="button" class="quiet"
          :aria-pressed="metricIndex === index" @click="chooseMetric(index)">{{ item.label }}</button>
      </div>
    </div>
    <p v-if="count && exportFailed" class="notice error" role="alert">Could not export the chart. Please try again.</p>
    <div v-if="!count" class="chart-empty muted">
      <p>{{ warmupLabel ? 'Log a working set to see your progress.' : emptyMessage }}</p>
      <slot name="empty-action" />
    </div>
    <p v-if="warmupLabel" class="chart-description muted">Working sets only · {{ warmupLabel }}</p>
    <p v-if="count && metric.description" class="chart-description muted">{{ metric.description }}</p>
    <figure v-show="count" class="chart-figure">
      <canvas ref="canvas" class="chart-canvas" tabindex="0"
        :aria-label="`${metric.title ?? metric.label} over time (${metric.unit}). Use the arrow keys or tap to select a value.`"
        @pointerup="selectAt" @keydown.left.prevent="selectRelative(-1)" @keydown.right.prevent="selectRelative(1)">
      </canvas>
      <figcaption class="chart-caption" aria-live="polite">
        <span v-if="dailyTotals">{{ metric.title }}</span>
        <span v-else-if="active"><template v-if="title"><strong>{{ valueLabel(active.value) }}</strong> · </template>{{ dateTime.format(active.time) }}</span>
        <span v-else>{{ countLabel }}</span>
        <span v-if="hasPending" class="chart-legend">Not synced yet</span>
        <button type="button" class="quiet" :disabled="exporting" @click="exportPng">Export PNG</button>
      </figcaption>
    </figure>
  </section>
</template>
