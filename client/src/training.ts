export interface Exercise {
  kind: 'exercise';
  name: string;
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

export type TrainingRecord = Exercise | TrainingEntry;

export const maxSets = 30;
export const maxExerciseName = 64;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSet(set: unknown): set is TrainingSet {
  if (!set || typeof set !== 'object') return false;
  const { grams, reps } = set as TrainingSet;
  return Number.isInteger(grams) && grams >= 0 && grams <= 500_000 &&
    Number.isInteger(reps) && reps >= 1 && reps <= 1000;
}

export function isTrainingRecord(value: unknown): value is TrainingRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as TrainingRecord;
  if (record.kind === 'exercise') {
    return typeof record.name === 'string' && record.name.length > 0 &&
      record.name.length <= maxExerciseName && record.name.trim() === record.name;
  }
  return record.kind === 'session' && typeof record.exerciseId === 'string' && uuid.test(record.exerciseId) &&
    typeof record.measuredAt === 'string' && Number.isFinite(Date.parse(record.measuredAt)) &&
    Array.isArray(record.sets) && record.sets.length > 0 && record.sets.length <= maxSets &&
    record.sets.every(isSet);
}

export function highestWeight(entry: TrainingEntry) {
  return Math.max(...entry.sets.map(set => set.grams));
}
