import { parseWeightGrams, weightInput, type UnitSystem } from './units';

export interface Exercise {
  kind: 'exercise';
  name: string;
  muscleGroup?: string;
}

export interface TrainingSet {
  grams: number;
  reps: number;
}

export interface TrainingEntry {
  kind: 'session';
  exerciseId: string;
  measuredAt: string;
  sets: TrainingSet[];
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
}

export interface TrainingDay {
  name: string;
  exerciseIds: string[];
  // Each entry belongs to the exercise at the same position in this saved day.
  targets?: (ExerciseTargets | null)[];
  template?: { planId: string; sessionId: string };
}

export interface SetDraft { id: string; weight: string; weightSystem: UnitSystem; reps: string }
export const blankSet = (): SetDraft => ({ id: crypto.randomUUID(), weight: '', weightSystem: 'metric', reps: '' });

export function editSet(set: TrainingSet): SetDraft {
  return { ...blankSet(), weight: weightInput(set.grams, 'metric'), reps: String(set.reps) };
}

export const maxSets = 30;
export const maxReps = 1000;
export const maxSetGrams = 500_000;
export const maxExerciseName = 64;
export const maxDayExercises = 100;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSet(set: unknown): set is TrainingSet {
  if (!set || typeof set !== 'object') return false;
  const { grams, reps } = set as TrainingSet;
  return Number.isInteger(grams) && grams >= 0 && grams <= maxSetGrams &&
    Number.isInteger(reps) && reps >= 1 && reps <= maxReps;
}

export function parseSets(drafts: SetDraft[]): TrainingSet[] | null {
  const sets = drafts.map(set => ({
    grams: parseWeightGrams(set.weight, set.weightSystem), reps: /^\d{1,4}$/.test(set.reps) ? Number(set.reps) : NaN,
  }));
  return sets.length && sets.length <= maxSets && sets.every(isSet) ? sets : null;
}

export function isExerciseTarget(value: unknown): value is ExerciseTargets {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { sets, reps, repRange, repsByRound, restSeconds } = value as ExerciseTargets;
  const validReps = (n: number) => Number.isInteger(n) && n >= 1 && n <= maxReps;
  return [sets, reps, repRange, repsByRound, restSeconds].some(field => field !== undefined) &&
    (sets === undefined || Number.isInteger(sets) && sets >= 1 && sets <= maxSets) &&
    (restSeconds === undefined || Number.isSafeInteger(restSeconds) && restSeconds >= 0) &&
    (reps === undefined || validReps(reps)) &&
    (repRange === undefined || Array.isArray(repRange) && repRange.length === 2 && repRange.every(validReps) && repRange[0] <= repRange[1]) &&
    (repsByRound === undefined || Array.isArray(repsByRound) && repsByRound.length >= 2 && repsByRound.length <= maxSets && repsByRound.every(validReps)) &&
    [reps, repRange, repsByRound].filter(field => field !== undefined).length <= 1;
}

export function isTrainingDay(value: unknown): value is TrainingDay {
  if (!value || typeof value !== 'object') return false;
  const { name, exerciseIds, targets, template } = value as TrainingDay;
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= maxExerciseName &&
    (template === undefined || !!template && typeof template.planId === 'string' && /^[a-z0-9-]{1,64}$/.test(template.planId) &&
      typeof template.sessionId === 'string' && /^[a-z0-9-]{1,64}$/.test(template.sessionId)) &&
    Array.isArray(exerciseIds) && exerciseIds.length > 0 && exerciseIds.length <= maxDayExercises &&
    exerciseIds.every(id => typeof id === 'string' && uuid.test(id)) && new Set(exerciseIds).size === exerciseIds.length &&
    (targets === undefined || Array.isArray(targets) && targets.length === exerciseIds.length &&
      targets.every(target => target === null || isExerciseTarget(target)));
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
    typeof record.measuredAt === 'string' && Number.isFinite(Date.parse(record.measuredAt)) &&
    Array.isArray(record.sets) && record.sets.length > 0 && record.sets.length <= maxSets &&
    record.sets.every(isSet);
}

export function highestWeight(entry: TrainingEntry) {
  return Math.max(...entry.sets.map(set => set.grams));
}
