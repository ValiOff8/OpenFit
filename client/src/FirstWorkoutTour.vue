<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import DayIcon from './DayIcon.vue';
import SetHistory from './SetHistory.vue';
import SetInputs from './SetInputs.vue';
import TutorialArt from './TutorialArt.vue';
import { catalogById, catalogExercises, muscleGroups } from './exerciseCatalog';
import { blankSet, maxSetGrams, parseSets, type TrainingSet } from './training';
import { planCatalog, sessionExercises } from './trainingPlans';
import { unitSystem, weightInput, weightUnit } from './units';
import type { TutorialProgress } from './tutorial';

defineProps<{ running: boolean }>();
const progress = defineModel<TutorialProgress>({ required: true });
const emit = defineEmits<{ exit: [destination?: 'home' | 'plans' | 'free'] }>();
const step = computed(() => progress.value.step);
const localOnly = __OPENFIT_OFFLINE__;
const page = useTemplateRef<HTMLElement>('page');
const editor = useTemplateRef<HTMLFormElement>('editor');

// Use a small sample of the built-in catalogue, independent of the user's plan and exercises.
const days = ['gym-upper-a', 'gym-lower-a'].map(id => {
  const session = planCatalog.sessions[id];
  return { name: session.name, icon: id === 'gym-upper-a' ? 'dumbbell' : 'quads',
    exercises: sessionExercises(session).slice(0, 3).map(key => catalogById.get(key)!) };
});
const muscles = muscleGroups.filter(group => ['chest', 'back', 'quads'].includes(group.key)).map(group => ({
  name: group.label, icon: group.key, exercises: catalogExercises.filter(item => item.muscleGroup === group.key).slice(0, 3),
}));
const groups = computed(() => progress.value.planned ? days : muscles);
const group = computed(() => groups.value[progress.value.group] ?? groups.value[0]);
const exercise = computed(() => group.value.exercises[progress.value.exercise] ?? group.value.exercises[0]);

function sampleSet() {
  const barbell = exercise.value.barbell;
  const weight = unitSystem.value === 'metric' ? (barbell ? '60' : '10') : (barbell ? '135' : '20');
  return { ...blankSet(), weight, weightSystem: unitSystem.value, reps: '8' };
}
const draft = ref(sampleSet());
const logged = ref<TrainingSet[]>(Array.from({ length: progress.value.sets }, () => parseSets([sampleSet()])![0]));
const invalid = ref(false);
const showEditor = computed(() => step.value === 4 || step.value === 5 && logged.value.length < 2);

function go(next: number, choices?: Partial<TutorialProgress>) {
  invalid.value = false;
  if (next < 5) logged.value = [];
  progress.value = { ...progress.value, step: next, sets: logged.value.length, ...choices };
}
function back() {
  if (step.value === 0 || step.value === 8) emit('exit');
  else go(step.value - 1);
}
defineExpose({ back });

function log() {
  const sets = parseSets([draft.value]);
  if (!sets) { invalid.value = true; return; }
  logged.value.push(sets[0]);
  draft.value = { ...draft.value, id: crypto.randomUUID() };
  go(5);
}
function enter(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  if (event.target.inputMode === 'decimal') editor.value?.querySelector<HTMLInputElement>('[inputmode="numeric"]')?.focus();
  else log();
}

const tip = computed(() => {
  switch (step.value) {
    case 1: return ['Start a workout', 'Choose either route to practise. Your training plan won’t change.'];
    case 2: return progress.value.planned
      ? ['Pick a training day', 'Try a day from a sample plan. You can edit your own week in Plans & exercises.']
      : ['Find an exercise', 'Pick a muscle group to see a few exercises. You can also search by name in Plans & exercises.'];
    case 3: return ['Choose an exercise', 'Tap one exercise to try logging a set with example numbers.'];
    case 4: return ['Log your first set', 'Tap Log set to try it. This won’t affect your history.'];
    case 5: return ['Finish the exercise', logged.value.length === 1
      ? 'Log another set or tap Finish exercise.' : 'Tap Finish exercise to return to the workout.'];
    case 6: return ['Finish your workout', 'Tap Finish workout to end the session and see your summary.'];
    default: return ['Find your progress', 'Review real sets in Progress → Training. In Settings you can change units and export a backup.'];
  }
});

function focusPage() {
  window.scrollTo(0, 0);
  page.value?.focus({ preventScroll: true });
}
onMounted(focusPage);
watch(step, value => {
  if (value === 4) draft.value = sampleSet();
  void nextTick(focusPage);
});
</script>

<template>
  <section ref="page" class="tutorial" tabindex="-1" aria-label="OpenFit tutorial" @keydown.esc.prevent="back">
    <span class="visually-hidden" role="status">{{ step === 0 ? 'Welcome to OpenFit' : step === 8 ? 'Tour complete'
      : 'Step ' + step + ' of 7. ' + tip.join('. ') }}</span>
    <div v-if="step === 0 || step === 8" :key="step" class="bookend">
      <TutorialArt :complete="step === 8" />
      <div v-if="step === 0" class="card">
        <h1>Welcome to OpenFit</h1>
        <p>Try a practice workout.<br>{{ localOnly ? 'No account needed.' : 'Your history won’t change.' }}</p>
        <button type="button" @click="go(1)">Take a quick tour</button>
        <button type="button" class="quiet" @click="emit('exit')">Skip for now</button>
      </div>
      <div v-else class="card">
        <h1>You’re ready to train!</h1>
        <p>Your practice workout wasn’t saved.</p>
        <template v-if="running">
          <button type="button" @click="emit('exit', 'home')">Return to workout</button>
          <button type="button" class="quiet" @click="emit('exit')">Back to settings</button>
        </template>
        <template v-else>
          <button type="button" @click="emit('exit', 'plans')">Choose a plan</button>
          <button type="button" class="quiet outlined" @click="emit('exit', 'free')">Train without a plan</button>
          <button type="button" class="quiet" @click="emit('exit', 'home')">Explore OpenFit</button>
        </template>
      </div>
    </div>
    <div v-else :key="step" class="practice">
      <div class="practice-heading">
        <strong>Practice mode</strong>
        <button type="button" class="quiet" @click="back"><span aria-hidden="true">‹ </span>Back</button>
      </div>
      <h1 v-if="step === 1">Training</h1>
      <h1 v-else-if="step === 2">{{ progress.planned ? 'Upper / Lower Split' : 'Choose a muscle group' }}</h1>
      <h1 v-else-if="step === 3">{{ group.name }}</h1>
      <h1 v-else-if="step <= 5">{{ exercise.name }}</h1>
      <h1 v-else>{{ step === 6 ? 'Your workout' : 'Workout summary' }}</h1>

      <div class="card spotlight">
        <template v-if="step === 1">
          <h2>Start training</h2>
          <button type="button" @click="go(2, { planned: false })">Train without a plan</button>
          <button type="button" class="quiet" @click="go(2, { planned: true })">Choose a plan<span aria-hidden="true"> ›</span></button>
        </template>
        <ul v-else-if="step === 2" class="training-choices">
          <li v-for="(item, index) in groups" :key="item.name">
            <button type="button" class="quiet" @click="go(3, { group: index })">
              <DayIcon :icon="item.icon" /><span>{{ item.name }}</span><span aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
        <ul v-else-if="step === 3" class="training-choices">
          <li v-for="(item, index) in group.exercises" :key="item.id">
            <button type="button" class="quiet" @click="go(4, { exercise: index })">
              <span class="choice-index" aria-hidden="true">{{ index + 1 }}</span>
              <span>{{ item.name }}</span><span aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
        <template v-else>
          <h2 v-if="step >= 6">{{ exercise.name }}</h2>
          <SetHistory v-if="logged.length" :sets="logged" label="Practice sets" />
          <form v-if="showEditor" ref="editor" @submit.prevent="log" @keydown.enter="enter">
            <strong>Set {{ logged.length + 1 }}</strong>
            <div class="current-inputs"><SetInputs :set="draft" @changed="invalid = false" /></div>
            <p v-if="invalid" class="error" role="alert">Enter a weight from 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps.</p>
            <button type="submit" class="next-set">Log set</button>
          </form>
          <button v-if="step === 5" type="button" :class="{ secondary: showEditor }" @click="go(6)">Finish exercise</button>
          <button v-if="step === 6" type="button" @click="go(7)">Finish workout</button>
          <button v-if="step === 7" type="button" @click="go(8)">Finish tour</button>
        </template>
      </div>

      <aside class="card coaching" aria-label="Tour tip">
        <div class="coaching-header">
          <strong>Step {{ step }} of 7</strong>
          <button class="quiet" type="button" @click="emit('exit')">Skip tour</button>
        </div>
        <h2>{{ tip[0] }}</h2>
        <p>{{ tip[1] }}</p>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.tutorial {
  --highlight: #2563eb;
  max-width: 460px;
  margin: auto;
  outline: none;
  overflow-wrap: anywhere;
}
:root[data-theme="dark"] .tutorial { --highlight: #8cbcff; }
.bookend {
  display: grid;
  justify-items: center;
  align-content: center;
  min-height: min(680px, calc(100dvh - 166px - var(--safe-bottom)));
  padding-block: 18px;
  gap: clamp(14px, 3vh, 30px);
}
.bookend .card { width: 100%; display: grid; gap: 9px; text-align: center; padding: 26px 18px 14px; }
.bookend h1 { font-size: clamp(23px, 7.1vw, 32px); }
.bookend p { margin: 4px auto 12px; line-height: 1.45; color: var(--muted); max-width: 26ch; }
.bookend button, .spotlight > button { min-height: 48px; border-radius: 12px; }
.outlined { border: 1px solid var(--accent); }
.practice { padding: clamp(12px, 4dvh, 40px) 4px 8px; display: grid; gap: 18px; }
.practice-heading, .coaching-header { display: flex; justify-content: space-between; align-items: center; font-size: 14px; }
.practice-heading strong { padding: 6px 12px; border-radius: 20px; color: var(--accent); background: var(--selected); }
.practice h1 { font-size: clamp(22px, 6vw, 28px); line-height: 1.15; }
.practice h2 { margin: 0; }
.spotlight {
  padding: 15px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  outline: 4px solid var(--highlight);
  box-shadow: 0 0 0 100vmax color-mix(in srgb, var(--accent) 10%, transparent);
}
.training-choices { padding: 0; margin: -10px 0; list-style: none; }
.training-choices button.quiet { min-height: 60px; }
.spotlight :deep(.set-history) { margin: 0; }
.spotlight :deep(.set-history li) { grid-template-columns: .8fr 1.1fr 1fr; }
.spotlight form { gap: 12px; }
.spotlight form button { margin: 0; }
.coaching {
  position: relative;
  margin: 9px 4px 0;
  padding: 3px 16px 16px;
  border-color: var(--highlight);
  box-shadow: 0 5px 15px var(--period-shadow);
}
.coaching::before {
  content: '';
  position: absolute;
  width: 19px;
  height: 19px;
  left: 50%;
  top: -1px;
  transform: translate(-50%, -50%) rotate(45deg);
  border: solid var(--highlight);
  border-width: 1px 0 0 1px;
  background: var(--surface);
}
.coaching-header { color: var(--highlight); }
.coaching-header button { margin-right: -8px; }
.coaching p { line-height: 1.45; margin-top: 6px; }
@media (max-height: 740px) {
  .practice { padding-top: 4px; gap: 10px; }
  .bookend { padding-block: 10px; gap: 10px; }
  .bookend .card { padding-block: 18px 8px; }
  .coaching { margin-top: 12px; padding: 0 12px 10px; }
  .coaching p { font-size: 14px; margin-top: 3px; }
  .spotlight { padding: 10px; gap: 7px; }
  .spotlight form { gap: 6px; }
  .spotlight :deep(.set-history li) { padding-block: 2px; }
  .spotlight :deep(input) { min-height: 44px; padding: 6px; }
  .spotlight button { min-height: 44px; }
  .training-choices { margin-block: -6px; }
}
@media (prefers-reduced-motion: no-preference) {
  .bookend, .practice { animation: enter .2s ease-out; }
  @keyframes enter { from { opacity: .4; transform: translateY(5px); } }
}
</style>
