<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import type { DraftWeek } from '../plans/useTrainingPlan';
import { unitSystem, weightInput, weightUnit } from '../settings/units';
import { exerciseOptionLabel, type ExerciseChoice } from '../training/exerciseCatalog';
import SetHistory from '../training/SetHistory.vue';
import SetInputs from '../training/SetInputs.vue';
import { blankSet, maxSetGrams, parseSets, type TrainingSet } from '../training/training';
import RestTimer from '../workouts/RestTimer.vue';
import { practicePair, type Place } from './tourPlan';

const props = defineProps<{ week?: DraftWeek; choices: ExerciseChoice[]; place: Place }>();
const step = defineModel<number>({ required: true });
defineEmits<{ done: []; skip: [] }>();
// A later move in the planner must not relabel an already completed practice set.
const pair = practicePair(props.week, props.choices, props.place);
const names = pair.exercises.map(exerciseOptionLabel);
const editor = useTemplateRef<HTMLFormElement>('editor');
const invalid = ref(false);
const logged = ref<TrainingSet[]>([]);
const since = ref<number>();
const second = computed(() => step.value >= 5);
const current = computed(() => second.value ? 1 : 0);
const firstSet = computed(() => step.value === 1 || step.value === 5);
const showEditor = computed(() => firstSet.value || step.value === 2 || step.value === 6);

function sample(exercise: ExerciseChoice) {
  const weight = exercise.tracking === 'reps' ? '0' : unitSystem.value === 'metric'
    ? exercise.barbell ? '60' : '10' : exercise.barbell ? '135' : '20';
  return { ...blankSet(), weight, weightSystem: unitSystem.value, reps: '8' };
}
const draft = ref(sample(pair.exercises[0]));
const setsFor = (index: number) => logged.value.slice(index * 2, index * 2 + 2);

watch(step, value => {
  // The editor, exercise change and summary share one ordered list of four sets.
  const count = [0, 0, 1, 2, 2, 2, 3, 4, 4, 4][value];
  logged.value.splice(count);
  while (logged.value.length < count) {
    const exercise = pair.exercises[Math.floor(logged.value.length / 2)];
    logged.value.push(parseSets([sample(exercise)])![0]);
  }
  invalid.value = false;
  since.value = undefined;
  if (!showEditor.value) return;
  const previous = setsFor(current.value)[0];
  draft.value = sample(pair.exercises[current.value]);
  if (previous) {
    draft.value.weight = weightInput(previous.grams);
    draft.value.reps = String(previous.reps);
    since.value = Date.now();
  }
}, { immediate: true });

function log() {
  const sets = parseSets([draft.value]);
  if (!sets) { invalid.value = true; return; }
  logged.value.push(sets[0]);
  step.value++;
}
function enter(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  if (event.target.inputMode === 'decimal') editor.value?.querySelector<HTMLInputElement>('[inputmode="numeric"]')?.focus();
  else log();
}
</script>

<template>
  <div class="tour-stack">
    <div class="practice-head">
      <strong>Practice mode</strong>
      <button v-if="step < 9" class="quiet" type="button" @click="$emit('skip')">Skip practice</button>
    </div>
    <template v-if="step === 0">
      <h1>Let’s try your first workout</h1>
      <p class="intro">Two exercises, two sets each. Just try the controls with example numbers. Nothing goes into your history.</p>
      <div class="card routine">
        <div v-for="(name, i) in names" :key="i">
          <strong>{{ name }}</strong>
          <small>{{ i < pair.personal ? 'From your plan' : 'Sample exercise' }} · 2 sets</small>
        </div>
      </div>
      <p v-if="week && pair.personal < 2" class="guide">We’ve added {{ pair.personal ? 'one example' : 'two examples' }} for logging reps. Your plan stays as you designed it.</p>
      <button type="button" @click="step++">Start practice</button>
    </template>
    <template v-else-if="step === 4">
      <h1>Switch exercises</h1>
      <p class="intro">Your first exercise is complete. Select the next one to try it yourself.</p>
      <div class="card routine">
        <div><strong>{{ names[0] }}</strong><small>2 of 2 sets · Complete</small></div>
        <button type="button" @click="step++">{{ names[1] }} <span aria-hidden="true">›</span></button>
      </div>
    </template>
    <template v-else-if="step >= 8">
      <h1>{{ step === 8 ? 'Your workout' : 'Workout summary' }}</h1>
      <p class="intro">2 exercises · 4 sets · Practice only</p>
      <div class="card routine">
        <div v-for="(name, i) in names" :key="i">
          <strong>{{ name }}</strong>
          <SetHistory v-if="step === 9" :sets="setsFor(i)" :label="'Practice sets for ' + name" />
          <small v-else>2 of 2 sets · Complete</small>
        </div>
      </div>
      <button v-if="step === 8" type="button" @click="step++">Finish workout</button>
      <template v-else>
        <p class="guide">Review your sets here after a workout. Real workouts appear in Progress → Training.</p>
        <button type="button" @click="$emit('done')">Try changing days</button>
      </template>
    </template>
    <template v-else>
      <small>Exercise {{ current + 1 }} of 2</small>
      <h1>{{ names[current] }}</h1>
      <div class="card spotlight">
        <SetHistory v-if="setsFor(current).length" :sets="setsFor(current)" label="Practice sets" />
        <form v-if="showEditor" ref="editor" @submit.prevent="log" @keydown.enter="enter">
          <div class="practice-head">
            <strong>Set {{ firstSet ? 1 : 2 }} of 2</strong>
            <RestTimer v-if="since" :since="since" />
          </div>
          <div :key="step" class="current-inputs"><SetInputs :set="draft" @changed="invalid = false" /></div>
          <p v-if="invalid" class="error" role="alert">Enter a weight from 0 to {{ weightInput(maxSetGrams) }} {{ weightUnit }} and 1 to 1,000 reps.</p>
          <button type="submit" class="next-set">Log set</button>
        </form>
        <button v-else type="button" @click="step++">Finish exercise</button>
      </div>
      <aside v-if="step <= 3 || step === 5" class="card coaching" aria-label="Tour tip">
        <template v-if="step === 1">
          <h2>Log your first set</h2>
          <p>Enter the weight and reps or use the example. For bodyweight exercises, enter 0. Tap Log set.</p>
        </template>
        <template v-else-if="step === 2">
          <h2>Between sets</h2>
          <p>The timer shows your rest time. Check the suggested weight from your last set, then log the second.</p>
        </template>
        <p v-else-if="step === 3">Tap Finish exercise to return to the workout.</p>
        <p v-else>Now try two sets on your own.</p>
      </aside>
    </template>
  </div>
</template>

<style scoped>
.practice-head { display: flex; justify-content: space-between; align-items: center; gap: 5px; font-size: 14px; }
.tour-stack > .practice-head > strong { padding: 6px 12px; border-radius: 20px; color: var(--accent); background: var(--selected); }
.routine, .spotlight { display: grid; gap: 14px; padding: 15px; }
.routine > div { display: grid; gap: 5px; }
.routine > div + div { border-top: 1px solid var(--border); padding-top: 12px; }
.spotlight { outline: 3px solid var(--highlight); margin: 4px; }
form button { margin: 0; }
:deep(.set-history) { margin: 0; }
:deep(.set-history li) { grid-template-columns: .8fr 1.1fr 1fr; }
.coaching { position: relative; margin: 8px 4px 0; padding: 14px; border-color: var(--highlight); box-shadow: 0 5px 15px var(--period-shadow); }
.coaching::before { content: ''; position: absolute; width: 15px; height: 15px; left: 50%; top: -1px; transform: translate(-50%, -50%) rotate(45deg); border: solid var(--highlight); border-width: 1px 0 0 1px; background: var(--surface); }
.coaching p { line-height: 1.4; font-size: 15px; }
.coaching h2 + p { margin-top: 5px; }
@media (max-height: 740px) {
  .spotlight { padding: 10px; gap: 5px; }
  .coaching { padding: 10px; }
  .coaching p { font-size: 14px; }
  .spotlight :deep(.set-history li) { padding-block: 2px; }
}
</style>
