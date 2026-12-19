import { computed, ref, watch, type ComputedRef } from 'vue';
import type { AppData } from '../../app/useAppData';
import type { Navigation } from '../../app/navigation';
import type { TrainingPlanView } from '../plans/trainingDayChoices';
import { dayExercise } from '../plans/trainingPlans';
import { exerciseOptionLabel, type ExerciseChoice } from '../training/exerciseCatalog';
import { maxDayExercises, type WorkoutChange } from '../training/training';
import { beginWorkout, updateWorkoutExercises, type WorkoutAddition, type WorkoutDraft } from './workout';

export function useWorkout(data: AppData, navigation: Navigation, planView: ComputedRef<TrainingPlanView>) {
  const { action, currentVault, workout, error, loadTraining, showError } = data;
  const { workoutPanel, section, exercise, selectSection, afterWorkout } = navigation;
  const workoutKey = ref(0);

  const workoutDay = computed(() => {
    const source = workout.value?.source;
    if (source) return planView.value.savedWorkoutDay(source);
  });
  const atWorkoutLimit = computed(() => (workout.value?.entries.length ?? 0) >= maxDayExercises);

  const followWorkoutDay = watch([workout, () => workoutDay.value?.stamp, atWorkoutLimit], ([draft]) => {
    const day = workoutDay.value;
    if (!draft || !day) return;
    draft.name = day.name;
    if (draft.source && !('dayId' in draft.source)) draft.source = { dayId: day.id };
    updateWorkoutExercises(draft, day.exercises);
  });

  // An addition or finish commits its own workout snapshot before applying any incoming plan edits.
  watch(() => workoutPanel.value?.deferPlanUpdates, defer => {
    if (defer) followWorkoutDay.pause();
    else followWorkoutDay.resume();
  }, { flush: 'sync' });

  function startWorkout(draft: WorkoutDraft) {
    if (workout.value) return selectSection('home');
    return action(async () => {
      await currentVault().saveWorkout([], draft);
      workout.value = draft;
      await selectSection('workout');
      exercise.value = draft.selected;
    });
  }

  function startExercise(item: ExerciseChoice) {
    const selected = dayExercise({ id: item.id, name: exerciseOptionLabel(item) });
    const draft = beginWorkout('Free workout', [selected]);
    draft.overview = false;
    return startWorkout(draft);
  }

  function finishWorkout(summary?: WorkoutDraft, nextWorkout?: WorkoutDraft) {
    return action(async () => {
      const result = await currentVault().finishWorkout(nextWorkout);
      workout.value = nextWorkout;
      if (nextWorkout) workoutKey.value++;
      await afterWorkout(result?.measuredAt, result?.changed ? undefined : summary);
      if (result?.changed) {
        error.value = 'This workout changed elsewhere. Check Progress for the latest saved sets.';
      }
      await loadTraining();
    });
  }

  async function saveWorkout(changes: WorkoutChange[], draft: WorkoutDraft, addition?: WorkoutAddition) {
    const stamps = await currentVault().saveWorkout(changes, draft, addition);
    if (section.value === 'workout') exercise.value = draft.selected;
    if (changes.length || addition?.custom) {
      // The write already succeeded. Return the new stamps even if rendering history fails.
      try {
        await loadTraining();
      } catch (reason) {
        showError(reason);
      }
    }
    return stamps;
  }

  return { workoutKey, startWorkout, startExercise, finishWorkout, saveWorkout };
}
