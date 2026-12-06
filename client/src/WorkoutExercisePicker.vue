<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { availableExercises, type ExerciseChoice } from './exerciseCatalog';
import { maxDayExercises, type Exercise, type TrainingDay, type TrainingRecord } from './training';
import { planCatalog } from './trainingPlans';
import type { ViewRow } from './vault';
import type { WorkoutAddition } from './workout';

const props = defineProps<{
  history: ViewRow<TrainingRecord>[];
  selectedIds: string[];
  busy: boolean;
  linked: boolean;
  day?: TrainingDay;
  add: (exercise: ExerciseChoice, addition: WorkoutAddition) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const newExercise = useTemplateRef<HTMLButtonElement>('newExercise');
const exercises = computed(() => availableExercises(props.history));
type Scope = 'workout' | 'plan';
const scope = ref<Scope | undefined>(props.linked ? undefined : 'workout');
const plan = computed(() => planCatalog.plans.find(item => item.id === props.day?.template?.planId));
const dayLabel = computed(() => [plan.value?.name, props.day?.name].filter(Boolean).join(' · '));
const unavailable = computed(() => !props.day ? 'Training day unavailable. Review it in Plans & exercises.'
  : props.day.exerciseIds.length >= maxDayExercises ? 'This training day has reached its exercise limit.' : '');
const scopeLabel = computed(() => scope.value === 'plan' ? 'Add to plan · ' + (props.day?.name ?? 'Unavailable') : 'This workout only');
const creating = ref(false);
const saving = ref(false);
const busy = computed(() => props.busy || saving.value);
const error = ref('');
onMounted(() => dialog.value?.showModal());

async function setScope(next?: Scope) {
  scope.value = next;
  error.value = '';
  await nextTick();
  dialog.value?.querySelector<HTMLButtonElement>(next ? '.scope-back' : '.scope-option')?.focus();
}

async function add(exercise: ExerciseChoice, custom?: Exercise) {
  if (busy.value || !scope.value || props.selectedIds.includes(exercise.id)) return;
  saving.value = true;
  error.value = '';
  try {
    await props.add(exercise, { permanent: scope.value === 'plan', custom });
    dialog.value?.close();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not add this exercise. Try again.';
  } finally {
    saving.value = false;
  }
}

function choose(id: string) {
  const exercise = exercises.value.find(item => item.id === id);
  if (exercise) void add(exercise);
}

function save(exercise: Exercise) {
  void add({ ...exercise, id: crypto.randomUUID() }, exercise);
}

function cancelCreation() {
  creating.value = false;
  error.value = '';
  void nextTick(() => newExercise.value?.focus());
}

function back(event: Event) {
  if (busy.value) event.preventDefault();
  else if (creating.value) { event.preventDefault(); cancelCreation(); }
  else if (props.linked && scope.value) { event.preventDefault(); void setScope(); }
}
</script>

<template>
  <dialog ref="dialog" class="catalog-dialog" :class="{ 'plan-sheet': !scope }" aria-labelledby="workout-picker-title"
    @click.self="!busy && dialog?.close()" @cancel.self="back" @close.self="emit('close')">
    <div :class="scope ? 'catalog-page' : 'sheet-body'">
      <header>
        <div class="catalog-title">
          <div>
            <h2 id="workout-picker-title">{{ creating ? 'New exercise' : 'Add exercise' }}</h2>
            <small v-if="!scope">{{ dayLabel }}</small>
            <button v-else-if="linked && !creating" class="quiet scope-back" type="button" :disabled="busy"
              aria-label="Change where to add exercise" @click="setScope()">‹ {{ scopeLabel }}</button>
            <small v-else>{{ scopeLabel }}<template v-if="creating"> · Also saved to My exercises</template></small>
          </div>
          <button class="catalog-close" type="button" aria-label="Close exercises" :disabled="busy" @click="dialog?.close()">×</button>
        </div>
        <p v-if="error" role="alert" class="notice error">{{ error }}</p>
      </header>
      <div v-if="!scope" class="catalog-list scope-options">
        <button type="button" class="scope-option" aria-label="This workout only" aria-describedby="scope-once"
          :disabled="busy" @click="setScope('workout')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>This workout only<small id="scope-once">Leave your plan unchanged.</small></span>
          <span class="catalog-chevron" aria-hidden="true"></span>
        </button>
        <button type="button" class="scope-option" aria-label="Add to plan" aria-describedby="scope-repeat"
          :disabled="busy || !!unavailable" @click="setScope('plan')">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m16 3 4 4-4 4M4 12V9a2 2 0 0 1 2-2h14M8 21l-4-4 4-4m12-1v3a2 2 0 0 1-2 2H4"/>
          </svg>
          <span>Add to plan<small id="scope-repeat">{{ unavailable || 'Add it now and keep it for future sessions of this training day.' }}</small></span>
          <span class="catalog-chevron" aria-hidden="true"></span>
        </button>
      </div>
      <ExerciseBrowser v-else v-show="!creating" adding :exercises="exercises" :selected-ids="selectedIds" :busy="busy" @choose="choose">
        <button ref="newExercise" type="button" class="quiet" :disabled="busy" @click="error = ''; creating = true">New exercise</button>
      </ExerciseBrowser>
      <div v-if="creating" class="catalog-list">
        <ExerciseForm :busy="busy" @save="save" @cancel="cancelCreation" />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.catalog-title { align-items: start; }
.catalog-title small, .scope-option small {
  display: block; color: var(--muted); font-size: 14px; font-weight: 400; overflow-wrap: anywhere;
}
.sheet-body header { padding-top: 12px; }
.scope-options { padding-top: 4px; }
.scope-option {
  display: flex; align-items: center; gap: 12px; width: 100%; padding: 16px 13px; text-align: start;
  color: var(--text); background: transparent; border: 1px solid var(--border); border-radius: 16px;
}
.scope-option + .scope-option { margin-top: 10px; }
.scope-option:active:not(:disabled) { background: var(--hover); }
@media (hover: hover) { .scope-option:hover:not(:disabled) { background: var(--hover); } }
.scope-option small { margin-top: 4px; }
.scope-option svg {
  width: 40px; flex: none; padding: 9px; border-radius: 12px; background: var(--selected); color: var(--accent);
  fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
}
button.scope-back { min-height: 38px; margin-left: -8px; padding-block: 4px; font-size: 14px; text-align: start; overflow-wrap: anywhere; }
.notice { margin: 0 0 10px; }
</style>
