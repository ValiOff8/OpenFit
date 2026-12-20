import type { DraftWeek } from '../plans/useTrainingPlan';
import { planCatalog, type PlanTemplate } from '../plans/trainingPlans';
import { templateDays, weekdays } from '../plans/trainingDayChoices';
import { catalogExercises, type ExerciseChoice } from '../training/exerciseCatalog';
import type { TrainingDay } from '../training/training';

export const places = ['Gym', 'Home', 'Both'] as const;
export type Place = typeof places[number];
export const templates = planCatalog.plans.filter(item => item.schedule);
const homePlans = new Set(['fitness-home', 'fitness-strength-cardio', 'fitness-bbp', 'fitness-mat-pilates']);

export function cadence(plan: PlanTemplate) {
  const { kind, days } = plan.schedule!;
  const count = days.filter(Boolean).length;
  return kind === 'rolling' ? count + ' workouts in ' + days.length + ' days' : (count * 7 / days.length) + ' days a week';
}

export function suggestions(frequency: number, place: Place) {
  function difference(plan: PlanTemplate) {
    const { days, kind } = plan.schedule!;
    const rate = days.filter(Boolean).length * 7 / days.length;
    const mismatch = place !== 'Both' && homePlans.has(plan.id) !== (place === 'Home');
    return Math.abs(rate - (frequency || 3)) + (mismatch ? 1.5 : 0) +
      (kind === 'rolling' ? 0.4 : 0) + (plan.level === 'Beginner' ? 0 : 0.2);
  }
  return templates.slice().sort((a, b) => difference(a) - difference(b)).slice(0, 3);
}

export function newWeek(plan?: PlanTemplate): DraftWeek {
  return { planId: plan?.id ?? '', days: templateDays(plan), exercises: {} };
}

export function dayLabels(week: DraftWeek) {
  const rolling = templates.find(item => item.id === week.planId)?.schedule?.kind === 'rolling';
  return week.days.map((_, i) => rolling ? 'Day ' + (i + 1) :
    (week.days.length > 7 ? 'Week ' + (1 + Math.floor(i / 7)) + ' · ' : '') + weekdays[i % 7]);
}

export function scheduled(days: TrainingDay[]) {
  return days.flatMap((day, i) => day.rest ? [] : [i]);
}

// Use two distinct movements with reps. A single-exercise or timed plan can use
// a demonstration movement without adding it to the person's week.
export function practicePair(week: DraftWeek | undefined, exercises: ExerciseChoice[], place: Place) {
  const byId = new Map(exercises.map(item => [item.id, item]));
  const choices = new Set<ExerciseChoice>();
  for (const day of week?.days ?? []) {
    if (day.rest) continue;
    for (const id of day.exerciseIds) {
      const exercise = byId.get(id);
      if (exercise && !exercise.tracking?.includes('duration')) choices.add(exercise);
    }
  }
  const personal = Math.min(choices.size, 2);
  const examples = place === 'Home' ? ['chair-squat', 'push-up'] : ['barbell-bench-press', 'back-squat'];
  for (const key of examples) {
    choices.add(catalogExercises.find(item => item.key === key)!);
  }
  return { exercises: [...choices].slice(0, 2), personal };
}
