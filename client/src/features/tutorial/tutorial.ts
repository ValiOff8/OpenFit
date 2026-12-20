import type { DayEditorDraft } from '../plans/editableDay';
import type { DraftWeek } from '../plans/useTrainingPlan';
import { isRecordId, isTrainingDay, isTrainingRecord } from '../training/training';
import { places, templates, type Place } from './tourPlan';

const screens = ['frequency', 'place', 'plans', 'customise', 'practice', 'switch', 'move', 'finish'] as const;
export type Screen = typeof screens[number];

// Only the practice position is stored. Sample weights and reps never leave the practice component.
export interface TutorialProgress {
  screen: Screen;
  frequency: number;
  place: Place;
  week?: DraftWeek;
  undoDays?: DraftWeek['days'];
  reviewing?: boolean;
  editing?: { index: number; form?: DayEditorDraft };
  practiceStep: number;
  free: boolean;
  skipped: boolean;
}

export function welcome(): TutorialProgress {
  return { screen: 'frequency', frequency: 0, place: 'Both', practiceStep: 0, free: false, skipped: false };
}

export function readCheckpoint(value: unknown): { progress: TutorialProgress; paused: boolean } | undefined {
  if (!value || typeof value !== 'object') return;
  const { progress, paused } = value as { progress: TutorialProgress; paused: boolean };
  if (!progress || typeof paused !== 'boolean') return;
  const { screen, frequency, place, week, editing, practiceStep, free } = progress;
  if (!screens.includes(screen) || !places.includes(place) || !Number.isInteger(frequency) || frequency < 0 || frequency > 7 ||
      !Number.isInteger(practiceStep) || practiceStep < 0 || practiceStep > 9) return;
  if (week) {
    const plan = templates.find(item => item.id === week.planId);
    if ((week.planId && !plan) || !Array.isArray(week.days) || week.days.length !== (plan?.schedule?.days.length ?? 7) ||
        !week.days.every(isTrainingDay) || !week.exercises || !Object.entries(week.exercises).every(([id, item]) =>
          isRecordId(id) && isTrainingRecord(item) && item.kind === 'exercise')) return;
  }
  if (editing && (screen !== 'customise' || !week?.days[editing.index])) return;
  if (progress.undoDays && (!week || progress.undoDays.length !== week.days.length || !progress.undoDays.every(isTrainingDay))) return;
  if (screen === 'customise' && !week) return;
  if (!['frequency', 'place', 'plans', 'customise'].includes(screen) && !free &&
      !week?.days.some(day => !day.rest && day.exerciseIds.length)) return;
  return { progress, paused };
}
