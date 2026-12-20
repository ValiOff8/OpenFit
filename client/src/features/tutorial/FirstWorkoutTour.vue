<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import type { SavedRecord } from '../../shared/records';
import PlanDayEditor from '../plans/PlanDayEditor.vue';
import type { DraftWeek } from '../plans/useTrainingPlan';
import type { PlanTemplate } from '../plans/trainingPlans';
import { availableExercises } from '../training/exerciseCatalog';
import type { Exercise, TrainingDay, TrainingRecord } from '../training/training';
import ChangeDay from './ChangeDay.vue';
import PlanSuggestions from './PlanSuggestions.vue';
import PracticeWorkout from './PracticeWorkout.vue';
import TourWeek from './TourWeek.vue';
import TutorialArt from './TutorialArt.vue';
import { cadence, dayLabels, newWeek, places, scheduled, templates } from './tourPlan';
import type { Screen, TutorialProgress } from './tutorial';

const props = defineProps<{
  running: boolean; busy: boolean; hasPlan: boolean; training: SavedRecord<TrainingRecord>[];
  save: (week: DraftWeek) => Promise<boolean>;
}>();
const progress = defineModel<TutorialProgress>({ required: true });
const emit = defineEmits<{ exit: [destination?: 'home' | 'free']; pause: [] }>();
const page = useTemplateRef<HTMLElement>('page');
const discard = useTemplateRef<HTMLDialogElement>('discard');
const replace = useTemplateRef<HTMLDialogElement>('replace');
const confirmSave = useTemplateRef<HTMLDialogElement>('confirmSave');
const screen = computed(() => progress.value.screen);
const section = computed(() => {
  switch (screen.value) {
    case 'customise': return 1;
    case 'practice': case 'switch': case 'move': return 2;
    case 'finish': return 3;
    default: return 0;
  }
});
const week = computed(() => progress.value.week);
const editing = computed(() => progress.value.editing);
const template = computed(() => templates.find(plan => plan.id === week.value?.planId));
const title = computed(() => template.value?.name ?? 'My training days');
const count = computed(() => scheduled(week.value?.days ?? []).length);
const exercises = computed(() => [
  ...Object.entries(week.value?.exercises ?? {}).map(([id, exercise]) => ({ id, ...exercise })),
  ...availableExercises(props.training),
]);
const history = ref<TrainingDay[][]>(!progress.value.free && progress.value.undoDays ? [progress.value.undoDays] : []);
const sample = ref(newWeek(templates.find(plan => plan.id === 'bb-upper-lower')));
const example = computed(() => progress.value.free ? sample.value : week.value!);
const nextPlan = ref<PlanTemplate>();

function go(screen: Screen, changes?: Partial<TutorialProgress>) {
  progress.value = { ...progress.value, screen, ...changes };
}
function back() {
  if (props.busy) return;
  if (editing.value) return closeDay();
  switch (screen.value) {
    case 'frequency': return leave();
    case 'place': return go('frequency');
    case 'plans': return go('place');
    case 'customise': return go(progress.value.reviewing && count.value ? 'finish' : 'plans');
    case 'practice':
      if (progress.value.practiceStep) return go('practice', { practiceStep: progress.value.practiceStep - 1 });
      return go(progress.value.free ? 'plans' : 'customise');
    case 'switch': return go('practice', { practiceStep: 9 });
    case 'move': return go('switch');
    case 'finish': return go(progress.value.skipped ? progress.value.free ? 'plans' : 'customise' : 'move');
  }
}
function escape(event: KeyboardEvent) {
  if (document.querySelector('dialog[open]')) return;
  event.preventDefault();
  back();
}
defineExpose({ back });

function leave() {
  if (week.value) discard.value?.showModal();
  else emit('exit');
}

function choose(item?: PlanTemplate) {
  nextPlan.value = item;
  if (week.value) replace.value?.showModal();
  else startDraft();
}
function startDraft() {
  replace.value?.close();
  history.value = [];
  go('customise', { week: newWeek(nextPlan.value), free: false, skipped: false, practiceStep: 0, reviewing: false, undoDays: undefined });
}
function editPlan(review = false) {
  if (progress.value.free) history.value = progress.value.undoDays ? [progress.value.undoDays] : [];
  go('customise', { free: false, reviewing: review });
}
function change(days: TrainingDay[]) {
  const draft = example.value;
  history.value = [...history.value.slice(-19), draft.days];
  if (!progress.value.free) progress.value.undoDays = draft.days;
  draft.days = days;
}
function undo() {
  const previous = history.value.pop();
  if (previous) example.value.days = previous;
  if (!progress.value.free) progress.value.undoDays = history.value.at(-1);
}
function closeDay() {
  go('customise', { editing: undefined });
}
async function saveDay(day: TrainingDay) {
  const days = week.value!.days.slice();
  days[editing.value!.index] = day;
  change(days);
  return true;
}
async function addExercise(id: string, exercise: Exercise) {
  week.value!.exercises[id] = exercise;
  return true;
}
function practise(free: boolean) {
  if (free !== progress.value.free) history.value = [];
  if (free) sample.value = newWeek(templates.find(item => item.id === 'bb-upper-lower'));
  go('practice', { free, practiceStep: 0, skipped: false });
}
async function save() {
  confirmSave.value?.close();
  if (!week.value || !count.value || props.running || props.busy) return;
  if (await props.save(week.value)) emit('exit', 'home');
  else focusPage();
}

function focusPage() {
  window.scrollTo(0, 0);
  page.value?.focus({ preventScroll: true });
}
onMounted(focusPage);
watch([screen, () => progress.value.practiceStep, () => editing.value?.index], () => void nextTick(focusPage));
</script>

<template>
  <section ref="page" class="tutorial" tabindex="-1" aria-label="OpenFit tutorial" @keydown.esc="escape">
    <div v-if="screen === 'frequency'" class="welcome tour-stack">
      <TutorialArt :complete="false" />
      <div class="card tour-stack">
        <h1>Welcome to OpenFit</h1>
        <p class="intro">Build a plan and try a practice workout.<br>No account needed.</p>
        <h2>How often do you want to train?</h2>
        <div class="frequency" role="group" aria-label="Training days a week">
          <button v-for="n in 7" :key="n" type="button" class="secondary" :aria-pressed="progress.frequency === n"
            :aria-label="n + (n === 1 ? ' day a week' : ' days a week')" @click="go('place', { frequency: n })">
            <strong>{{ n }}</strong><small>{{ n === 1 ? 'day' : 'days' }}</small>
          </button>
          <button type="button" class="secondary unsure" @click="go('place', { frequency: 0 })">I'm not sure yet</button>
        </div>
        <small>Per week · You can change this later.</small>
        <button type="button" class="quiet" @click="leave">Skip for now</button>
      </div>
    </div>
    <template v-else>
      <div class="bar">
        <button class="quiet" type="button" :disabled="busy" @click="back"><span aria-hidden="true">‹ </span>Back</button>
        <button class="quiet" type="button" :disabled="busy" @click="leave">Skip tour</button>
      </div>
      <div class="stages" role="list" aria-label="Setup progress">
        <span v-for="(label, i) of ['Plan', 'Customise', 'Practice', 'Finish']" :key="label" role="listitem"
          :class="{ complete: i < section }" :aria-current="i === section ? 'step' : undefined">{{ label }}</span>
      </div>
      <div v-if="screen === 'place'" class="tour-stack place">
        <h1>Where do you usually train?</h1>
        <p class="intro">We’ll use your answers to suggest a few plans. You can still browse them all.</p>
        <button v-for="option of places" :key="option" type="button" class="secondary"
          @click="go('plans', { place: option })">{{ option }} <span aria-hidden="true">›</span></button>
      </div>
      <PlanSuggestions v-else-if="screen === 'plans'" :frequency="progress.frequency" :place="progress.place"
        :draft="week ? title : undefined" @choose="choose" @free="practise(true)" @resume="editPlan()" />
      <template v-else-if="screen === 'customise' && week">
        <PlanDayEditor v-if="editing" guided :resume="editing.form" :weekday="dayLabels(week)[editing.index]"
          :initial="week.days[editing.index]" :busy="busy" :exercises="exercises" :save="saveDay" :save-exercise="addExercise"
          @checkpoint="form => { if (editing) editing.form = form; }" @close="closeDay" />
        <div v-else class="tour-stack">
          <h1>Make it yours</h1>
          <p class="intro"><strong>{{ title }}</strong> · {{ template ? 'Template for ' + cadence(template) : 'Custom plan' }}</p>
          <p class="guide" v-if="!count">Choose {{ progress.frequency || 'your' }} training {{ progress.frequency === 1 ? 'day' : 'days' }}.
            Tap a rest day to name it and add exercises. You can duplicate it afterwards.</p>
          <p v-else class="guide">Tap a day to edit, move or duplicate it. Tap a rest day to add training. Your changes stay in this draft.</p>
          <TourWeek mode="customise" :week="week" :exercises="exercises" :can-undo="!!history.length"
            @edit="index => go('customise', { editing: { index } })" @change="change" @undo="undo" />
          <button type="button" class="advance" :disabled="!count" @click="progress.reviewing ? go('finish') : practise(false)">Looks good</button>
          <button type="button" class="quiet" @click="go('plans')">Choose another plan</button>
        </div>
      </template>
      <PracticeWorkout v-else v-show="screen === 'practice'" v-model="progress.practiceStep" :choices="exercises" :place="progress.place"
        :week="progress.free ? undefined : week" @skip="go('finish', { skipped: true })" @done="go('switch')" />
      <ChangeDay v-if="screen === 'switch'" :week="example" @next="go('move')" />
      <div v-else-if="screen === 'move'" class="tour-stack">
        <h1>Move a training day</h1>
        <p class="intro">In Plans &amp; exercises, open a day and tap Move day to change the schedule.</p>
        <p class="guide">{{ progress.free ? 'Try moving a day on this sample plan. It won’t be saved.'
          : 'Try a move in your draft. Undo it to keep your original order, or keep the change when you save.' }}</p>
        <TourWeek mode="move" :week="example" :exercises="exercises" :can-undo="!!history.length" @change="change" @undo="undo" />
        <button type="button" class="advance" @click="go('finish')">{{ progress.free ? 'Finish tour' : 'Review my plan' }}</button>
      </div>
      <div v-else-if="screen === 'finish'" class="tour-stack finish">
        <TutorialArt complete />
        <h1>You’re ready to train!</h1>
        <p v-if="!progress.skipped" class="intro">Your practice workout wasn’t saved.</p>
        <template v-if="!progress.free && week">
          <h2>{{ title }}</h2>
          <TourWeek mode="finish" :week="week" :exercises="exercises" :can-undo="false" />
          <p v-if="running" class="guide">Finish your real workout before saving a plan. Pause now to keep this draft.</p>
          <template v-else>
            <p class="intro">You can change your plan later in Plans &amp; exercises.</p>
            <button type="button" class="advance" :disabled="busy" @click="hasPlan ? confirmSave?.showModal() : save()">{{ busy ? 'Saving…' : 'Save my plan' }}</button>
          </template>
          <button type="button" class="secondary" :disabled="busy" @click="editPlan(true)">Edit my plan</button>
        </template>
        <button type="button" class="secondary" :disabled="busy" @click="go('plans')">{{ progress.free ? 'Choose a plan' : 'Choose another plan' }}</button>
        <button v-if="running" type="button" @click="week ? $emit('pause') : $emit('exit', 'home')">Return to workout</button>
        <template v-else>
          <button type="button" :disabled="busy" :class="{ quiet: !progress.free }" @click="$emit('exit', 'free')">Continue without a plan</button>
          <small v-if="hasPlan">Continuing without a plan leaves your saved schedule unchanged.</small>
        </template>
      </div>
    </template>
    <dialog ref="discard" class="sheet" aria-labelledby="discard-title" @click.self="discard?.close()">
      <h2 id="discard-title">Keep your draft?</h2>
      <p>Resume later from Training or Settings. Your draft stays on this device.</p>
      <button type="button" @click="$emit('pause')">Resume later</button>
      <button type="button" class="quiet danger" @click="$emit('exit')">Discard draft</button>
      <button type="button" class="quiet" @click="discard?.close()">Cancel</button>
    </dialog>
    <dialog ref="replace" class="sheet" aria-labelledby="replace-title" @click.self="replace?.close()">
      <h2 id="replace-title">Start a new draft?</h2>
      <p>This will replace your draft of {{ title }}. Your saved plan will stay unchanged.</p>
      <button type="button" @click="startDraft">Start new draft</button>
      <button type="button" class="quiet" @click="replace?.close()">Keep draft</button>
    </dialog>
    <dialog ref="confirmSave" class="sheet" aria-labelledby="confirm-title" @click.self="confirmSave?.close()">
      <h2 id="confirm-title">Use this plan?</h2>
      <p>This replaces your saved schedule for {{ title }} and makes it your active plan. Your workout history stays unchanged.</p>
      <button type="button" @click="save">Use this plan</button>
      <button type="button" class="quiet" @click="confirmSave?.close()">Cancel</button>
    </dialog>
  </section>
</template>

<style scoped>
.tutorial { --highlight: #2563eb; max-width: 500px; margin: auto; outline: none; overflow-wrap: anywhere; }
:root[data-theme="dark"] .tutorial { --highlight: #8cbcff; }
.tutorial :deep(.tour-stack) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 13px; }
.tutorial :deep(.tour-stack > h1) { font-size: clamp(24px, 6.6vw, 30px); line-height: 1.12; }
.tutorial :deep(.tour-stack h2) { margin: 0; font-size: 18px; }
.tutorial :deep(.intro) { color: var(--muted); line-height: 1.45; }
.tutorial :deep(.guide) { color: var(--accent); background: var(--notice-bg); padding: 12px 14px; font-size: 15px; line-height: 1.4; border-radius: 12px; }
.welcome { align-content: center; justify-items: center; text-align: center; min-height: min(700px, calc(100dvh - 146px - var(--safe-bottom))); padding: 18px 0; }
.welcome > svg { height: clamp(86px, 17vh, 154px); }
.welcome .card { width: 100%; padding: 24px 18px 12px; }
.welcome .intro { margin-bottom: 8px; }
.frequency { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
.frequency button { display: grid; padding: 9px 3px; align-content: center; border-radius: 12px; }
.frequency strong { font-size: 22px; }
.frequency small { font-size: 12px; }
.frequency [aria-pressed=true] { outline: 2px solid var(--accent); }
.frequency .unsure { font-size: 12px; }
.bar { display: flex; justify-content: space-between; font-size: 14px; }
.stages { display: flex; gap: 6px; margin: 0 0 22px; text-align: center; font-size: 13px; color: var(--muted); }
.stages span { flex: 1; border-top: 4px solid var(--border); padding-top: 6px; }
.stages [aria-current] { color: var(--accent); border-color: var(--highlight); font-weight: 750; }
.stages .complete { border-color: var(--recorded); }
.advance:not(:disabled) { position: sticky; bottom: calc(12px + var(--safe-bottom)); z-index: 1; min-height: 48px; box-shadow: 0 0 0 6px var(--page), 0 3px 14px 6px var(--period-shadow); }
.place button { display: flex; justify-content: space-between; align-items: center; padding: 16px 18px; font-size: 17px; }
.finish > svg { height: 82px; margin: 0 auto; }
.finish h1, .finish p { text-align: center; }
@media (max-height: 740px) {
  .tutorial :deep(.tour-stack) { gap: 9px; }
  .welcome .card { padding: 16px 12px 6px; }
  .welcome > svg { height: 84px; }
  .welcome { padding: 8px 0; }
  .stages { margin-bottom: 10px; }
}
@media (prefers-reduced-motion: no-preference) {
  .tutorial > .tour-stack { animation: enter .2s ease-out; }
  @keyframes enter { from { opacity: .4; transform: translateY(5px); } }
}
</style>
