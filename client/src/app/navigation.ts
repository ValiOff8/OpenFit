import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import type CalorieTracker from '../features/calories/CalorieTracker.vue';
import type TrainingDays from '../features/plans/TrainingDays.vue';
import type TrainingPanel from '../features/training/TrainingPanel.vue';
import type FirstWorkoutTour from '../features/tutorial/FirstWorkoutTour.vue';
import type { TutorialProgress } from '../features/tutorial/tutorial';
import type DayWorkout from '../features/workouts/DayWorkout.vue';
import type { WorkoutDraft } from '../features/workouts/workout';
import { useAndroidBack } from '../platform/androidBack';
import type { AppData } from './useAppData';

export const sections = { home: 'Training', plans: 'Plans & exercises', progress: 'Progress' };

type Section = keyof typeof sections
  | 'exercises' | 'exercise-progress' | 'overall' | 'calories'
  | 'calorie-settings' | 'settings' | 'personal' | 'workout';

interface VisitedPage {
  section: Section;
  scroll: number;
  exercise?: string;
  restore?: () => void;
}

function categoryFor(section: Section) {
  switch (section) {
    case 'exercises':
      return 'plans';
    case 'exercise-progress':
    case 'overall':
    case 'calories':
      return 'progress';
    case 'personal':
    case 'calorie-settings':
      return 'settings';
    case 'workout':
      return 'home';
    default:
      return section;
  }
}

export type Navigation = ReturnType<typeof useNavigation>;

export function useNavigation(data: AppData) {
  const { busy, ready, workout } = data;
  const section = ref<Section>('home');
  const category = computed(() => categoryFor(section.value));
  const previousPages = ref<VisitedPage[]>([]);
  const trainingProgress = computed(() => section.value === 'exercise-progress' || section.value === 'overall');
  const exercise = ref('');
  const transferActive = ref(false);
  const tutorial = ref<TutorialProgress>();

  const tourPanel = useTemplateRef<InstanceType<typeof FirstWorkoutTour>>('tourPanel');
  const workoutPanel = useTemplateRef<InstanceType<typeof DayWorkout>>('workoutPanel');
  const daysPanel = useTemplateRef<InstanceType<typeof TrainingDays>>('daysPanel');
  const trainingPanel = useTemplateRef<InstanceType<typeof TrainingPanel>>('trainingPanel');
  const caloriePanel = useTemplateRef<InstanceType<typeof CalorieTracker>>('caloriePanel');
  const exitDialog = useTemplateRef<HTMLDialogElement>('exitDialog');

  function resetHistory() {
    previousPages.value = [];
    exercise.value = '';
  }

  function rememberPage(restore?: () => void) {
    if (!window.HybridWebView) return;
    previousPages.value.push({
      section: section.value, scroll: window.scrollY, restore,
      exercise: section.value === 'exercises' || section.value === 'exercise-progress' ? exercise.value : undefined,
    });
  }

  async function selectSection(next: Section, previous?: VisitedPage) {
    if (tutorial.value) {
      tutorial.value = undefined;
      window.scrollTo(0, 0);
    }
    if (!previous && next === 'home' && workout.value) next = 'workout';
    if (!previous && next === section.value) return;
    const panel = workoutPanel.value;
    if (panel && !await panel.flush() && !panel.workoutChanged) return;
    if (previous) {
      if (previousPages.value.at(-1) !== previous) return;
      previousPages.value.pop();
      if (previous.exercise !== undefined) exercise.value = previous.exercise;
      previous.restore?.();
    } else {
      if (next === section.value) return;
      rememberPage();
    }
    section.value = next;
    if (previous) await nextTick();
    window.scrollTo(0, previous?.scroll ?? 0);
  }

  async function exitTutorial(destination?: 'home' | 'plans' | 'free') {
    await selectSection(destination === 'free' ? 'home' : destination ?? section.value);
    await nextTick();
    if (destination === 'free' && !workout.value) daysPanel.value?.pickExercise();
    if (destination === 'plans') daysPanel.value?.browsePlans();
  }

  function backToCalories() {
    if (section.value !== 'calorie-settings') return;
    const previous = previousPages.value.at(-1);
    return selectSection('calories', previous?.section === 'calories' ? previous : undefined);
  }

  const leaveApp = useAndroidBack(() => {
    if (!ready.value) return;
    return () => {
      if (busy.value) return;
      if (tourPanel.value) return tourPanel.value.back();
      const panelBack = daysPanel.value?.backAction ?? trainingPanel.value?.backAction ?? caloriePanel.value?.backAction;
      if (panelBack) return panelBack();
      const previous = previousPages.value.at(-1);
      if (previous) return selectSection(previous.section, previous);
      exitDialog.value?.showModal();
    };
  });

  async function afterWorkout(measuredAt?: string, summary?: WorkoutDraft) {
    // Back must never reopen a completed workout.
    previousPages.value = previousPages.value.filter(page => page.section !== 'workout');
    if (workout.value) {
      exercise.value = workout.value.selected;
    } else {
      if (previousPages.value.at(-1)?.section === 'home') previousPages.value.pop();
      section.value = 'home';
      await nextTick();
      daysPanel.value?.afterWorkout(measuredAt, summary);
    }
    window.scrollTo(0, 0);
  }

  function flushOnHide() {
    void workoutPanel.value?.flush();
  }

  function visibilityChanged() {
    if (document.visibilityState === 'hidden') {
      flushOnHide();
      return;
    }
    if (!workout.value || tutorial.value || transferActive.value || document.querySelector('dialog[open]')) return;

    if (section.value === 'workout') workoutPanel.value?.revealSet();
    else void selectSection('home');
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('pagehide', flushOnHide);
  });

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', visibilityChanged);
    window.removeEventListener('pagehide', flushOnHide);
  });

  return {
    section, category, trainingProgress, exercise, tutorial, transferActive, workoutPanel, exitDialog,
    selectSection, rememberPage, resetHistory, backToCalories, exitTutorial, leaveApp, afterWorkout,
  };
}
