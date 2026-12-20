import type { TrainingDay } from '../training/training';
import type { TargetDraft } from './exerciseTargets';

export interface DayEditorDraft {
  name: string;
  icon?: string;
  rest: boolean;
  rows: { id: string; fields: TargetDraft }[];
}

// Earlier versions stored rest periods. Hide them from the editor but keep them in backups.
export function editableDay(day: TrainingDay): TrainingDay {
  if (!day.targets?.some(target => target?.restSeconds !== undefined)) return day;
  const targets = day.targets.map(target => {
    if (!target) return null;
    const { restSeconds, ...remaining } = target;
    return Object.keys(remaining).length ? remaining : null;
  });
  return { ...day, targets };
}
