import { isWeight, type Weight } from '../features/bodyweight/weight';
import { isCalorieRecord, type CalorieRecord } from '../features/calories/calories';
import { catalogById, catalogExercises } from '../features/training/exerciseCatalog';
import { isExerciseTarget, isRecordId, isTrainingDay, isTrainingRecord, isWeekSchedule, maxDayExercises,
  maxSetGrams, maxSets, parseSets, scheduleId, type SetDraft, type TrainingDay, type TrainingEntry,
  type TrainingRecord, type WeekSchedule } from '../features/training/training';
import { planCatalog, type PlanBlock, type PlanPreferences } from '../features/plans/trainingPlans';
import type { UnitSystem } from '../features/settings/units';
import type { ExerciseDraft, WorkoutDraft } from '../features/workouts/workout';
import type { Equipment, WorkoutSuggestion } from '../features/workouts/weightSuggestion';

export interface DisplaySettings { units: UnitSystem; theme: 'light' | 'dark' }
export interface DataRow<T> { id: string; value: T }
interface SavedSets { entry: TrainingEntry | null; setIds: string[]; changed?: true }
export type PortableWorkout = Omit<WorkoutDraft, 'saved'> & { saved: Record<string, SavedSets> };
export interface BackupData {
  settings: DisplaySettings;
  heightCm: number | null;
  weights: DataRow<Weight>[];
  calories: DataRow<CalorieRecord>[];
  training: DataRow<TrainingRecord>[];
  days: DataRow<TrainingDay>[];
  schedule: WeekSchedule | null;
  preferences: PlanPreferences;
  activeWorkout: PortableWorkout | null;
}

function englishBlock(block: PlanBlock): PlanBlock {
  if (block.intensity === 'moderat') return { ...block, intensity: 'moderate' };
  if (block.intensity === 'locker') return { ...block, intensity: 'easy' };
  return block;
}

export function makeExport(data: BackupData) {
  const workouts = new Map<string, string>();
  const exercises = catalogExercises.map(({ id, name, muscleGroup }) => ({ id, name, muscleGroup, source: 'catalogue' }));
  const trainingEntries = data.training.flatMap(({ id, value }) => {
    if (value.kind === 'exercise') {
      exercises.push({ id, name: value.name, muscleGroup: value.muscleGroup, source: 'custom' });
      return [];
    }
    const { workout } = value;
    if (workout && !workouts.has(workout.id)) workouts.set(workout.id, workout.name);
    return [{ id, exerciseId: value.exerciseId, measuredAt: value.measuredAt, workoutId: workout?.id ?? null,
      workoutName: workout && workouts.get(workout.id) !== workout.name ? workout.name : undefined,
      position: workout?.position, plannedSets: workout?.plannedSets, added: workout?.added,
      sets: value.sets.map(set => ({ type: set.warmup ? 'warmup' : 'working', reps: set.reps, loadGrams: set.grams })) }];
  });
  const catalogue = {
    plans: planCatalog.plans.map(({ nameDe, ...plan }) => plan),
    sessions: Object.fromEntries(Object.entries(planCatalog.sessions).map(([id, s]) =>
      [id, { name: s.name, blocks: s.blocks.map(englishBlock) }])),
  };
  const activeWorkout = data.activeWorkout && { ...data.activeWorkout,
    entries: data.activeWorkout.entries.map(e => ({ ...e, targets: e.targets.map(t =>
      t.block ? { ...t, block: englishBlock(t.block) } : t) })) };
  return {
    // Older readers ignore unknown fields. Require a calorie-aware reader when the file contains calorie data.
    format: 'OpenFit', schemaVersion: data.calories.length ? 2 : 1, exportedAt: new Date().toISOString(),
    settings: data.settings, profile: { heightCm: data.heightCm },
    bodyWeight: data.weights.map(({ id, value }) => ({ id, measuredAt: value.measuredAt, weightGrams: value.grams })),
    calories: data.calories.map(({ id, value }) => ({ id, ...value })),
    exercises, workouts: Array.from(workouts, ([id, name]) => ({ id, name })), trainingEntries,
    trainingPlans: { preferences: data.preferences, schedule: data.schedule,
      days: data.days.map(({ id, value }) => ({ id, ...value })), catalogue },
    activeWorkout,
  };
}

const isObject = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value);
const isUnits = (value: unknown) => value === 'metric' || value === 'imperial';
const isDay = (s: string) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const isPlanId = (s: string) => typeof s === 'string' && /^[a-z0-9-]{0,64}$/.test(s) && !(s in Object.prototype);
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const isReserve = (n: number) => Number.isInteger(n) && n >= 0 && n <= 3;
const isRepTarget = (n: number) => Number.isInteger(n) && n >= 5 && n <= 20;
const isEquipment = (p: Equipment) => isUnits(p.stepSystem) && Number.isFinite(p.step) && p.step > 0 &&
  (p.bar === undefined || (p.stepSystem === 'metric' ? [15, 20] : [35, 45]).includes(p.bar));

function isSuggestion(s: WorkoutSuggestion) {
  if (!isObject(s) || s.skipped !== undefined && typeof s.skipped !== 'boolean' ||
      s.reserve !== undefined && !isReserve(s.reserve) || s.reps !== undefined && !isRepTarget(s.reps)) return false;
  const e = s.estimate;
  if (e === undefined) return true;
  if (!isObject(e) || !isEquipment(e) || !isReserve(e.left) || !isObject(e.source)) return false;
  const { grams, reps, origin, time } = e.source;
  return Number.isInteger(grams) && grams > 0 && grams <= maxSetGrams && isRepTarget(reps) &&
    (origin === 'history' ? Number.isFinite(time) : origin === 'first' || origin === 'manual');
}

function isPreferences(pref: PlanPreferences) {
  return isObject(pref) && isPlanId(pref.activeId) && isObject(pref.startDates) &&
    Object.entries(pref.startDates).every(([id, date]) => isPlanId(id) && isDay(date)) &&
    (pref.weightProfiles === undefined || isObject(pref.weightProfiles) &&
      Object.entries(pref.weightProfiles).every(([id, p]) => isRecordId(id) && isObject(p) &&
        Number.isInteger(p.maxGrams) && p.maxGrams > 0 && p.maxGrams <= maxSetGrams && isDay(p.testedOn) &&
        isReserve(p.reserve) && isEquipment(p) && isRepTarget(p.reps) && typeof p.rangeKey === 'string'));
}

function isDraftSet(s: SetDraft) {
  return isObject(s) && isRecordId(s.id) && typeof s.weight === 'string' && typeof s.reps === 'string' &&
    isUnits(s.weightSystem) && (s.warmup === undefined || typeof s.warmup === 'boolean');
}

function isBlock(block: PlanBlock) {
  return isObject(block) && ['sets', 'amrap', 'for_time', 'emom', 'circuit', 'continuous', 'guided'].includes(block.format) &&
    Array.isArray(block.items) && block.items.every(item => isObject(item) && isRecordId(item.exerciseId) &&
      [item.repRange, item.repsByRound, item.durationSecondsRange].every(v => v === undefined ||
        Array.isArray(v) && v.every(Number.isFinite)));
}

function isExerciseDraft(e: ExerciseDraft) {
  return isObject(e) && isRecordId(e.id) && isRecordId(e.workoutId) && typeof e.name === 'string' && typeof e.done === 'boolean' &&
    (e.plannedSets === undefined || Number.isInteger(e.plannedSets) && e.plannedSets >= 1 && e.plannedSets <= maxSets) &&
    [e.added, e.extraOpen].every(v => v === undefined || typeof v === 'boolean') &&
    (e.suggestion === undefined || isSuggestion(e.suggestion)) &&
    Array.isArray(e.sets) && e.sets.length <= maxSets && e.sets.every(isDraftSet) && (!e.sets.length || !!parseSets(e.sets)) &&
    unique(e.sets.map(s => s.id)) && Array.isArray(e.inputs) && e.inputs.every(isDraftSet) &&
    (e.override == null || isExerciseTarget(e.override)) &&
    Array.isArray(e.targets) && e.targets.every(t => isObject(t) && typeof t.text === 'string' &&
      (t.block === undefined || isBlock(t.block)));
}

function isSavedSets(s: SavedSets) {
  return isObject(s) && (s.entry === null || isTrainingRecord(s.entry) && s.entry.kind === 'session') &&
    (s.changed === undefined || s.changed === true) && Array.isArray(s.setIds) && s.setIds.every(isRecordId) &&
    s.setIds.length === (s.entry?.sets.length ?? 0) && unique(s.setIds);
}

function isPortableWorkout(w: PortableWorkout) {
  return isObject(w) && w.version === 2 && typeof w.name === 'string' && typeof w.startedAt === 'string' &&
    Number.isFinite(Date.parse(w.startedAt)) && (w.date === null || typeof w.date === 'string') &&
    typeof w.overview === 'boolean' && (w.selected === '' || isRecordId(w.selected)) &&
    (w.completedId === undefined || isRecordId(w.completedId)) &&
    (w.source === undefined || isObject(w.source) && ('dayId' in w.source ?
      isRecordId(w.source.dayId) || /^initial-\d+$/.test(w.source.dayId) :
      isPlanId(w.source.planId) && isPlanId(w.source.sessionId))) &&
    Array.isArray(w.entries) && w.entries.length <= maxDayExercises && w.entries.every(isExerciseDraft) &&
    unique(w.entries.map(e => e.id)) && unique(w.entries.map(e => e.workoutId)) &&
    isObject(w.saved) && Object.entries(w.saved).every(([id, s]) => isRecordId(id) && isSavedSets(s));
}

function requireData(condition: unknown): asserts condition {
  if (!condition) throw new Error('The OpenFit file contains missing or invalid data.');
}

export function readExport(text: string): BackupData {
  let file: ReturnType<typeof makeExport>;
  try { file = JSON.parse(text); }
  catch { throw new Error('Choose a valid OpenFit JSON file.'); }
  if (file?.format !== 'OpenFit') throw new Error('Choose a JSON file exported from OpenFit.');
  if (file.schemaVersion !== 1 && file.schemaVersion !== 2) throw new Error('This OpenFit export version is not supported.');
  requireData(isObject(file.settings) && isUnits(file.settings.units) && ['dark', 'light'].includes(file.settings.theme) &&
    isObject(file.profile) && (file.profile.heightCm === null ||
      Number.isFinite(file.profile.heightCm) && file.profile.heightCm > 0 && file.profile.heightCm <= 300) &&
    typeof file.exportedAt === 'string' && Number.isFinite(Date.parse(file.exportedAt)));
  const plans = file.trainingPlans;
  requireData(isObject(plans) && isPreferences(plans.preferences) && (plans.schedule === null || isWeekSchedule(plans.schedule)) &&
    (file.activeWorkout === null || isPortableWorkout(file.activeWorkout)));
  const calorieRows = file.schemaVersion === 1 && file.calories === undefined ? [] : file.calories;
  for (const list of [file.bodyWeight, file.exercises, file.workouts, file.trainingEntries, plans.days, calorieRows]) {
    requireData(Array.isArray(list) && list.every(r => isObject(r) && isRecordId(r.id)) && unique(list.map(r => r.id)));
  }
  const calories = calorieRows.map(({ id, ...value }) => {
    requireData(isCalorieRecord(id, value));
    return { id, value };
  });
  const weights = file.bodyWeight.map(({ id, measuredAt, weightGrams }) => {
    const value = { measuredAt, grams: weightGrams };
    requireData(isWeight(value));
    return { id, value };
  });
  const training: DataRow<TrainingRecord>[] = [];
  for (const { id, name, source, muscleGroup } of file.exercises) {
    const value = { kind: 'exercise' as const, name, muscleGroup };
    requireData(isTrainingRecord(value) && (source === 'catalogue' || source === 'custom' && !catalogById.has(id)));
    if (source === 'custom' || !catalogById.has(id)) training.push({ id, value });
  }
  const workouts = new Map(file.workouts.map(({ id, name }) => {
    requireData(typeof name === 'string' && name.trim().length > 0);
    return [id, name];
  }));
  const exerciseIds = new Set(file.exercises.map(r => r.id));
  for (const e of file.trainingEntries) {
    requireData(!exerciseIds.has(e.id) && (e.workoutId === null || workouts.has(e.workoutId)) &&
      Array.isArray(e.sets) && e.sets.every(s => isObject(s) && (s.type === 'working' || s.type === 'warmup')));
    const value: TrainingEntry = { kind: 'session', exerciseId: e.exerciseId, measuredAt: e.measuredAt,
      sets: e.sets.map(s => ({ grams: s.loadGrams, reps: s.reps, ...(s.type === 'warmup' ? { warmup: true as const } : {}) })),
      ...(e.workoutId ? { workout: { id: e.workoutId, name: e.workoutName ?? workouts.get(e.workoutId)!,
        position: e.position!, plannedSets: e.plannedSets, added: e.added } } : {}) };
    requireData(isTrainingRecord(value));
    training.push({ id: e.id, value });
  }
  const days = plans.days.map(({ id, ...value }) => {
    requireData(id !== scheduleId && isTrainingDay(value));
    return { id, value };
  });
  return { settings: file.settings, heightCm: file.profile.heightCm, weights, calories, training, days,
    schedule: plans.schedule, preferences: plans.preferences, activeWorkout: file.activeWorkout };
}
