import type { ExerciseChoice } from '../training/exerciseCatalog';
import { displayLocale, toDateInput } from '../../shared/utilities/format';
import { maxSetGrams, parseSets, type TrainingRecord, type TrainingSet } from '../training/training';
import type { DayExercise } from '../plans/trainingPlans';
import { fromDisplayWeight, toDisplayWeight, weightUnit, type UnitSystem } from '../settings/units';
import type { SavedRecord } from '../../shared/records';
import type { ExerciseDraft } from './workout';

export const defaultReserve = 0;
export const reserveOptions = [0, 1, 2, 3].map(value => ({ value, label: value === 1 ? '1 rep' : value + ' reps' }));

export interface Equipment {
  // Preserve the equipment step in its original unit (e.g. exactly 5 lb).
  step: number;
  stepSystem: UnitSystem;
  bar?: number;
}

export interface WeightProfile extends Equipment {
  maxGrams: number;
  testedOn: string;
  reserve: number;
  reps: number;
  rangeKey: string;
}
export type SaveWeightProfile = (id: string, profile?: WeightProfile) => Promise<boolean>;

// Kept in the active exercise draft only. A set-derived estimate is never a tested maximum.
export interface ReferenceSet {
  grams: number;
  reps: number;
  origin: 'first' | 'history' | 'manual';
  time?: number;
}
export interface WorkoutEstimate extends Equipment {
  source: ReferenceSet;
  left: number;
}
export interface WorkoutSuggestion {
  estimate?: WorkoutEstimate;
  skipped?: boolean;
  reps?: number;
  reserve?: number;
}
export function defaultEquipment(system: UnitSystem, barbell: boolean): Equipment {
  const metric = system === 'metric';
  return { step: metric ? 2.5 : 5, stepSystem: system, bar: barbell ? (metric ? 20 : 45) : undefined };
}
export function barOptions(system: UnitSystem) {
  return (system === 'metric' ? [20, 15] : [45, 35]).map(value =>
    ({ value, label: value + (system === 'metric' ? ' kg' : ' lb') }));
}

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

function percentage(model: Model, reps: number, reserve: number) {
  if (!Number.isInteger(reps) || reps < 5 || reps > 20 || !Number.isInteger(reserve) || reserve < 0 || reserve > 3) return;
  const means = curves[model];
  const possible = reps + reserve;
  const i = means.findIndex(value => value >= possible);
  if (i <= 0) return; // Never extrapolate.
  const fraction = (possible - means[i - 1]) / (means[i] - means[i - 1]);
  return Math.round(90 - 5 * (i - 1 + fraction));
}

export function estimateMax(model: Model, set: TrainingSet, left: number) {
  const percent = percentage(model, set.reps, left);
  if (!percent || set.warmup || !(set.grams > 0)) return;
  const grams = set.grams * 100 / percent;
  if (grams <= maxSetGrams) return grams;
}

const maximumNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 1 });
export function formatEstimatedMax(grams: number) {
  return maximumNumber.format(toDisplayWeight(grams / 1000)) + ' ' + weightUnit.value;
}

// Work in the units printed on the plates. Do not invent a pair of plates for a custom increment.
export function barLoad(rounded: number, equipment: Equipment) {
  const metric = equipment.stepSystem === 'metric';
  const bar = equipment.bar ?? (metric ? 20 : 45);
  const total = toDisplayWeight(rounded / 1000, equipment.stepSystem);
  const perSide = (total - bar) / 2;
  const smallest = metric ? 1.25 : 2.5;
  const units = Math.round(perSide / smallest);
  if (units < 0 || !Number.isFinite(units) || Math.abs(perSide - units * smallest) > 0.00001) return;
  const sizes = metric ? [20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 10, 5, 2.5];
  const plates: number[] = [];
  const labels: string[] = [];
  let rest = units * smallest;
  sizes.forEach((value, index) => {
    const count = Math.floor(rest / value);
    if (!count) return;
    rest -= count * value;
    plates.push(...Array(count).fill(index));
    labels.push((count > 1 ? count + ' × ' : '') + value);
  });
  return { bar, unit: metric ? 'kg' : 'lb', plates, label: labels.join(' + ') };
}

export function estimateWeight(model: Model, reps: number, profile: Equipment & { maxGrams: number; reserve: number }) {
  const { reserve, maxGrams, step, stepSystem } = profile;
  const percent = percentage(model, reps, reserve);
  if (!percent || !(maxGrams > 0 && maxGrams <= maxSetGrams) || !(step > 0)) return;
  const raw = maxGrams * percent / 100;
  const stepGrams = fromDisplayWeight(step, stepSystem) * 1000;
  const rounded = Math.round(raw / stepGrams) * stepGrams;
  const grams = Math.round(rounded);
  // Don't let a coarse step round up by more than one interval of the model.
  if (!(grams > 0 && grams < maxGrams && rounded <= raw + maxGrams * 0.05)) return;
  return { grams, rounded, percent, raw, stepGrams };
}

export function lastMatchingSet(rows: SavedRecord<TrainingRecord>[], exerciseId: string, workoutId: string, before: number, range?: number[]) {
  let match: { set: TrainingSet; time: number } | undefined;
  for (const { id, data } of rows) {
    if (id === workoutId || data.kind !== 'session' || data.exerciseId !== exerciseId) continue;
    const time = Date.parse(data.measuredAt);
    if (!(time <= before) || (match && time <= match.time)) continue;
    // A lighter extra set must not replace the last planned starting weight.
    const working = data.sets.filter(set => !set.warmup);
    for (let i = Math.min(working.length, data.workout?.plannedSets ?? working.length) - 1; i >= 0; i--) {
      const set = working[i];
      if (set.grams > 0 && (!range || set.reps >= range[0] && set.reps <= range[1])) {
        match = { set, time };
        break;
      }
    }
  }
  return match;
}

function repTargets(target: WeightTarget) {
  const [low, high] = target.range ?? [5, 20];
  const first = Math.max(low, target.model === 'leg' ? 6 : 5);
  return Array.from({ length: Math.min(20, high) - first + 1 }, (_, i) => first + i);
}

function sameSet(a: ReferenceSet, b?: ReferenceSet) {
  return b && a.origin === b.origin && a.time === b.time && a.grams === b.grams && a.reps === b.reps;
}

export function startingWeights(
  exercise: ExerciseDraft, catalog: ExerciseChoice | undefined,
  history: SavedRecord<TrainingRecord>[], saved: WeightProfile | undefined, workoutTime: Date,
) {
  const target = weightTarget(exercise, catalog);
  const before = Math.min(Date.now(), workoutTime.valueOf());
  if (!target || !Number.isFinite(before)) return;
  const latestDate = toDateInput(new Date(before).toISOString()).slice(0, 10);
  const choice = exercise.suggestion;
  const candidate = saved ? undefined : choice?.estimate;
  const first = exercise.sets.find(set => !set.warmup);
  const match = lastMatchingSet(history, exercise.id, exercise.workoutId, before, target.range);
  // A set outside today's plan can inform the estimate, but its weight isn't a matching starting weight.
  const useHistory = !saved && target.range && (!first || candidate?.source.origin === 'history');
  const previous = match ?? (useHistory ? lastMatchingSet(history, exercise.id, exercise.workoutId, before, [5, 20]) : undefined);
  const prior: ReferenceSet | undefined = previous && { ...previous.set, origin: 'history', time: previous.time };
  const logged = first && parseSets([first])?.[0];
  const source: ReferenceSet | undefined = logged ? { ...logged, origin: 'first' } : prior;
  // An edit, a deletion or a backdated workout can invalidate the original reference.
  const validSource = candidate && (candidate.source.origin === 'manual' ||
    sameSet(candidate.source, candidate.source.origin === 'history' ? prior : source));
  const inferred = validSource && estimateMax(target.model, candidate.source, candidate.left);
  const temporary = inferred ? candidate : undefined;
  const targets = repTargets(target);
  const canEstimate = targets.length > 0;
  const preferred = choice?.reps ?? targetReps(target.range, saved);
  const reps = !canEstimate || targets.includes(preferred) ? preferred : targets[Math.floor(targets.length / 2)];
  const reserve = choice?.reserve ?? defaultReserve;
  const profile = saved && { ...saved, reserve };
  const load = profile && profile.testedOn <= latestDate ? profile :
    temporary && inferred ? { ...temporary, maxGrams: inferred, reserve } : undefined;
  const estimate = load && canEstimate ? estimateWeight(target.model, reps, load) : undefined;
  return { exercise, target, latestDate, profile, match, reps, targets, canEstimate, estimate, source,
    temporary, load, reserve, barbell: !!catalog?.barbell };
}

export type StartingWeights = NonNullable<ReturnType<typeof startingWeights>>;
