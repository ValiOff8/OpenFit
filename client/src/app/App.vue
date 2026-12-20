<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import { sections, useNavigation } from './navigation';
import { useAppData } from './useAppData';
import BodyWeightPanel from '../features/bodyweight/BodyWeightPanel.vue';
import CalorieTracker from '../features/calories/CalorieTracker.vue';
import CalorieSettings from '../features/calories/CalorieSettings.vue';
import TrainingDays from '../features/plans/TrainingDays.vue';
import TrainingPlanPicker from '../features/plans/TrainingPlanPicker.vue';
import { localToday } from '../features/plans/trainingPlans';
import { useTrainingPlan } from '../features/plans/useTrainingPlan';
import ProgressChart from '../features/progress/ProgressChart.vue';
import WorkoutHistory from '../features/progress/WorkoutHistory.vue';
import { trainingSeries } from '../features/progress/progress';
import DataTransfer from '../features/settings/DataTransfer.vue';
import DisplaySettings from '../features/settings/DisplaySettings.vue';
import PersonalData from '../features/settings/PersonalData.vue';
import SettingsHeading from '../features/settings/SettingsHeading.vue';
import { savingTheme, theme, themeSaveFailed } from '../features/settings/theme';
import { formatWeight, savingUnits, unitsSaveFailed } from '../features/settings/units';
import TrainingPanel from '../features/training/TrainingPanel.vue';
import FirstWorkoutTour from '../features/tutorial/FirstWorkoutTour.vue';
import { provideFeatureTips } from '../features/tutorial/featureTips';
import FeatureTip from '../features/tutorial/FeatureTip.vue';
import { readCheckpoint, welcome, type TutorialProgress } from '../features/tutorial/tutorial';
import DayHistory from '../features/workouts/DayHistory.vue';
import DayWorkout from '../features/workouts/DayWorkout.vue';
import { useWorkout } from '../features/workouts/useWorkout';
import { toDateInput } from '../shared/utilities/format';
import type { BackupData } from '../storage/backup';
import '../styles/calories.css';

const data = useAppData();
const {
  vault, busy, error, ready, workout, weights, heightCm, calorieRows, calorieSettings, calorieSettingsRow,
  trainingRows, dayRows, scheduleRow, planPreferences, saveCalorie, saveHeight, saveTraining, saveWeight,
} = data;

const navigation = useNavigation(data);
const {
  section, category, trainingProgress, tutorial, transferActive, exercise, exitDialog, leaveApp,
  selectSection, rememberPage, backToCalories, exitTutorial,
} = navigation;

const plan = useTrainingPlan(data);
const {
  planView, chooseTemplate, canUndoTemplate, undoTemplate, saveWeekday, rearrangeWeek, saveDay, saveWeightProfile,
} = plan;
const {
  workoutKey, startExercise, startWorkout, saveWorkout, finishWorkout,
} = useWorkout(data, navigation, planView);

const dataRevision = ref(0);
const weightPanel = useTemplateRef<InstanceType<typeof BodyWeightPanel>>('weightPanel');
const latest = computed(() => weightPanel.value?.latest);
const overallSeries = computed(() => trainingSeries(trainingRows.value, 'day'));

const loadTips = provideFeatureTips();
const paused = ref<TutorialProgress>();
const inSetup = computed(() => tutorial.value && (tutorial.value.screen !== 'frequency' || !!tutorial.value.week));
const hasPlan = computed(() => !!planPreferences.value.activeId || dayRows.value.some(row => row.data.weekly && !row.data.rest));

watch([tutorial, paused], ([active, pending], [previous, wasPaused]) => {
  if ((!previous && !wasPaused) || !vault.value) return;
  const progress = active ?? pending;
  void vault.value.saveTutorialDraft(progress ? { progress, paused: !!pending } : undefined).catch(() => {
    error.value = 'Could not save your tutorial progress on this device.';
  });
}, { deep: true });

function pauseTutorial() {
  paused.value = tutorial.value;
  void exitTutorial('home');
}
function openTutorial() {
  tutorial.value = paused.value ?? welcome();
  paused.value = undefined;
}

function openDeviceVault() {
  void data.open(async (id, firstLaunch) => {
    await loadTips(id, firstLaunch);
    const saved = await data.currentVault().tutorialDraft().then(readCheckpoint).catch(() => undefined);
    if (saved && (workout.value || saved.paused)) paused.value = saved.progress;
    else if (saved) tutorial.value = saved.progress;
    else if (firstLaunch && !workout.value) tutorial.value = welcome();
    if (workout.value) await selectSection('workout');
  });
}

async function restoreData(backup: BackupData) {
  let message = 'Data imported.';
  const restored = await data.action(async () => {
    await data.currentVault().importData(backup);

    // Discard cached editors only once the entire replacement is durable.
    workout.value = undefined;
    paused.value = undefined;
    dataRevision.value++;
    plan.clearUndo();
    navigation.resetHistory();
    await nextTick();
    await data.loadAll();
    if (!await data.applyImportedSettings()) {
      message = 'Data imported. OpenFit will retry your display settings on the next launch.';
    }
  });
  if (!restored) throw new Error(error.value || 'OpenFit is busy. Try importing again.');
  return message;
}

onMounted(openDeviceVault);
</script>

<template>
  <div class="shell">
    <header class="top">
      <div class="brand"><img :src="theme === 'dark' ? './icon-dark.svg' : './icon.svg'" width="36" height="36" alt="">OpenFit</div>
      <div v-if="vault" class="top-actions">
        <button v-if="inSetup" class="quiet" type="button" :disabled="busy" @click="pauseTutorial">Pause</button>
        <button v-else-if="section === 'calorie-settings'" class="quiet" type="button" @click="backToCalories">Back to calories</button>
        <button v-else class="quiet" type="button" :aria-pressed="!tutorial && category === 'settings'"
          @click="selectSection(section === 'calories' ? 'calorie-settings' : 'settings')">Settings</button>
      </div>
    </header>

    <main :class="{ tracking: ready, focused: category !== 'progress' || section === 'calories' }">
      <p v-if="themeSaveFailed" class="notice error" role="alert">Could not save your theme on this device.</p>
      <p v-if="unitsSaveFailed" class="notice error" role="alert">Could not save your unit preference on this device.</p>
      <p v-if="error && !weightPanel?.showWeightSheet" class="notice error" role="alert">{{ error }}</p>

      <section v-if="!vault" class="card">
        <p v-if="busy || !error" role="status">Opening local storage…</p>
        <button v-else type="button" @click="openDeviceVault">Retry opening local storage</button>
      </section>

      <p v-else-if="!ready" role="status">{{ error ? '' : 'Opening local storage…' }}</p>
      <template v-else>
        <nav v-show="!inSetup" class="sections" aria-label="Sections">
          <button v-for="(label, key) in sections" :key="key" type="button" class="quiet"
            :aria-current="(tutorial ? 'home' : category) === key ? 'page' : undefined"
            :class="{ running: key === 'home' && workout }" @click="selectSection(key)">
            <span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path v-if="key === 'home'" transform="rotate(40 12 12)" d="M7 12h10M4 5h3v14H4zM1 8h3v8H1zM17 5h3v14h-3zM20 8h3v8h-3z"/>
              <path v-else-if="key === 'plans'" d="M12 6Q9 3 2 4V19Q9 18 12 21Q15 18 22 19V4Q15 3 12 6V21"/>
              <path v-else d="M3 16v5m6-10v10m6-7v7m6-14v14M3 10l6-6 6 4 6-6"/>
            </svg></span>{{ label }}
          </button>
        </nav>
        <FirstWorkoutTour v-if="tutorial" ref="tourPanel" v-model="tutorial" :running="!!workout" :busy="busy" :training="trainingRows"
          :has-plan="hasPlan" :save="plan.saveTutorialPlan" @pause="pauseTutorial" @exit="exitTutorial" />
        <div v-show="!tutorial" class="screens">
          <button v-if="paused && section === 'home' && !workout" class="secondary replay-tour" type="button" @click="openTutorial">Resume tutorial</button>
          <template v-if="category === 'plans' || category === 'progress'">
            <h1>{{ sections[category] }}</h1>
            <div class="subnav" role="group" :aria-label="sections[category]">
              <template v-if="category === 'plans'">
                <button type="button" :aria-pressed="section === 'plans'" @click="selectSection('plans')">Plans</button>
                <button type="button" :aria-pressed="section === 'exercises'" @click="selectSection('exercises')">Exercises</button>
              </template>
              <template v-else>
                <button type="button" :aria-pressed="section === 'progress'" @click="selectSection('progress')">Bodyweight</button>
                <button type="button" :aria-pressed="trainingProgress" @click="!trainingProgress && selectSection('exercise-progress')">Training</button>
                <button type="button" :aria-pressed="section === 'calories'" @click="selectSection('calories')">Calories</button>
              </template>
            </div>
            <div v-if="trainingProgress" class="chart-tools training-views">
              <div class="chart-buttons" role="group" aria-label="Training progress">
                <button type="button" class="quiet" :aria-pressed="section === 'exercise-progress'" @click="selectSection('exercise-progress')">By exercise</button>
                <button type="button" class="quiet" :aria-pressed="section === 'overall'" @click="selectSection('overall')">Overall</button>
              </div>
            </div>
          </template>
          <div v-if="section === 'calorie-settings'" class="settings-heading"><h1>Calorie tracking</h1><small>General settings</small></div>
          <SettingsHeading v-else-if="category === 'settings'" />

          <div v-if="category === 'settings' && section !== 'calorie-settings'" class="subnav" role="group" aria-label="Settings">
            <button type="button" :aria-pressed="section === 'settings'" @click="selectSection('settings')">General</button>
            <button type="button" :aria-pressed="section === 'personal'" @click="selectSection('personal')">Personal data</button>
          </div>
          <PersonalData v-if="section === 'personal'" :height-cm="heightCm" :busy="busy" :save="saveHeight" />
          <section v-if="section === 'settings' || section === 'calorie-settings'" class="card settings" aria-label="Settings">
            <DisplaySettings v-if="section === 'settings'" />
            <CalorieSettings :key="dataRevision" :settings="calorieSettings" :stamp="calorieSettingsRow?.stamp ?? null"
              :focused="section === 'calorie-settings'" :busy="busy" :save="saveCalorie" @saved="backToCalories" />
            <template v-if="section === 'settings'">
              <TrainingPlanPicker :preferences="planPreferences" :busy="busy" :save="chooseTemplate" :days="dayRows" :training="trainingRows" />
              <DataTransfer v-if="vault" :vault="vault" :busy="busy || savingUnits || savingTheme" :restore="restoreData"
                @active="transferActive = $event" />
              <button type="button" class="secondary replay-tour" :disabled="busy || transferActive" @click="openTutorial">{{ paused ? 'Resume tutorial' : 'Replay tutorial' }}</button>
            </template>
          </section>

          <KeepAlive :key="'calories-' + dataRevision">
            <CalorieTracker v-if="section === 'calories'" ref="caloriePanel" :rows="calorieRows" :settings="calorieSettings" :busy="busy"
              :save="saveCalorie" @settings="selectSection('calorie-settings')" />
          </KeepAlive>
          <FeatureTip v-if="trainingProgress" feature="progress">Select an exercise to see its history, or open Overall to compare your training across workouts.</FeatureTip>
          <ProgressChart v-if="section === 'overall'" daily-totals title="All exercises" subject="All exercises"
            :series="overallSeries" singular="training day" plural="training days"
            empty-message="Log your first set to see progress across all exercises.">
            <template #empty-action>
              <button type="button" class="quiet" @click="selectSection('home')">{{ workout ? 'Return to workout' : 'Go to training' }} ›</button>
            </template>
          </ProgressChart>
          <WorkoutHistory v-if="section === 'overall'" :rows="trainingRows" :active="workout" :busy="busy" @edit="startWorkout" />
          <KeepAlive :key="'exercises-' + dataRevision">
            <TrainingPanel v-if="section === 'exercises' || section === 'exercise-progress'" ref="trainingPanel" v-model:exercise="exercise"
              :progress="section === 'exercise-progress'" :running="!!workout" :rows="trainingRows" :busy="busy"
              :save-record="saveTraining" @start="startExercise" @navigate="rememberPage"
              @history="selectSection('exercise-progress')" @browse="selectSection('exercises')" />
          </KeepAlive>
          <KeepAlive :key="'days-' + dataRevision">
            <TrainingDays v-if="section === 'home' || section === 'plans'" ref="daysPanel" :library="section === 'plans'" :running="!!workout"
              :days="dayRows" :view="planView" :schedule-row="scheduleRow" :training="trainingRows" :busy="busy" :plan-preferences="planPreferences"
              :choose-template="chooseTemplate" :can-undo="canUndoTemplate" :save-weekday="saveWeekday" :rearrange="rearrangeWeek"
              :save-day="saveDay" :save-exercise="saveTraining" @undo="undoTemplate"
              @exercises="selectSection('exercises')" @home="selectSection('home')" @plans="selectSection('plans')" @start="startWorkout">
              <template #weight>
                <button type="button" class="quiet quick-weight" @click="weightPanel?.openWeight()">
                  ＋ Log body weight
                  <template v-if="latest && toDateInput(latest.measuredAt).startsWith(localToday())">
                    · {{ formatWeight(latest.grams) }}
                  </template>
                </button>
              </template>
            </TrainingDays>
          </KeepAlive>
          <KeepAlive v-if="workout" :key="workoutKey">
            <DayWorkout v-if="section === 'workout'" ref="workoutPanel" :workout="workout" :history="trainingRows"
              :days="planView.choices"
              :profiles="planPreferences.weightProfiles" :save-profile="saveWeightProfile" :busy="busy"
              :save="saveWorkout" :finish="finishWorkout" @navigate="rememberPage" />
          </KeepAlive>
          <DayHistory v-if="section === 'workout' && workout" :exercises="workout.entries" :rows="trainingRows" />

          <dialog v-if="leaveApp" ref="exitDialog" class="sheet" aria-labelledby="exit-heading">
            <h2 id="exit-heading">Leave OpenFit?</h2>
            <button type="button" @click="exitDialog?.close(); leaveApp()">Leave app</button>
            <button type="button" class="quiet" autofocus @click="exitDialog?.close()">Cancel</button>
          </dialog>
          <BodyWeightPanel :key="dataRevision" ref="weightPanel" v-model:error="error" :visible="section === 'progress'"
            :rows="weights" :height-cm="heightCm" :busy="busy" :save="saveWeight" @personal="selectSection('personal')" />
        </div>
      </template>
    </main>
  </div>
</template>
