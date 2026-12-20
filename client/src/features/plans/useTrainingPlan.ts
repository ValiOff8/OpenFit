import { computed, shallowRef } from 'vue';
import type { AppData } from '../../app/useAppData';
import type { WeekOptions } from '../../storage/vault';
import type { DayChange, Exercise, TrainingDay, WeekSchedule } from '../training/training';
import type { WeightProfile } from '../workouts/weightSuggestion';
import { templateDays, trainingPlanView } from './trainingDayChoices';
import { localToday, planCatalog, type PlanPreferences } from './trainingPlans';

export interface DraftWeek {
  planId: string;
  days: TrainingDay[];
  exercises: Record<string, Exercise>;
}

type WeekCopy = Pick<DraftWeek, 'planId' | 'days'> & { startDate: string };

interface PreviousWeek {
  copy: WeekCopy;
  stamp: string;
  dayStamps: (string | undefined)[];
}

export function useTrainingPlan(data: AppData) {
  const { action, currentVault, loadPlan, error, workout, trainingRows, dayRows, scheduleRow, planPreferences } = data;
  const previousWeek = shallowRef<PreviousWeek>();
  const layout = computed(() => scheduleRow.value?.data);
  const planView = computed(() => {
    const plan = planCatalog.plans.find(item => item.id === planPreferences.value.activeId);
    return trainingPlanView(plan, layout.value, dayRows.value, trainingRows.value);
  });

  const canUndoTemplate = computed(() => {
    const previous = previousWeek.value;
    if (!previous || previous.stamp !== scheduleRow.value?.stamp) return false;
    return planView.value.slots.every((slot, index) => slot.personal?.row.stamp === previous.dayStamps[index]);
  });

  function clearUndo() {
    previousWeek.value = undefined;
  }

  function saveDay(id: string, value: TrainingDay | null, stamp?: string) {
    return action(async () => {
      await currentVault().saveDay(id, value, stamp);
      await loadPlan();
    });
  }

  function savePlanPreferences(preferences: PlanPreferences) {
    return action(async () => {
      await currentVault().savePlanPreferences(preferences);
      await loadPlan();
    });
  }

  function currentWeek(): WeekCopy {
    const { activeId, startDates } = planPreferences.value;
    return {
      planId: activeId,
      startDate: startDates[activeId] ?? localToday(),
      days: planView.value.slots.map(slot => slot.day),
    };
  }

  function writeWeek(schedule: WeekSchedule | undefined, changes: DayChange[], stamp: string | null, options?: WeekOptions) {
    return action(async () => {
      const dayId = await currentVault().saveWeek(schedule, stamp, changes, options);
      if (dayId && workout.value) workout.value.source = { dayId };
      if (options?.tutorialExercises && Object.keys(options.tutorialExercises).length) await data.loadTraining();
      await loadPlan();
    });
  }

  function scheduleFor(planId: string, startDate: string, slots: string[]): WeekSchedule {
    const current = layout.value;
    const inactiveSlots = { ...current?.inactiveSlots };
    if (current && current.planId !== planId) inactiveSlots[current.planId] = current.slots;
    delete inactiveSlots[planId];
    return { planId, startDate, slots, inactiveSlots };
  }

  function replaceWeek(copy: WeekCopy, stamp: string | null, order?: number[], tutorialExercises?: DraftWeek['exercises']) {
    const current = layout.value;
    const existing = current?.planId === copy.planId
      ? current.slots
      : current?.inactiveSlots?.[copy.planId] ?? [];
    const rows = new Map(dayRows.value.map(row => [row.id, row]));
    for (const id of [...(current?.slots ?? []), ...existing]) {
      if (!rows.has(id)) {
        error.value = 'A saved training day is missing. Check your plan before changing templates.';
        return Promise.resolve(false);
      }
    }
    const slots = copy.days.map((_, i) => existing[i] ?? crypto.randomUUID());
    const changes: DayChange[] = copy.days.map((day, index) => ({
      id: slots[index],
      day: { ...day, weekly: true },
      stamp: rows.get(slots[index])?.stamp ?? null,
    }));

    // A built-in week gains persistent day IDs the first time it is edited.
    let initialDayIds: Map<string, string> | undefined;
    if (!current && workout.value && copy.planId === planPreferences.value.activeId) {
      initialDayIds = new Map();
      for (const [index, id] of slots.entries()) {
        const originalIndex = order?.[index] ?? index;
        initialDayIds.set(planView.value.slots[originalIndex].value, id);
      }
    }
    return writeWeek(scheduleFor(copy.planId, copy.startDate, slots), changes, stamp, { initialDayIds, tutorialExercises });
  }

  async function chooseTemplate(preferences: PlanPreferences, apply = true) {
    const planId = preferences.activeId;
    const startDate = preferences.startDates[planId] ?? localToday();
    const stamp = scheduleRow.value?.stamp ?? null;
    if (!apply) {
      if (!layout.value) return savePlanPreferences(preferences);
      return writeWeek({ ...layout.value, startDate }, [], stamp);
    }
    const template = planCatalog.plans.find(item => item.id === planId);
    return applyWeek({ planId, startDate, days: templateDays(template) });
  }

  function saveTutorialPlan(draft: DraftWeek) {
    if (workout.value) return Promise.resolve(false);
    const used = new Set(draft.days.flatMap(day => day.exerciseIds));
    const exercises = Object.fromEntries(Object.entries(draft.exercises).filter(([id]) => used.has(id)));
    return applyWeek({ planId: draft.planId, days: draft.days, startDate: localToday() }, exercises);
  }

  async function applyWeek(copy: WeekCopy, exercises?: DraftWeek['exercises']) {
    const previous = currentWeek();
    if (!await replaceWeek(copy, scheduleRow.value?.stamp ?? null, undefined, exercises)) return false;
    previousWeek.value = {
      copy: previous,
      stamp: scheduleRow.value!.stamp,
      dayStamps: planView.value.slots.map(slot => slot.personal?.row.stamp),
    };
    return true;
  }

  async function undoTemplate() {
    const previous = previousWeek.value;
    if (!previous || !canUndoTemplate.value) return;
    const { planId, startDate } = previous.copy;
    const retained = layout.value?.inactiveSlots?.[planId];
    const restored = retained ? await writeWeek(scheduleFor(planId, startDate, retained), [], previous.stamp)
      : await replaceWeek(previous.copy, previous.stamp);
    if (restored) previousWeek.value = undefined;
  }

  async function saveWeekday(index: number, day: TrainingDay, dayStamp: string | null, stamp: string | null) {
    const slot = planView.value.slots[index];
    if (!slot || (slot.personal?.row.stamp ?? null) !== dayStamp || (scheduleRow.value?.stamp ?? null) !== stamp) {
      error.value = 'Your plan changed. Reopen the day and try again.';
      return false;
    }
    if (layout.value) return writeWeek(undefined, [{ id: slot.value, day, stamp: dayStamp }], stamp);
    const copy = currentWeek();
    copy.days[index] = day;
    return replaceWeek(copy, stamp);
  }

  function rearrangeWeek(order: number[], stamp: string | null) {
    const size = planView.value.slots.length;
    const invalidIndex = order.some(index => !Number.isInteger(index) || index < 0 || index >= size);
    if (order.length !== size || new Set(order).size !== size || invalidIndex) {
      error.value = 'Your plan changed. Try moving the day again.';
      return Promise.resolve(false);
    }
    const current = layout.value;
    if (current) {
      const slots = order.map(index => current.slots[index]);
      return writeWeek({ ...current, slots }, [], stamp);
    }
    const copy = currentWeek();
    return replaceWeek({ ...copy, days: order.map(i => copy.days[i]) }, stamp, order);
  }

  function saveWeightProfile(id: string, profile?: WeightProfile) {
    const weightProfiles = { ...planPreferences.value.weightProfiles };
    if (profile) weightProfiles[id] = profile;
    else delete weightProfiles[id];
    return savePlanPreferences({ ...planPreferences.value, weightProfiles });
  }

  return {
    planView, canUndoTemplate, chooseTemplate, saveTutorialPlan, undoTemplate, clearUndo,
    saveDay, saveWeekday, rearrangeWeek, saveWeightProfile,
  };
}
