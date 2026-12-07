import { availableExercises, exerciseOptionLabel } from './exerciseCatalog';
import { displayLocale } from './format';
import type { TrainingDay, TrainingRecord } from './training';
import { dayExercise, planCatalog, sessionExercises, type DayExercise, type PlanTemplate } from './trainingPlans';
import type { ViewRow } from './vault';
import { beginWorkout } from './workout';

export interface TrainingDayChoice {
  value: string;
  day: TrainingDay;
  personal?: { row: ViewRow<TrainingDay>; day: TrainingDay };
  exercises: DayExercise[];
  disabled: boolean;
}

export function trainingDayChoices(plan: PlanTemplate | undefined, rows: ViewRow<TrainingDay>[], training: ViewRow<TrainingRecord>[]): TrainingDayChoice[] {
  const exercises = new Map(availableExercises(training).map(item => [item.id, { id: item.id, name: exerciseOptionLabel(item) }]));
  const personalDays = rows.flatMap(row => {
    const day = row.local ?? (row.conflict ? row.remote ?? row.previous : null);
    return day ? [{ row, day }] : [];
  }).sort((a, b) => a.day.name.localeCompare(b.day.name, displayLocale) || a.row.id.localeCompare(b.row.id));

  function choice(value: string, day: TrainingDay, personal?: TrainingDayChoice['personal']): TrainingDayChoice {
    const session = planCatalog.sessions[day.template?.sessionId ?? ''];
    const members = day.exerciseIds.flatMap((id, index) => {
      const exercise = exercises.get(id);
      return exercise ? [dayExercise(exercise, session, day.targets?.[index])] : [];
    });
    return { value, day, personal, exercises: members, disabled: !members.length || !!personal?.row.conflict };
  }

  if (!plan) return personalDays.map(item => choice(item.row.id, item.day, item));
  return plan.sessionIds.map(id => {
    const personal = personalDays.find(({ day }) => day.template?.planId === plan.id && day.template.sessionId === id);
    const session = planCatalog.sessions[id];
    return choice(id, personal?.day ?? { name: session.name, exerciseIds: sessionExercises(session),
      template: { planId: plan.id, sessionId: id } }, personal);
  });
}

export function beginTrainingDay(choice: TrainingDayChoice, date: string) {
  const draft = beginWorkout(choice.day.name, choice.exercises, date);
  draft.source = choice.personal ? { dayId: choice.personal.row.id } : choice.day.template;
  return draft;
}
