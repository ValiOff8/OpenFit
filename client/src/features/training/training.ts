import { parseWeightGrams, weightInput, type UnitSystem } from '../settings/units';

export interface Exercise {
  kind: 'exercise';
  name: string;
  muscleGroup?: string;
}

export interface TrainingSet {
  grams: number;
  reps: number;
  warmup?: true;
}

// Written on Finish. Older entries have no durable workout identity.
export interface CompletedWorkout {
  id: string;
  name: string;
  position: number;
  plannedSets?: number;
  added?: true;
}

export interface TrainingEntry {
  kind: 'session';
  exerciseId: string;
  measuredAt: string;
  sets: TrainingSet[];
  workout?: CompletedWorkout;
}

export interface WorkoutChange {
  id: string;
  entry: TrainingEntry | null;
  stamp: string | null;
}

export interface RecordedExercise {
  id: string;
  entry: TrainingEntry;
  stamp: string;
}

export type TrainingRecord = Exercise | TrainingEntry;

export interface ExerciseTargets {
  sets?: number;
  reps?: number;
  repRange?: number[];
  repsByRound?: number[];
  restSeconds?: number;
  durationSeconds?: number;
}

export interface TrainingDay {
  name: string;
  exerciseIds: string[];
  icon?: string;
  rest?: true;
  weekly?: true;
  // Each entry belongs to the exercise at the same position in this saved day.
  targets?: (ExerciseTargets | null)[];
  template?: { planId: string; sessionId: string };
}

// The schedule and its individually editable days share the encrypted day collection.
// Each occurrence of a workout has its own ID, including repeated template sessions.
export const scheduleId = '006b3dd3-35dd-4f58-bf38-51aef6b641e5';
export interface WeekSchedule {
  planId: string;
  slots: string[];
  startDate: string;
  // Reuse a template's day records on its next application. Another device may still reference its last schedule.
  inactiveSlots?: Record<string, string[]>;
}
export interface DayChange { id: string; day: TrainingDay | null; stamp: string | null }

export interface SetDraft { id: string; weight: string; weightSystem: UnitSystem; reps: string; warmup?: boolean }
export const blankSet = (): SetDraft => ({ id: crypto.randomUUID(), weight: '', weightSystem: 'metric', reps: '' });

export function editSet(set: TrainingSet): SetDraft {
  return { ...blankSet(), weight: weightInput(set.grams, 'metric'), reps: String(set.reps), warmup: set.warmup };
}

export function countSets(sets: readonly { warmup?: boolean }[]) {
  const warmups = sets.filter(set => set.warmup).length;
  return { working: sets.length - warmups, warmups };
}

export function numberedSets<T extends { warmup?: boolean }>(sets: readonly T[]) {
  let working = 0;
  let warmups = 0;
  return sets.map(set => {
    const ordinal = set.warmup ? ++warmups : ++working;
    return { set, ordinal, label: (set.warmup ? 'Warm-up ' : 'Set ') + ordinal };
  });
}

export function describeSets({ working, warmups }: ReturnType<typeof countSets>) {
  const work = working + (warmups ? ' working' : '') + (working === 1 ? ' set' : ' sets');
  return warmups ? work + ' · ' + warmups + (warmups === 1 ? ' warm-up' : ' warm-ups') : work;
}

export const maxSets = 30;
export const maxReps = 1000;
export const maxSetGrams = 500_000;
export const maxExerciseName = 64;
export const maxDayExercises = 100;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRecordId = (id: unknown): id is string => typeof id === 'string' && uuid.test(id);

function isSet(set: unknown): set is TrainingSet {
  if (!set || typeof set !== 'object') return false;
  const { grams, reps, warmup } = set as TrainingSet;
  return Number.isInteger(grams) && grams >= 0 && grams <= maxSetGrams &&
    Number.isInteger(reps) && reps >= 1 && reps <= maxReps &&
    (warmup === undefined || warmup === true);
}

export function parseSets(drafts: SetDraft[]): TrainingSet[] | null {
  const sets = drafts.map(set => ({
    grams: parseWeightGrams(set.weight, set.weightSystem), reps: /^\d{1,4}$/.test(set.reps) ? Number(set.reps) : NaN,
    ...(set.warmup ? { warmup: true as const } : {}),
  }));
  return sets.length && sets.length <= maxSets && sets.every(isSet) ? sets : null;
}

export function isExerciseTarget(value: unknown): value is ExerciseTargets {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { sets, reps, repRange, repsByRound, restSeconds, durationSeconds } = value as ExerciseTargets;
  const validReps = (n: number) => Number.isInteger(n) && n >= 1 && n <= maxReps;
  return [sets, reps, repRange, repsByRound, restSeconds, durationSeconds].some(field => field !== undefined) &&
    (durationSeconds === undefined || Number.isSafeInteger(durationSeconds) && durationSeconds > 0) &&
    (sets === undefined || Number.isInteger(sets) && sets >= 1 && sets <= maxSets) &&
    (restSeconds === undefined || Number.isSafeInteger(restSeconds) && restSeconds >= 0) &&
    (reps === undefined || validReps(reps)) &&
    (repRange === undefined || Array.isArray(repRange) && repRange.length === 2 && repRange.every(validReps) && repRange[0] <= repRange[1]) &&
    (repsByRound === undefined || Array.isArray(repsByRound) && repsByRound.length >= 2 && repsByRound.length <= maxSets && repsByRound.every(validReps)) &&
    [reps, repRange, repsByRound].filter(field => field !== undefined).length <= 1;
}

export function isTrainingDay(value: unknown): value is TrainingDay {
  if (!value || typeof value !== 'object') return false;
  const { name, exerciseIds, targets, template, weekly, rest, icon } = value as TrainingDay;
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= maxExerciseName &&
    (weekly === undefined || weekly === true) && (rest === undefined || rest === true) &&
    (icon === undefined || typeof icon === 'string' && /^[a-z-]{1,32}$/.test(icon)) &&
    (template === undefined || !!template && typeof template.planId === 'string' && /^[a-z0-9-]{1,64}$/.test(template.planId) &&
      typeof template.sessionId === 'string' && /^[a-z0-9-]{1,64}$/.test(template.sessionId)) &&
    Array.isArray(exerciseIds) && (weekly || exerciseIds.length > 0) && exerciseIds.length <= maxDayExercises &&
    exerciseIds.every(id => typeof id === 'string' && uuid.test(id)) && new Set(exerciseIds).size === exerciseIds.length &&
    (targets === undefined || Array.isArray(targets) && targets.length === exerciseIds.length &&
      targets.every(target => target === null || isExerciseTarget(target)));
}

export function isWeekSchedule(value: unknown): value is WeekSchedule {
  if (!value || typeof value !== 'object') return false;
  const { planId, slots, startDate, inactiveSlots } = value as WeekSchedule;
  const validPlan = (id: string) => typeof id === 'string' && /^[a-z0-9-]{0,64}$/.test(id);
  const validSlots = (ids: string[]) => Array.isArray(ids) && ids.length <= 31 &&
    ids.every(id => typeof id === 'string' && uuid.test(id) && id !== scheduleId);
  if (!validPlan(planId) || !validSlots(slots)) return false;
  if (typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return false;
  const date = new Date(startDate + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== startDate) return false;
  if (inactiveSlots !== undefined) {
    if (!inactiveSlots || typeof inactiveSlots !== 'object' || Array.isArray(inactiveSlots)) return false;
    if (!Object.entries(inactiveSlots).every(([id, ids]) => id !== planId && validPlan(id) && validSlots(ids))) return false;
  }
  const ids = [...slots, ...Object.values(inactiveSlots ?? {}).flat()];
  return new Set(ids).size === ids.length;
}

export function isTrainingRecord(value: unknown): value is TrainingRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as TrainingRecord;
  if (record.kind === 'exercise') {
    return typeof record.name === 'string' && record.name.length > 0 &&
      record.name.length <= maxExerciseName && record.name.trim() === record.name &&
      (record.muscleGroup === undefined || typeof record.muscleGroup === 'string' && record.muscleGroup.length <= maxExerciseName);
  }
  return record.kind === 'session' && typeof record.exerciseId === 'string' && uuid.test(record.exerciseId) &&
    (record.workout === undefined || !!record.workout && typeof record.workout.id === 'string' &&
      uuid.test(record.workout.id) && typeof record.workout.name === 'string' &&
      record.workout.name.length > 0 && record.workout.name.length <= maxExerciseName &&
      (record.workout.plannedSets === undefined || Number.isInteger(record.workout.plannedSets) &&
        record.workout.plannedSets >= 1 && record.workout.plannedSets <= maxSets) &&
      (record.workout.added === undefined || record.workout.added === true) &&
      Number.isInteger(record.workout.position) && record.workout.position >= 0 && record.workout.position < maxDayExercises) &&
    typeof record.measuredAt === 'string' && Number.isFinite(Date.parse(record.measuredAt)) &&
    Array.isArray(record.sets) && record.sets.length > 0 && record.sets.length <= maxSets &&
    record.sets.every(isSet);
}
