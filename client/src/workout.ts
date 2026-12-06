import { toDateInput } from './format';
import { blankSet, editSet, type RecordedExercise, type SetDraft, type TrainingEntry } from './training';
import type { DayExercise } from './trainingPlans';

export interface ExerciseDraft extends DayExercise {
  workoutId: string;
  sets: SetDraft[];
  cursor: string;
}

// Keep the original exercise order/targets independently of later template edits.
// Each saved set is paired with its input id, including when another row is incomplete.
export interface WorkoutDraft {
  version: 1;
  name: string;
  date: string | null;
  startedAt: string;
  selected: string;
  entries: ExerciseDraft[];
  saved: Record<string, { entry: TrainingEntry | null; stamp: string | null; setIds: string[] }>;
}

export function workoutEntry(exercise: DayExercise, previous?: RecordedExercise): ExerciseDraft {
  return { ...exercise, workoutId: previous?.id ?? crypto.randomUUID(),
    sets: previous ? previous.entry.sets.map(editSet) : [blankSet()], cursor: '' };
}

export function beginWorkout(name: string, exercises: DayExercise[], day?: string, recorded?: RecordedExercise[]): WorkoutDraft {
  const startedAt = recorded?.[0]?.entry.measuredAt ?? new Date().toISOString();
  const local = toDateInput(startedAt);
  const saved: WorkoutDraft['saved'] = {};
  const entries = exercises.map(exercise => {
    const previous = recorded?.find(record => record.entry.exerciseId === exercise.id);
    const draft = workoutEntry(exercise, previous);
    if (previous) saved[draft.workoutId] = { entry: previous.entry, stamp: previous.stamp, setIds: draft.sets.map(set => set.id) };
    return draft;
  });
  return { version: 1, name, startedAt, entries, saved, selected: entries[0].id,
    date: day && day !== local.slice(0, 10) ? day + local.slice(10) : null };
}
