import { displayLocale } from './format';

export interface ExerciseChoice {
  id: string;
  name: string;
  muscleGroup?: string;
  key?: string;
  tracking?: string;
}

export const catalogExercises: ExerciseChoice[] = __OPENFIT_EXERCISES__;
export const catalogById = new Map(catalogExercises.map(exercise => [exercise.id, exercise]));
const catalogNames = new Set(catalogExercises.map(exercise => exercise.name.toLowerCase()));

export function exerciseOptionLabel(exercise: ExerciseChoice) {
  return !catalogById.has(exercise.id) && catalogNames.has(exercise.name.toLowerCase())
    ? exercise.name + ' · Custom' : exercise.name;
}

export const muscleGroups = [
  { key: 'abs', label: 'Abs' },
  { key: 'back', label: 'Back' },
  { key: 'biceps', label: 'Biceps' },
  { key: 'calves', label: 'Calves' },
  { key: 'chest', label: 'Chest' },
  { key: 'forearms', label: 'Forearms' },
  { key: 'glutes', label: 'Glutes' },
  { key: 'hamstrings', label: 'Hamstrings' },
  { key: 'abductors', label: 'Hip abductors' },
  { key: 'adductors', label: 'Hip adductors' },
  { key: 'lower-back', label: 'Lower back' },
  { key: 'quads', label: 'Quadriceps' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'trapezius', label: 'Trapezius', alias: 'traps' },
  { key: 'triceps', label: 'Triceps' },
  { key: 'cardio', label: 'Cardio' },
  { key: 'mobility', label: 'Mobility and Pilates' },
];

export function compareExercises(a: ExerciseChoice, b: ExerciseChoice) {
  return a.name.localeCompare(b.name, displayLocale) || a.id.localeCompare(b.id);
}
