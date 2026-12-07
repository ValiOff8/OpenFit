import { toDateInput } from './format';
import type { TrainingRecord } from './training';
import { toDisplayWeight, weightUnit } from './units';
import type { ViewRow } from './vault';

export interface ChartPoint {
  id: string;
  value: number;
  measuredAt: string;
  pending: boolean;
}

export interface ChartSeries {
  label: string;
  title?: string;
  description?: string;
  unit: 'kg' | 'lb' | 'kg/m²' | 'reps' | 'sets';
  points: ChartPoint[];
  warmups?: { time: number; count: number }[];
}

export type WeightSample = Omit<ChartPoint, 'value'> & { grams: number };

export function bodyMassIndex(kilograms: number, heightCm: number) {
  return kilograms * 10_000 / (heightCm * heightCm);
}

export const millisecondsPerDay = 86_400_000;

interface TrainingSample extends Omit<ChartPoint, 'value'> {
  volumeGrams: number;
  heaviestGrams: number;
  reps: number;
  sets: number;
}

export function trainingSeries(rows: readonly ViewRow<TrainingRecord>[], groupBy: 'session' | 'day'): ChartSeries[] {
  const daily = groupBy === 'day';
  const samples = new Map<string, TrainingSample>();
  const warmups: NonNullable<ChartSeries['warmups']> = [];
  for (const row of rows) {
    const session = row.local;
    if (session?.kind !== 'session') continue;
    const id = daily ? toDateInput(session.measuredAt).slice(0, 10) : row.id;
    const measuredAt = daily ? new Date(id + 'T00:00:00').toISOString() : session.measuredAt;
    const working = session.sets.filter(set => !set.warmup);
    const count = session.sets.length - working.length;
    if (count) warmups.push({ time: Date.parse(measuredAt), count });
    if (!working.length) continue;
    let sample = samples.get(id);
    if (!sample) {
      sample = { id, measuredAt,
        pending: false, volumeGrams: 0, heaviestGrams: 0, reps: 0, sets: 0 };
      samples.set(id, sample);
    }
    sample.pending ||= row.pending || row.conflict;
    for (const set of working) {
      sample.volumeGrams += set.grams * set.reps;
      sample.heaviestGrams = Math.max(sample.heaviestGrams, set.grams);
      sample.reps += set.reps;
      sample.sets++;
    }
  }
  const points = (measure: (sample: TrainingSample) => number) =>
    Array.from(samples.values(), sample => ({
      id: sample.id, measuredAt: sample.measuredAt, pending: sample.pending, value: measure(sample),
    }));
  const series: ChartSeries[] = [
    { label: 'Volume', title: daily ? 'Daily volume' : 'Training volume', unit: weightUnit.value,
      points: points(sample => toDisplayWeight(sample.volumeGrams / 1000)),
      description: 'Weight × reps, added up across working sets.' },
    { label: 'Reps', title: daily ? 'Daily reps' : 'Total reps', unit: 'reps', points: points(sample => sample.reps) },
    { label: 'Sets', title: daily ? 'Daily sets' : 'Total sets', unit: 'sets', points: points(sample => sample.sets) },
  ];
  if (!daily) series.unshift({ label: 'Heaviest set', unit: weightUnit.value,
    points: points(sample => toDisplayWeight(sample.heaviestGrams / 1000)) });
  if (warmups.length) series.forEach(item => item.warmups = warmups);
  return series;
}

export function weeklyWeightAverage(measurements: readonly WeightSample[]): ChartPoint[] {
  const ordered = measurements.map(measurement => ({ ...measurement, time: Date.parse(measurement.measuredAt) }))
    .sort((a, b) => a.time - b.time);
  let start = 0;
  let end = 0;
  let grams = 0;
  let pending = 0;
  return ordered.map(({ id, time, measuredAt }) => {
    const cutoff = time - 7 * millisecondsPerDay;
    while (start < end && ordered[start].time <= cutoff) {
      grams -= ordered[start].grams;
      pending -= Number(ordered[start].pending);
      start++;
    }
    while (end < ordered.length && ordered[end].time <= time) {
      grams += ordered[end].grams;
      pending += Number(ordered[end].pending);
      end++;
    }
    return { id, measuredAt, value: Math.round(grams / (end - start)) / 1000, pending: pending > 0 };
  });
}
