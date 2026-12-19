import { displayLocale } from '../../shared/utilities/format';
import type { TrainingRecord } from './training';
import type { SavedRecord } from '../../shared/records';

export interface ExerciseChoice {
  id: string;
  name: string;
  nameDe?: string;
  muscleGroup?: string;
  key?: string;
  tracking?: string;
  barbell?: boolean;
}

export const catalogExercises: ExerciseChoice[] = __OPENFIT_EXERCISES__;
export const catalogById = new Map(catalogExercises.map(exercise => [exercise.id, exercise]));
const catalogNames = new Set(catalogExercises.map(exercise => exercise.name.toLowerCase()));

export function availableExercises(rows: SavedRecord<TrainingRecord>[]): ExerciseChoice[] {
  const personal = rows.flatMap(({ id, data }) =>
    data.kind === 'exercise' ? [{ id, name: data.name, muscleGroup: data.muscleGroup }] : []
  );
  return [...personal, ...catalogExercises];
}

export function exerciseOptionLabel(exercise: ExerciseChoice) {
  return !catalogById.has(exercise.id) && catalogNames.has(exercise.name.toLowerCase())
    ? exercise.name + ' · Custom' : exercise.name;
}

export const muscleGroups = [
  { key: 'chest', label: 'Chest', region: 'Torso', alias: 'pecs Brust' },
  { key: 'back', label: 'Back', region: 'Torso', alias: 'lats Rücken' },
  { key: 'shoulders', label: 'Shoulders', region: 'Torso', alias: 'delts Schultern' },
  { key: 'trapezius', label: 'Trapezius', region: 'Torso', alias: 'traps Nacken' },
  { key: 'abs', label: 'Abs', region: 'Torso', alias: 'core Bauch' },
  { key: 'lower-back', label: 'Lower back', region: 'Torso', alias: 'core unterer Rücken' },
  { key: 'biceps', label: 'Biceps', region: 'Arms', alias: 'Bizeps' },
  { key: 'triceps', label: 'Triceps', region: 'Arms', alias: 'Trizeps' },
  { key: 'forearms', label: 'Forearms', region: 'Arms', alias: 'Unterarme' },
  { key: 'quads', label: 'Quadriceps', region: 'Legs', alias: 'Oberschenkel' },
  { key: 'hamstrings', label: 'Hamstrings', region: 'Legs', alias: 'Beinbeuger' },
  { key: 'glutes', label: 'Glutes', region: 'Legs', alias: 'Gesäß' },
  { key: 'calves', label: 'Calves', region: 'Legs', alias: 'Waden' },
  { key: 'abductors', label: 'Hip abductors', region: 'Legs', alias: 'Abduktoren' },
  { key: 'adductors', label: 'Hip adductors', region: 'Legs', alias: 'Adduktoren' },
  { key: 'cardio', label: 'Cardio', region: 'Other', alias: 'Ausdauer' },
  { key: 'mobility', label: 'Mobility and Pilates', region: 'Other', alias: 'Beweglichkeit' },
];

export const regions = [
  { key: 'Torso', name: 'Torso' }, { key: 'Arms', name: 'Arms' },
  { key: 'Legs', name: 'Legs & hips' }, { key: 'Other', name: 'Other training' },
];

export function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function compareExercises(a: ExerciseChoice, b: ExerciseChoice) {
  return a.name.localeCompare(b.name, displayLocale) || a.id.localeCompare(b.id);
}
