import { toDateInput } from '../../shared/utilities/format';
import { countSets, describeSets, editSet, maxDayExercises, parseSets, type Exercise, type RecordedExercise, type SetDraft, type TrainingDay, type TrainingEntry, type TrainingRecord } from '../training/training';
import type { DayExercise } from '../plans/trainingPlans';
import type { SavedRecord } from '../../shared/records';
import type { WorkoutSuggestion } from './weightSuggestion';

export class WorkoutChangedError extends Error {}

type WorkoutSource = { dayId: string } | NonNullable<TrainingDay['template']>;
export interface WorkoutAddition { custom?: Exercise }

export interface ExerciseDraft extends DayExercise {
  workoutId: string;
  plannedSets?: number;
  added?: boolean;
  done: boolean;
  sets: SetDraft[];
  // Only logged sets enter history. An edit has the id of its original set
  // and can be staged in front of an unfinished new set.
  inputs: SetDraft[];
  extraOpen?: boolean;
  suggestion?: WorkoutSuggestion;
}

export interface WorkoutDraft {
  version: 2;
  completedId?: string;
  source?: WorkoutSource;
  name: string;
  date: string | null;
  startedAt: string;
  selected: string;
  overview: boolean;
  entries: ExerciseDraft[];
  saved: Record<string, { entry: TrainingEntry | null; stamp: string | null; setIds: string[] }>;
}

export function setTarget(exercise: DayExercise) {
  const block = exercise.targets[0]?.block;
  if (exercise.targets.length > 1 || block && block.format !== 'sets') return;
  return exercise.override?.sets ?? block?.items.find(row => row.exerciseId === exercise.id)?.sets;
}

export function exerciseResult(sets: readonly { warmup?: boolean }[], planned?: number) {
  const { working, warmups } = countSets(sets);
  if (!planned) return describeSets({ working, warmups });
  return Math.min(working, planned) + ' of ' + planned + (planned === 1 ? ' set' : ' sets') +
    (working > planned ? ' + ' + (working - planned) + ' extra' : '') +
    (warmups ? ' · ' + warmups + (warmups === 1 ? ' warm-up' : ' warm-ups') : '');
}

export function reached(entry: ExerciseDraft) {
  return !!entry.plannedSets && countSets(entry.sets).working >= entry.plannedSets;
}

export function hasInput(entry: ExerciseDraft) {
  return entry.inputs.some(input => input.weight || input.reps || entry.sets.some(set => set.id === input.id));
}

export function workoutEntry(exercise: DayExercise, previous?: RecordedExercise): ExerciseDraft {
  return { ...exercise, workoutId: previous?.id ?? crypto.randomUUID(),
    plannedSets: previous?.entry.workout?.plannedSets ?? setTarget(exercise),
    added: previous?.entry.workout?.added, done: !!previous, inputs: [],
    sets: previous ? previous.entry.sets.map(editSet) : [] };
}

export function updateWorkoutExercises(workout: WorkoutDraft, planned: DayExercise[]) {
  const existing = new Map(workout.entries.map(entry => [entry.id, entry]));
  const retained = new Set(workout.entries
    .filter(entry => entry.added || entry.sets.length || hasInput(entry))
    .map(entry => entry.id));
  // Reserve room for all workout-only exercises and work in progress, even at the exercise limit.
  let available = maxDayExercises - retained.size;
  const entries: ExerciseDraft[] = [];
  for (const exercise of planned) {
    const entry = existing.get(exercise.id);
    existing.delete(exercise.id);
    if (entry && retained.has(entry.id)) {
      entries.push(entry);
    } else if (available > 0) {
      available--;
      if (entry) {
        entry.name = exercise.name;
        entry.targets = exercise.targets;
        entry.override = exercise.override;
        entry.plannedSets = setTarget(exercise);
      }
      entries.push(entry ?? workoutEntry(exercise));
    }
  }
  for (const entry of existing.values()) {
    if (retained.has(entry.id)) entries.push(entry);
  }
  workout.entries = entries;
  if (!entries.some(entry => entry.id === workout.selected)) {
    workout.selected = entries[0]?.id ?? '';
    workout.overview = true;
  }
}

type LegacyDraft = Omit<WorkoutDraft, 'entries' | 'overview' | 'version'> & {
  version: 1;
  entries: (DayExercise & { workoutId: string; sets: SetDraft[]; cursor: string })[];
};

// Version 1 auto-saved complete inputs. Resume with their saved values intact
// and keep incomplete inputs (including edits) outside history until confirmed.
export function resumeWorkout(draft: WorkoutDraft | LegacyDraft): WorkoutDraft {
  if (draft.version === 2) return draft;
  if (draft.version !== 1) throw new Error('Unknown workout version. Update OpenFit to resume.');
  const entries = draft.entries.map(({ cursor, sets, ...entry }) => {
    const previous = draft.saved[entry.workoutId];
    const logged = previous?.entry?.sets.map((set, i) => ({ ...editSet(set), id: previous.setIds[i] })) ?? [];
    const inputs = sets.filter(set => {
      const old = previous?.entry?.sets[previous.setIds.indexOf(set.id)];
      if (!old) return set.weight || set.reps;
      const value = parseSets([set])?.[0];
      return value?.grams !== old.grams || value?.reps !== old.reps || value?.warmup !== old.warmup;
    });
    const pinned = inputs.findIndex(set => set.id === cursor);
    if (pinned > 0) inputs.unshift(...inputs.splice(pinned, 1));
    return { ...entry, plannedSets: setTarget(entry), done: false, sets: logged, inputs };
  });
  return { ...draft, version: 2, overview: false, entries };
}

export function beginWorkout(name: string, exercises: DayExercise[], day?: string, recorded?: RecordedExercise[]): WorkoutDraft {
  const startedAt = recorded?.[0]?.entry.measuredAt ?? new Date().toISOString();
  const localDate = toDateInput(startedAt);
  const saved: WorkoutDraft['saved'] = {};
  const entries = exercises.map(exercise => {
    const previous = recorded?.find(record => record.entry.exerciseId === exercise.id);
    const draft = workoutEntry(exercise, previous);
    if (previous) saved[draft.workoutId] = { entry: previous.entry, stamp: previous.stamp, setIds: draft.sets.map(set => set.id) };
    return draft;
  });
  return { version: 2, overview: true, name, startedAt, entries, saved, selected: entries[0].id,
    completedId: recorded?.[0]?.entry.workout?.id,
    date: day && day !== localDate.slice(0, 10) ? day + localDate.slice(10) : null };
}

export interface RecordedWorkout {
  key: string;
  measuredAt: string;
  name?: string;
  exercises: RecordedExercise[];
}

export function recordedWorkouts(rows: SavedRecord<TrainingRecord>[], day?: string): RecordedWorkout[] {
  const groups = new Map<string, RecordedExercise[]>();
  for (const { id, data, stamp } of rows) {
    if (data.kind !== 'session' || day && toDateInput(data.measuredAt).slice(0, 10) !== day) continue;
    const key = (data.workout?.id ?? 'legacy') + '/' + data.measuredAt;
    const group = groups.get(key) ?? [];
    group.push({ id, entry: data, stamp });
    groups.set(key, group);
  }
  const workouts: RecordedWorkout[] = [];
  for (const [key, group] of groups) {
    // Old workouts share an exact timestamp. If ambiguous, expose all rows
    // separately so reopening one cannot drop or merge duplicate exercises.
    const unique = new Set(group.map(row => row.entry.exerciseId));
    const parts = unique.size === group.length && group.length <= maxDayExercises ? [group] : group.map(row => [row]);
    for (const exercises of parts) {
      exercises.sort((a, b) => (a.entry.workout?.position ?? 0) - (b.entry.workout?.position ?? 0));
      const first = exercises[0];
      workouts.push({ key: parts.length > 1 ? first.id : key, name: first.entry.workout?.name,
        measuredAt: first.entry.measuredAt, exercises });
    }
  }
  return workouts.sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));
}
