import { availableExercises, exerciseOptionLabel } from '../training/exerciseCatalog';
import { displayLocale } from '../../shared/utilities/format';
import type { TrainingDay, TrainingRecord, WeekSchedule } from '../training/training';
import { dayExercise, exerciseItems, planCatalog, sessionExercises, type DayExercise, type PlanTemplate } from './trainingPlans';
import type { SavedRecord } from '../../shared/records';
import { beginWorkout, type WorkoutDraft } from '../workouts/workout';

export interface TrainingDayChoice {
  value: string;
  day: TrainingDay;
  personal?: { row: SavedRecord<TrainingDay>; day: TrainingDay };
  exercises: DayExercise[];
  disabled: boolean;
}

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function templateDays(plan?: PlanTemplate): TrainingDay[] {
  const slots = plan ? plan.schedule?.days ?? [] : weekdays.map(() => null);
  return slots.map(id => {
    if (!id || !plan) return { name: 'Rest day', weekly: true, rest: true, exerciseIds: [] };
    const session = planCatalog.sessions[id];
    const exerciseIds = sessionExercises(session);
    const day: TrainingDay = { name: session.name, weekly: true, exerciseIds, template: { planId: plan.id, sessionId: id } };
    const targets = exerciseIds.map(exerciseId => {
      const items = exerciseItems(session, exerciseId);
      if (items.length !== 1 || items[0].block.format !== 'sets') return null;
      const { sets, reps, repRange, durationSeconds } = items[0].item;
      return sets || reps || repRange || durationSeconds ? { sets, reps, repRange, durationSeconds } : null;
    });
    if (targets.some(Boolean)) day.targets = targets;
    return day;
  });
}

export type TrainingPlanView = ReturnType<typeof trainingPlanView>;

export function trainingPlanView(plan: PlanTemplate | undefined, layout: WeekSchedule | undefined,
  rows: SavedRecord<TrainingDay>[], training: SavedRecord<TrainingRecord>[]) {
  const exercises = new Map(availableExercises(training).map(item => [item.id, { id: item.id, name: exerciseOptionLabel(item) }]));
  const personalDays = rows.flatMap(row => {
    const day = row.data;
    return !day.weekly ? [{ row, day }] : [];
  }).sort((a, b) => a.day.name.localeCompare(b.day.name, displayLocale) || a.row.id.localeCompare(b.row.id));

  function choice(value: string, day: TrainingDay, personal?: TrainingDayChoice['personal']): TrainingDayChoice {
    const session = planCatalog.sessions[day.template?.sessionId ?? ''];
    const members = day.exerciseIds.flatMap((id, index) => {
      const exercise = exercises.get(id);
      return exercise ? [dayExercise(exercise, session, day.targets?.[index])] : [];
    });
    return { value, day, personal, exercises: members, disabled: !!day.rest || !members.length };
  }

  const rowsById = new Map(rows.map(row => [row.id, row]));
  function savedWorkoutDay(source: NonNullable<WorkoutDraft['source']>) {
    let row: SavedRecord<TrainingDay> | undefined;
    if ('dayId' in source) row = rowsById.get(source.dayId);
    else {
      const matches = rows.filter(({ data }) => data.template?.planId === source.planId && data.template.sessionId === source.sessionId);
      const personal = matches.filter(({ data }) => !data.weekly);
      const candidates = personal.length ? personal : matches;
      if (candidates.length === 1) row = candidates[0];
    }
    if (!row) return;
    const day = row.data;
    const members = day.rest ? [] : choice(row.id, day).exercises;
    // Keep the workout intact if a referenced custom exercise is missing.
    if (!day.rest && members.length !== day.exerciseIds.length) return;
    return { id: row.id, stamp: row.stamp, name: day.name, exercises: members };
  }

  const legacySession = (id: string) => personalDays.find(({ day }) => day.template?.planId === plan?.id && day.template?.sessionId === id);
  const personal = personalDays.map(item => choice(item.row.id, item.day, item));
  if (plan && !plan.schedule) {
    const choices = plan.sessionIds.map(id => {
      const saved = legacySession(id);
      const session = planCatalog.sessions[id];
      return choice(id, saved?.day ?? { name: session.name, exerciseIds: sessionExercises(session),
        template: { planId: plan.id, sessionId: id } }, saved);
    });
    return { slots: [], choices, personal, calendar: plan, savedWorkoutDay };
  }
  const defaults = templateDays(plan);
  const slots = (layout?.slots ?? defaults.map((_, i) => 'initial-' + i)).map((id, i) => {
    const row = rowsById.get(id);
    if (row) return choice(id, row.data, { row, day: row.data });
    const seed = defaults[i];
    if (!layout && seed?.template) {
      const legacy = legacySession(seed.template.sessionId);
      if (legacy) return choice(id, { ...legacy.day, weekly: true }, legacy);
    }
    if (layout) return { ...choice(id, { name: 'Day unavailable', exerciseIds: [], weekly: true }), disabled: true };
    return choice(id, seed);
  });
  const trainingSlots = slots.filter(slot => !slot.day.rest);
  const calendar: PlanTemplate = { id: plan?.id ?? '', name: plan?.name ?? 'My training days', category: plan?.category ?? 'personal',
    sessionIds: trainingSlots.map(slot => slot.value), schedule: { kind: plan?.schedule?.kind ?? 'calendar',
      days: slots.map(slot => slot.day.rest ? null : slot.value) } };
  return { slots, personal, choices: plan ? trainingSlots : [...trainingSlots, ...personal], calendar, savedWorkoutDay };
}

export function beginTrainingDay(choice: TrainingDayChoice, date: string) {
  const draft = beginWorkout(choice.day.name, choice.exercises, date);
  if (choice.day.weekly) draft.source = { dayId: choice.value };
  else if (choice.personal) draft.source = { dayId: choice.personal.row.id };
  else draft.source = choice.day.template;
  return draft;
}
