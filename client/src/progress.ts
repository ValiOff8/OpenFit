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
  unit: 'kg' | 'lb' | 'reps' | 'sets';
  points: ChartPoint[];
}

type WeightSample = Omit<ChartPoint, 'value'> & { grams: number };

export const millisecondsPerDay = 86_400_000;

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
