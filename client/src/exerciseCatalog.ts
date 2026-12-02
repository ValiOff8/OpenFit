import { displayLocale } from './format';

export interface ExerciseChoice {
  id: string;
  name: string;
  germanName?: string;
  muscleGroup?: string;
}

export const catalogExercises: ExerciseChoice[] = __OPENFIT_EXERCISES__;
export const catalogById = new Map(catalogExercises.map(exercise => [exercise.id, exercise]));
const catalogNames = new Set(catalogExercises.map(exercise => exercise.name.toLowerCase()));

export function exerciseOptionLabel(exercise: ExerciseChoice) {
  return !catalogById.has(exercise.id) && catalogNames.has(exercise.name.toLowerCase())
    ? exercise.name + ' · Custom' : exercise.name;
}

export const muscleGroups = [
  { key: 'abs', label: 'Abs', german: 'Bauch Bauchmuskeln' },
  { key: 'back', label: 'Back', german: 'Rücken' },
  { key: 'biceps', label: 'Biceps', german: 'Bizeps' },
  { key: 'calves', label: 'Calves', german: 'Waden' },
  { key: 'chest', label: 'Chest', german: 'Brust' },
  { key: 'forearms', label: 'Forearms', german: 'Unterarme' },
  { key: 'glutes', label: 'Glutes', german: 'Gesäß Po' },
  { key: 'hamstrings', label: 'Hamstrings', german: 'Beinbeuger Oberschenkelrückseite' },
  { key: 'abductors', label: 'Hip abductors', german: 'Abduktoren' },
  { key: 'adductors', label: 'Hip adductors', german: 'Adduktoren' },
  { key: 'lower-back', label: 'Lower back', german: 'Unterer Rücken' },
  { key: 'quads', label: 'Quadriceps', german: 'Quads Quadrizeps Beinstrecker Oberschenkelvorderseite' },
  { key: 'shoulders', label: 'Shoulders', german: 'Schultern' },
  { key: 'trapezius', label: 'Trapezius', german: 'Traps Trapezmuskel Nacken' },
  { key: 'triceps', label: 'Triceps', german: 'Trizeps' },
  { key: 'cardio', label: 'Cardio', german: 'Ausdauer Aufwärmen' },
  { key: 'mobility', label: 'Mobility and Pilates', german: 'Beweglichkeit Dehnen Pilates' },
];

export function compareExercises(a: ExerciseChoice, b: ExerciseChoice) {
  return a.name.localeCompare(b.name, displayLocale) || a.id.localeCompare(b.id);
}
