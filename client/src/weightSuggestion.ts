import type { ExerciseChoice } from './exerciseCatalog';
import { toDateInput } from './format';
import { maxSetGrams, type TrainingRecord, type TrainingSet } from './training';
import type { DayExercise } from './trainingPlans';
import { fromDisplayWeight, type UnitSystem } from './units';
import type { ViewRow } from './vault';

export interface WeightProfile {
  maxGrams: number;
  testedOn: string;
  reserve: number;
  // Preserve the equipment step in its original unit (e.g. exactly 5 lb).
  step: number;
  stepSystem: UnitSystem;
  reps: number;
  rangeKey: string;
}
export type SaveWeightProfile = (id: string, profile?: WeightProfile) => Promise<boolean>;

// Nuzzo et al. (2024), doi:10.1007/s40279-023-01937-7, Figs. 2–4.
// Mean reps to failure, starting at 90% 1RM and decreasing by 5 percentage points.
const curves = {
  general: [4.94, 7.15, 9.75, 12.37, 14.80, 17.11, 19.53, 22.43, 25.99],
  bench: [4.11, 6.23, 8.82, 11.51, 14.06, 16.59, 19.34, 22.79, 27.25],
  leg: [8.69, 10.69, 13.05, 15.79, 18.96, 22.59, 26.74],
};
type Model = keyof typeof curves;
export interface WeightTarget { model: Model; range?: number[] }

export function weightTarget(exercise: DayExercise, catalog?: ExerciseChoice): WeightTarget | undefined {
  if (catalog && catalog.tracking !== 'weight_reps') return;
  const block = exercise.targets[0]?.block;
  const item = block?.items.find(item => item.exerciseId === exercise.id);
  if (exercise.targets.length > 1 || (block && block.format !== 'sets') ||
      item?.loadLbByDivision || item?.durationSeconds || item?.durationSecondsRange || item?.distanceMeters) return;
  const override = exercise.override;
  const target = override?.reps || override?.repRange || override?.repsByRound ? override : item;
  if (target?.repsByRound) return;
  const model = catalog?.key === 'barbell-bench-press' ? 'bench' :
    catalog?.key === 'sled-leg-press' || catalog?.key === 'seated-machine-leg-press' ? 'leg' : 'general';
  return { model, range: target?.reps ? [target.reps, target.reps] : target?.repRange };
}

export function targetReps(range?: number[], profile?: WeightProfile) {
  if (profile?.rangeKey === (range?.join('-') ?? '')) return profile.reps;
  return range ? Math.round((range[0] + range[1]) / 2) : 10;
}

export function estimateWeight(model: Model, reps: number, profile: WeightProfile) {
  const { reserve, maxGrams, step, stepSystem } = profile;
  if (!Number.isInteger(reps) || reps < 5 || reps > 20 || !Number.isInteger(reserve) || reserve < 0 || reserve > 3 ||
      !(maxGrams > 0 && maxGrams <= maxSetGrams) || !(step > 0)) return;
  const means = curves[model];
  const possible = reps + reserve;
  const i = means.findIndex(value => value >= possible);
  if (i <= 0) return; // Never extrapolate.
  const fraction = (possible - means[i - 1]) / (means[i] - means[i - 1]);
  const percent = Math.round(90 - 5 * (i - 1 + fraction));
  const raw = maxGrams * percent / 100;
  const stepGrams = fromDisplayWeight(step, stepSystem) * 1000;
  const rounded = Math.round(raw / stepGrams) * stepGrams;
  const grams = Math.round(rounded);
  // Don't let a coarse step round up by more than one interval of the model.
  if (!(grams > 0 && grams < maxGrams && rounded <= raw + maxGrams * 0.05)) return;
  return { grams, rounded, percent, raw, stepGrams };
}

export function lastMatchingSet(rows: ViewRow<TrainingRecord>[], exerciseId: string, workoutId: string, before: number, range?: number[]) {
  let match: { set: TrainingSet; time: number } | undefined;
  for (const { id, local, conflict } of rows) {
    if (conflict || id === workoutId || local?.kind !== 'session' || local.exerciseId !== exerciseId) continue;
    const time = Date.parse(local.measuredAt);
    if (!(time <= before) || (match && time <= match.time)) continue;
    // A lighter extra set must not replace the last planned starting weight.
    const working = local.sets.filter(set => !set.warmup);
    for (let i = Math.min(working.length, local.workout?.plannedSets ?? working.length) - 1; i >= 0; i--) {
      const set = working[i];
      if (set.grams > 0 && (!range || set.reps >= range[0] && set.reps <= range[1])) {
        match = { set, time };
        break;
      }
    }
  }
  return match;
}

// The day preview and the first working set must agree about the exercise,
// rep range and date. A rep target chosen for an estimate isn't a plan range.
export function startingWeights(
  exercise: DayExercise & { workoutId?: string }, catalog: ExerciseChoice | undefined,
  history: ViewRow<TrainingRecord>[], profile: WeightProfile | undefined, workoutTime: Date,
) {
  const target = weightTarget(exercise, catalog);
  const before = Math.min(Date.now(), workoutTime.valueOf());
  if (!target || !Number.isFinite(before)) return;
  const latestDate = toDateInput(new Date(before).toISOString()).slice(0, 10);
  const match = lastMatchingSet(history, exercise.id, exercise.workoutId ?? '', before, target.range);
  const reps = targetReps(target.range, profile);
  const canEstimate = !target.range ||
    target.range[0] <= 20 && target.range[1] >= (target.model === 'leg' ? 6 : 5);
  const estimate = profile && profile.testedOn <= latestDate && canEstimate
    ? estimateWeight(target.model, reps, profile) : undefined;
  return { exercise, target, latestDate, profile, match, reps, canEstimate, estimate };
}

export type StartingWeights = NonNullable<ReturnType<typeof startingWeights>>;
