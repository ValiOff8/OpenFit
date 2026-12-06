import { toDateInput } from './format';
import { blankSet, editSet, maxDayExercises, type Exercise, type RecordedExercise, type SetDraft, type TrainingDay, type TrainingEntry, type TrainingRecord } from './training';
import { planCatalog, sessionExercises, type DayExercise } from './trainingPlans';
import type { ViewRow } from './vault';

type WorkoutSource = { dayId: string } | NonNullable<TrainingDay['template']>;
export interface WorkoutAddition { permanent: boolean; custom?: Exercise }

export interface ExerciseDraft extends DayExercise {
  workoutId: string;
  sets: SetDraft[];
  cursor: string;
}

// Keep the original exercise order/targets independently of later template edits.
// Each saved set is paired with its input id, including when another row is incomplete.
export interface WorkoutDraft {
  version: 1;
  completedId?: string;
  source?: WorkoutSource;
  name: string;
  date: string | null;
  startedAt: string;
  selected: string;
  entries: ExerciseDraft[];
  saved: Record<string, { entry: TrainingEntry | null; stamp: string | null; setIds: string[] }>;
}

// Resolve the original day against the latest edits, never against the current
// calendar or the workout entries (which may contain one-time additions).
export function workoutDay(source: WorkoutSource | undefined, days: ViewRow<TrainingDay>[])
  : { id?: string; day: TrainingDay } | undefined {
  if (!source) return;
  if ('dayId' in source) {
    const row = days.find(item => item.id === source.dayId);
    if (row?.local && !row.conflict) return { id: row.id, day: row.local };
    return;
  }
  const matches = days.filter(row => [row.local, row.remote, row.previous].some(day =>
    day?.template?.planId === source.planId && day.template.sessionId === source.sessionId));
  if (matches.length) {
    const [row] = matches;
    if (matches.length === 1 && row.local && !row.conflict) return { id: row.id, day: row.local };
    return;
  }
  const session = planCatalog.sessions[source.sessionId];
  if (session && planCatalog.plans.some(plan => plan.id === source.planId && plan.sessionIds.includes(source.sessionId))) {
    return { day: { name: session.name, exerciseIds: sessionExercises(session), template: source } };
  }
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
    completedId: recorded?.[0]?.entry.workout?.id,
    date: day && day !== local.slice(0, 10) ? day + local.slice(10) : null };
}

export interface RecordedWorkout {
  key: string;
  measuredAt: string;
  name?: string;
  exercises: RecordedExercise[];
}

export function recordedWorkouts(rows: ViewRow<TrainingRecord>[], day?: string): RecordedWorkout[] {
  const groups = new Map<string, RecordedExercise[]>();
  for (const { id, local, stamp } of rows) {
    if (local?.kind !== 'session' || day && toDateInput(local.measuredAt).slice(0, 10) !== day) continue;
    const key = (local.workout?.id ?? 'legacy') + '/' + local.measuredAt;
    const group = groups.get(key) ?? [];
    group.push({ id, entry: local, stamp });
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
