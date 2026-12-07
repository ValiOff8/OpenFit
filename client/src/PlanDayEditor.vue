<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import DayIconPicker from './DayIconPicker.vue';
import ExerciseBrowser from './ExerciseBrowser.vue';
import ExerciseForm from './ExerciseForm.vue';
import { exerciseOptionLabel, type ExerciseChoice } from './exerciseCatalog';
import { editTargets, parseTargets } from './exerciseTargets';
import { maxDayExercises, maxExerciseName, type Exercise, type TrainingDay } from './training';
import { exerciseItems, planCatalog, type PlanItem } from './trainingPlans';

const props = defineProps<{
  weekday: string; initial: TrainingDay; exercises: ExerciseChoice[]; busy: boolean;
  save: (day: TrainingDay) => Promise<boolean>; saveExercise: (id: string, value: Exercise) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: [] }>();
const name = ref(props.initial.rest && props.initial.name === 'Rest day' ? '' : props.initial.name);
const rest = ref(!!props.initial.rest);
const icon = ref(props.initial.icon);
const exercisesById = computed(() => new Map(props.exercises.map(item => [item.id, item])));
const session = planCatalog.sessions[props.initial.template?.sessionId ?? ''];
function base(id: string) { return exerciseItems(session, id)[0]?.item; }
const rows = ref(props.initial.exerciseIds.map((id, i) => ({ id, fields: editTargets(base(id), props.initial.targets?.[i]) })));
const title = (id: string) => exercisesById.value.has(id) ? exerciseOptionLabel(exercisesById.value.get(id)!) : 'Unavailable exercise';
const showDuration = (id: string, item?: PlanItem) => !!item?.durationSeconds || !!item?.durationSecondsRange ||
  (!item && !!exercisesById.value.get(id)?.tracking?.includes('duration'));
const error = ref('');
const picker = useTemplateRef<HTMLDialogElement>('picker');
const confirmRest = useTemplateRef<HTMLDialogElement>('confirmRest');
const nameInput = useTemplateRef<HTMLInputElement>('nameInput');
const adding = ref(false);
const creating = ref(false);
async function openPicker() {
  creating.value = false;
  adding.value = true;
  await nextTick();
  picker.value?.showModal();
}
function add(id: string) {
  if (rows.value.length >= maxDayExercises || rows.value.some(row => row.id === id)) return;
  const item = base(id);
  const fields = editTargets(item);
  if (!item) {
    fields.sets = '3';
    if (showDuration(id)) fields.duration = '30';
    else fields.reps = '10';
  }
  rows.value.push({ id, fields });
  picker.value?.close();
}
async function addCustom(exercise: Exercise) {
  const id = crypto.randomUUID();
  if (await props.saveExercise(id, exercise)) add(id);
}
function move(index: number, direction: number) {
  const next = index + direction;
  if (next < 0 || next >= rows.value.length) return;
  rows.value.splice(next, 0, rows.value.splice(index, 1)[0]);
}
function changeType() {
  if (!rest.value) { confirmRest.value?.showModal(); return; }
  rest.value = false;
  void nextTick(() => nameInput.value?.focus());
}
async function save() {
  if (props.busy) return;
  error.value = '';
  if (!rest.value && !name.value.trim()) { error.value = 'Enter a training day name.'; nameInput.value?.focus(); return; }
  const day: TrainingDay = { name: name.value.trim() || 'Rest day', weekly: true, rest: rest.value || undefined,
    icon: icon.value, template: props.initial.template, exerciseIds: rows.value.map(row => row.id) };
  const targets = [];
  for (const row of rows.value) {
    const matches = exerciseItems(session, row.id);
    const item = matches[0]?.item;
    const workingSets = matches.length === 1 && matches[0].block.format === 'sets';
    try {
      if (workingSets && item.sets && !row.fields.sets.trim()) throw new Error('Enter the number of sets.');
      if (workingSets && (item.reps || item.repRange) && !row.fields.reps.trim()) throw new Error('Enter a rep count or range.');
      targets.push(parseTargets(row.fields, workingSets ? undefined : item));
    } catch (reason) {
      rest.value = false;
      error.value = title(row.id) + ' · ' + (reason instanceof Error ? reason.message : 'Check the exercise targets.');
      return;
    }
  }
  if (targets.some(Boolean)) day.targets = targets;
  if (await props.save(day)) emit('close');
}
</script>
<template>
  <div class="plan-day-editor">
    <button class="quiet week-back" type="button" :disabled="busy" @click="emit('close')">← Your week</button>
    <h2>Edit {{ weekday }}</h2>
    <form @submit.prevent="save">
      <template v-if="!rest">
        <label for="weekly-day-name">Training day name</label>
        <input id="weekly-day-name" ref="nameInput" v-model="name" :maxlength="maxExerciseName" :disabled="busy" placeholder="e.g. Back">
      </template>
      <p v-else class="rest-day-info"><strong>Rest day</strong><small>No exercises scheduled.</small></p>
      <DayIconPicker v-model="icon" :day="{ rest: rest || undefined, template: initial.template }" :busy="busy" />
      <template v-if="!rest">
        <h3>Exercises</h3>
        <ol class="weekly-exercises" aria-label="Exercise order">
          <li v-for="(row, i) in rows" :key="row.id">
            <div class="weekly-exercise-heading">
              <span class="week-ordinal" aria-hidden="true">{{ i + 1 }}</span><strong>{{ title(row.id) }}</strong>
              <button type="button" class="quiet danger" :aria-label="'Remove ' + title(row.id)" :disabled="busy" @click="rows.splice(i, 1)">Remove</button>
            </div>
            <div class="weekly-exercise-fields">
              <label>Sets<input v-model="row.fields.sets" inputmode="numeric" :aria-label="'Sets for ' + title(row.id)" :disabled="busy"></label>
              <label v-if="!showDuration(row.id, base(row.id)) || row.fields.reps">Reps<input v-model="row.fields.reps"
                :aria-label="'Reps for ' + title(row.id)" :disabled="busy" placeholder="8–12"></label>
              <label v-if="showDuration(row.id, base(row.id))">Duration (s)<input v-model="row.fields.duration" inputmode="numeric"
                :aria-label="'Duration in seconds for ' + title(row.id)" :placeholder="base(row.id)?.durationSecondsRange?.join('–')" :disabled="busy"></label>
              <div class="exercise-order">
                <button type="button" class="secondary" :aria-label="'Move ' + title(row.id) + ' up'" :disabled="busy || i === 0" @click="move(i, -1)">↑</button>
                <button type="button" class="secondary" :aria-label="'Move ' + title(row.id) + ' down'" :disabled="busy || i === rows.length - 1" @click="move(i, 1)">↓</button>
              </div>
            </div>
          </li>
        </ol>
        <p v-if="!rows.length" class="muted">No exercises yet.</p>
        <button type="button" class="week-add" :disabled="busy || rows.length >= maxDayExercises" @click="openPicker">＋ Add exercise</button>
      </template>
      <div class="day-type"><button class="quiet" type="button" :disabled="busy" @click="changeType">{{ rest ? 'Make training day' : 'Make rest day' }}</button></div>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <div class="week-footer">
        <button type="button" class="quiet" :disabled="busy" @click="emit('close')">Cancel</button><button :disabled="busy">Save day</button>
      </div>
    </form>
    <dialog ref="confirmRest" class="sheet week-confirm" aria-labelledby="rest-question" @click.self="confirmRest?.close()">
      <h2 id="rest-question">Make {{ weekday }} a rest day?</h2>
      <p>{{ rows.length ? 'Your exercises will be kept for when you switch back to a training day.' : 'No exercises will be scheduled for this day.' }}</p>
      <div class="week-footer">
        <button type="button" class="quiet" autofocus @click="confirmRest?.close()">Keep training day</button>
        <button type="button" @click="rest = true; confirmRest?.close()">Make rest day</button>
      </div>
    </dialog>
    <dialog v-if="adding" ref="picker" class="catalog-dialog" aria-labelledby="week-add-heading" @click.self="picker?.close()" @close="adding = false">
      <div class="catalog-page">
        <header class="catalog-title"><h2 id="week-add-heading">{{ creating ? 'New exercise' : 'Add exercise' }}</h2>
          <button type="button" class="catalog-close" aria-label="Close exercise picker" @click="picker?.close()">×</button></header>
        <div v-if="creating" class="catalog-list"><ExerciseForm :busy="busy" @cancel="creating = false" @save="addCustom" /></div>
        <ExerciseBrowser v-else adding :exercises="exercises" :selected-ids="rows.map(row => row.id)" :busy="busy" @choose="add">
          <button type="button" class="quiet" :disabled="busy" @click="creating = true">New exercise</button>
        </ExerciseBrowser>
      </div>
    </dialog>
  </div>
</template>
