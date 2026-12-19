import { muscleGroups } from '../training/exerciseCatalog';
import type { TrainingDay } from '../training/training';

export const trainingIcons = [
  { key: 'dumbbell', label: 'Dumbbell' }, { key: 'kettlebell', label: 'Kettlebell' }, { key: 'stopwatch', label: 'Stopwatch' },
];
export const muscleIcons = muscleGroups.filter(group => group.region !== 'Other');
const labels = new Map([...trainingIcons, ...muscleIcons, { key: 'rest', label: 'Rest day' }].map(icon => [icon.key, icon.label]));
const defaults: Record<string, string> = {
  'gym-back': 'back', 'gym-chest': 'chest', 'gym-legs': 'quads', 'gym-shoulders': 'shoulders', 'gym-arms': 'biceps',
  'gym-lower-a': 'quads', 'gym-lower-b': 'quads', 'gym-push': 'chest', 'gym-pull': 'back',
};
export function dayIcon(day: Pick<TrainingDay, 'icon' | 'rest' | 'template'>) {
  if (day.icon && labels.has(day.icon)) return day.icon;
  return day.rest ? 'rest' : defaults[day.template?.sessionId ?? ''] ?? 'dumbbell';
}
export const iconLabel = (key: string) => labels.get(key) ?? 'Dumbbell';
