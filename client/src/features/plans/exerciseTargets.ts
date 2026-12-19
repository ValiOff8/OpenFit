import { isExerciseTarget, maxReps, maxSets, type ExerciseTargets } from '../training/training';

export interface TargetDraft {
  sets: string;
  reps: string;
  duration: string;
}

export function repetitionText(target?: ExerciseTargets | null) {
  return target?.reps?.toString() ?? target?.repRange?.join('–') ?? target?.repsByRound?.join(' / ') ?? '';
}

export function editTargets(base?: ExerciseTargets, saved?: ExerciseTargets | null): TargetDraft {
  return {
    sets: (saved?.sets ?? base?.sets)?.toString() ?? '',
    reps: repetitionText(saved) || repetitionText(base),
    duration: (saved?.durationSeconds ?? base?.durationSeconds)?.toString() ?? '',
  };
}

function wholeNumber(text: string) {
  return /^\d+$/.test(text) ? Number(text) : NaN;
}

// Only persist differences. Clearing a field restores that part of the original prescription.
export function parseTargets(draft: TargetDraft, base?: ExerciseTargets): ExerciseTargets | null {
  const saved: ExerciseTargets = {};
  const sets = draft.sets.trim();
  if (sets) {
    const value = wholeNumber(sets);
    if (!isExerciseTarget({ sets: value })) throw new Error('Enter 1 to ' + maxSets + ' sets.');
    if (value !== base?.sets) saved.sets = value;
  }
  const reps = draft.reps.trim();
  if (reps) {
    let target: ExerciseTargets;
    if (reps.includes('/')) {
      const rounds = reps.split('/').map(part => wholeNumber(part.trim()));
      if (!base?.repsByRound) throw new Error('Enter a rep count or range, such as 8–12.');
      if (rounds.length !== base.repsByRound.length) throw new Error('Enter a rep count for each of the ' + base.repsByRound.length + ' rounds, or one count for all rounds.');
      target = { repsByRound: rounds };
    } else {
      const parts = reps.split(/[-–]/).map(part => wholeNumber(part.trim()));
      target = parts.length === 1 ? { reps: parts[0] } : { repRange: parts };
    }
    if (!isExerciseTarget(target)) throw new Error('Use 1 to ' + maxReps + ' reps. Enter ranges from low to high.');
    if (repetitionText(target) !== repetitionText(base)) Object.assign(saved, target);
  }
  if (draft.duration.trim()) {
    const value = wholeNumber(draft.duration.trim());
    if (!isExerciseTarget({ durationSeconds: value })) throw new Error('Enter the exercise duration in whole seconds.');
    if (value !== base?.durationSeconds) saved.durationSeconds = value;
  }
  return Object.keys(saved).length ? saved : null;
}
