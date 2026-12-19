import { readPreference, writePreference } from './preferences';

// Keep only a place in the tour. The practice inputs never go into storage or backups.
export interface TutorialProgress {
  step: number;
  planned: boolean;
  group: number;
  exercise: number;
  sets: number;
}

export function welcome(): TutorialProgress {
  return { step: 0, planned: false, group: 0, exercise: 0, sets: 0 };
}

const key = (accountId: string) => 'tutorial:' + accountId;

export async function initialTutorial(accountId: string, firstLaunch: boolean): Promise<TutorialProgress | undefined> {
  if (firstLaunch) return welcome();
  try {
    const saved = await readPreference(key(accountId));
    if (typeof saved !== 'string' || saved === 'closed') return;
    const progress: TutorialProgress = JSON.parse(saved);
    const { step, planned, group, exercise, sets } = progress;
    if (Number.isInteger(step) && step >= 1 && step <= 7 && typeof planned === 'boolean' &&
        Number.isInteger(group) && group >= 0 && Number.isInteger(exercise) && exercise >= 0 &&
        (step < 5 ? sets === 0 : sets === 1 || sets === 2)) return progress;
  } catch {
    // Missing or unreadable preferences must not block access to the user's data.
  }
}

export function rememberTutorial(accountId: string, progress?: TutorialProgress) {
  const active = progress && progress.step > 0 && progress.step <= 7;
  return writePreference(key(accountId), active ? JSON.stringify(progress) : 'closed');
}
