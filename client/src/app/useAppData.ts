import { computed, onUnmounted, ref, shallowRef } from 'vue';
import type { Weight } from '../features/bodyweight/weight';
import { calorieSettingsId, defaultCalorieSettings, type CalorieRecord } from '../features/calories/calories';
import type { PlanPreferences } from '../features/plans/trainingPlans';
import { setTheme, themeSaveFailed } from '../features/settings/theme';
import { setUnitSystem, unitsSaveFailed } from '../features/settings/units';
import type { TrainingDay, TrainingRecord, WeekSchedule } from '../features/training/training';
import type { WorkoutDraft } from '../features/workouts/workout';
import type { SavedRecord } from '../shared/records';
import { Vault } from '../storage/vault';

export type AppData = ReturnType<typeof useAppData>;

export function useAppData() {
  const ready = ref(false);
  const busy = ref(false);
  const error = ref('');
  const vault = shallowRef<Vault>();
  const workout = ref<WorkoutDraft>();
  const heightCm = ref<number>();

  // Only replace the list affected by a committed change. Editors keep their own drafts.
  const weights = shallowRef<SavedRecord<Weight>[]>([]);
  const trainingRows = shallowRef<SavedRecord<TrainingRecord>[]>([]);
  const calorieRows = shallowRef<SavedRecord<CalorieRecord>[]>([]);
  const dayRows = shallowRef<SavedRecord<TrainingDay>[]>([]);
  const scheduleRow = shallowRef<SavedRecord<WeekSchedule>>();
  const planPreferences = shallowRef<PlanPreferences>({ activeId: '', startDates: {} });

  const calorieSettingsRow = computed(() => calorieRows.value.find(row => row.id === calorieSettingsId));
  const calorieSettings = computed(() => {
    const record = calorieSettingsRow.value?.data;
    return record?.kind === 'settings' ? record : defaultCalorieSettings;
  });

  function showError(reason: unknown) {
    error.value = reason instanceof Error ? reason.message : 'Could not save the change.';
  }

  async function action(work: () => Promise<void>) {
    if (busy.value) return false;
    busy.value = true;
    error.value = '';
    try {
      await work();
      return true;
    } catch (reason) {
      showError(reason);
      return false;
    } finally {
      busy.value = false;
    }
  }

  function currentVault() {
    if (!vault.value) throw new Error('Open local storage to save changes.');
    return vault.value;
  }

  async function loadPlan() {
    const current = currentVault();
    const [{ days, schedule }, preferences] = await Promise.all([current.days(), current.planPreferences()]);
    const layout = schedule?.data;
    if (layout) {
      preferences.activeId = layout.planId;
      preferences.startDates = { ...preferences.startDates, [layout.planId]: layout.startDate };
    }
    dayRows.value = days;
    scheduleRow.value = schedule;
    planPreferences.value = preferences;
  }

  // Autosave can finish while a previous training refresh is still decoding entries.
  let trainingRevision = 0;
  async function loadTraining() {
    const revision = ++trainingRevision;
    const records = await currentVault().training();
    if (revision === trainingRevision) trainingRows.value = records;
  }

  async function loadAll() {
    const current = currentVault();
    const [bodyWeight, calories, height, active] = await Promise.all([
      current.bodyWeight(),
      current.calories(),
      current.heightCm(),
      current.activeWorkout(),
      loadTraining(),
      loadPlan(),
    ]);
    weights.value = bodyWeight;
    calorieRows.value = calories;
    heightCm.value = height;
    workout.value = active;
  }

  function applyImportedSettings() {
    return currentVault().applyImportedSettings(async settings => {
      await setUnitSystem(settings.units);
      await setTheme(settings.theme);
      return !themeSaveFailed.value && !unitsSaveFailed.value;
    }).catch(() => false);
  }

  let release: (() => void) | undefined;
  onUnmounted(() => release?.());

  function open(onReady: (id: string, firstLaunch: boolean) => Promise<void>) {
    return action(async () => {
      const device = await Vault.device();
      release = device.release;
      vault.value = device.vault;
      try {
        if (!await applyImportedSettings()) {
          error.value = 'Could not restore display settings. OpenFit will retry on the next launch.';
        }
        await loadAll();
        await onReady(device.vault.id, device.firstLaunch);
        ready.value = true;
      } catch (reason) {
        vault.value = undefined;
        device.release();
        release = undefined;
        throw reason;
      }
    });
  }

  function saveHeight(cm?: number) {
    return action(async () => {
      await currentVault().saveHeightCm(cm);
      heightCm.value = cm;
    });
  }

  function saveCalorie(id: string, record: CalorieRecord, stamp: string | null) {
    return action(async () => {
      const current = currentVault();
      await current.saveCalorie(id, record, stamp);
      calorieRows.value = await current.calories();
    });
  }

  function saveWeight(id: string, weight: Weight | null, stamp?: string) {
    return action(async () => {
      const current = currentVault();
      await current.saveWeight(id, weight, stamp);
      weights.value = await current.bodyWeight();
    });
  }

  function saveTraining(id: string, value: TrainingRecord | null, stamp?: string) {
    return action(async () => {
      await currentVault().saveTraining(id, value, stamp);
      await loadTraining();
    });
  }

  return {
    busy, ready, error, vault, currentVault, open, action, showError,
    workout, weights, heightCm, calorieRows, calorieSettings, calorieSettingsRow,
    trainingRows, dayRows, scheduleRow, planPreferences,
    saveHeight, saveWeight, saveCalorie, saveTraining,
    loadAll, loadTraining, loadPlan, applyImportedSettings,
  };
}
