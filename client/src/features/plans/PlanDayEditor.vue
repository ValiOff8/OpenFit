<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import DayIconPicker from './DayIconPicker.vue';
import ExerciseBrowser from '../training/ExerciseBrowser.vue';
import ExerciseForm from '../training/ExerciseForm.vue';
import { exerciseOptionLabel, type ExerciseChoice } from '../training/exerciseCatalog';
import { editTargets, parseTargets } from './exerciseTargets';
import type { DayEditorDraft } from './editableDay';
import { maxDayExercises, maxExerciseName, type Exercise, type TrainingDay } from '../training/training';
import { exerciseItems, planCatalog, type PlanItem } from './trainingPlans';
import { useListReorder } from '../../shared/utilities/useListReorder';

const props = defineProps<{
  weekday: string; initial: TrainingDay; exercises: ExerciseChoice[]; busy: boolean;
  guided?: boolean; resume?: DayEditorDraft;
  save: (day: TrainingDay) => Promise<boolean>; saveExercise: (id: string, value: Exercise) => Promise<boolean>;
}>();
const emit = defineEmits<{ close: []; checkpoint: [draft: DayEditorDraft] }>();
const name = ref(props.resume?.name ?? (props.initial.rest && props.initial.name === 'Rest day' ? '' : props.initial.name));
const rest = ref(props.resume?.rest ?? (!!props.initial.rest && !props.guided));
const icon = ref(props.resume ? props.resume.icon : props.initial.icon);
const exercisesById = computed(() => new Map(props.exercises.map(item => [item.id, item])));
const session = planCatalog.sessions[props.initial.template?.sessionId ?? ''];
function base(id: string) { return exerciseItems(session, id)[0]?.item; }
const rows = ref(props.resume?.rows ?? props.initial.exerciseIds.map((id, i) => ({ id, fields: editTargets(base(id), props.initial.targets?.[i]) })));
if (props.guided) {
  watch([name, rest, icon, rows], () => {
    emit('checkpoint', { name: name.value, rest: rest.value, icon: icon.value, rows: rows.value });
  }, { deep: true });
}
const title = (id: string) => exercisesById.value.has(id) ? exerciseOptionLabel(exercisesById.value.get(id)!) : 'Unavailable exercise';
const showDuration = (id: string, item?: PlanItem) => !!item?.durationSeconds || !!item?.durationSecondsRange ||
  (!item && !!exercisesById.value.get(id)?.tracking?.includes('duration'));
const error = ref('');
const picker = useTemplateRef<HTMLDialogElement>('picker');
const confirmRest = useTemplateRef<HTMLDialogElement>('confirmRest');
const nameInput = useTemplateRef<HTMLInputElement>('nameInput');
const adding = ref(false);
const creating = ref(false);
const replacing = ref<number>();
async function openPicker(index?: number) {
  replacing.value = index;
  creating.value = false;
  adding.value = true;
  await nextTick();
  picker.value?.showModal();
}
function add(id: string) {
  if ((replacing.value === undefined && rows.value.length >= maxDayExercises) || rows.value.some(row => row.id === id)) return;
  const item = base(id);
  const fields = editTargets(item);
  if (!item) {
    fields.sets = '3';
    if (showDuration(id)) fields.duration = '30';
    else fields.reps = '10';
  }
  if (replacing.value === undefined) rows.value.push({ id, fields });
  else rows.value.splice(replacing.value, 1, { id, fields });
  picker.value?.close();
}
async function addCustom(exercise: Exercise) {
  const id = crypto.randomUUID();
  if (await props.saveExercise(id, exercise)) add(id);
}
const list = useTemplateRef<HTMLOListElement>('list');
const moveDialog = useTemplateRef<HTMLDialogElement>('moveDialog');
const moveFrom = ref(0);
const notice = ref('');
function move(source: number, destination: number) {
  if (props.busy || !rows.value[source] || !rows.value[destination] || source === destination) return;
  const [row] = rows.value.splice(source, 1);
  rows.value.splice(destination, 0, row);
  notice.value = title(row.id) + ' moved to position ' + (destination + 1) + ' of ' + rows.value.length + '.';
}
const { from, boundary, fingerY, touchStart, pointerStart, cancel, suppressClick } = useListReorder(list, move);
watch([rest, () => props.busy, () => rows.value.length], cancel);
function canHold(event: Event) {
  return !props.busy && rows.value.length > 1 && event.target instanceof Element &&
    !event.target.closest('label, input, button:not(.exercise-grip)');
}
function openPositions(index: number) {
  if (suppressClick()) return;
  moveFrom.value = index;
  moveDialog.value?.showModal();
}
async function choosePosition(index: number) {
  moveDialog.value?.close();
  move(moveFrom.value, index);
  await nextTick();
  list.value?.querySelectorAll<HTMLButtonElement>('.exercise-grip')[index]?.focus();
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
  if (props.guided && !rest.value && !rows.value.length) { error.value = 'Add an exercise or make this a rest day.'; return; }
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
    <button v-if="!guided" class="quiet week-back" type="button" :disabled="busy" @click="emit('close')">← Your week</button>
    <h2>Edit {{ weekday }}</h2>
    <p v-if="guided && !rest" class="week-hint">{{ !name.trim() ? 'Name this day after your focus, for example Upper Body.'
      : !rows.length ? 'Add your first exercise. Search by name or choose a muscle group.'
      : 'Adjust sets and reps for your plan. Use Replace to swap an exercise. The practice workout uses two sets only.' }}</p>
    <form @submit.prevent="save">
      <template v-if="!rest">
        <label for="weekly-day-name">Training day name</label>
        <input id="weekly-day-name" ref="nameInput" v-model="name" :maxlength="maxExerciseName" :disabled="busy" placeholder="e.g. Back">
      </template>
      <p v-else class="rest-day-info"><strong>Rest day</strong><small>No exercises scheduled.</small></p>
      <DayIconPicker v-model="icon" :day="{ rest: rest || undefined, template: initial.template }" :busy="busy" />
      <template v-if="!rest">
        <h3>Exercises</h3>
        <p v-if="rows.length > 1" class="week-hint">Hold and drag an exercise to change the order.</p>
        <ol ref="list" class="weekly-exercises" aria-label="Exercise order">
          <li v-for="(row, i) in rows" :key="row.id" data-reorder-item
            :class="{ lifted: from === i, 'insert-before': boundary === i, 'insert-after': boundary === rows.length && i === rows.length - 1 }"
            @touchstart.passive="canHold($event) && touchStart($event, i)" @pointerdown="canHold($event) && pointerStart($event, i)"
            @contextmenu="canHold($event) && $event.preventDefault()">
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
              <button v-if="rows.length > 1" type="button" class="quiet exercise-grip" :aria-label="'Move ' + title(row.id)"
                aria-haspopup="dialog" :disabled="busy" @click="openPositions(i)"><span aria-hidden="true"></span></button>
            </div>
            <button v-if="guided" class="quiet" type="button" :aria-label="'Replace ' + title(row.id)" @click="openPicker(i)">Replace</button>
          </li>
        </ol>
        <div v-if="from >= 0" class="reorder-label" :style="{ top: Math.max(4, fingerY - 46) + 'px' }" aria-hidden="true">{{ title(rows[from].id) }}</div>
        <p class="visually-hidden" role="status">{{ notice }}</p>
        <p v-if="!rows.length" class="muted">No exercises yet.</p>
        <button type="button" class="week-add" :disabled="busy || rows.length >= maxDayExercises" @click="openPicker()">＋ Add exercise</button>
      </template>
      <div class="day-type"><button class="quiet" type="button" :disabled="busy" @click="changeType">{{ rest ? 'Make training day' : 'Make rest day' }}</button></div>
      <p v-if="error" class="notice error" role="alert">{{ error }}</p>
      <div class="week-footer">
        <button type="button" class="quiet" :disabled="busy" @click="emit('close')">Cancel</button><button :disabled="busy">Save day</button>
      </div>
    </form>
    <dialog ref="moveDialog" class="sheet move-destination" aria-labelledby="move-exercise-title" @click.self="moveDialog?.close()">
      <h2 id="move-exercise-title">Move {{ rows[moveFrom] ? title(rows[moveFrom].id) : 'exercise' }} to</h2>
      <button v-for="(row, i) in rows" :key="row.id" type="button" class="quiet" :disabled="busy || i === moveFrom"
        @click="choosePosition(i)">{{ i + 1 }} · {{ title(row.id) }}</button>
      <button type="button" class="quiet" @click="moveDialog?.close()">Cancel</button>
    </dialog>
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
        <header class="catalog-title"><h2 id="week-add-heading">{{ creating ? 'New exercise' : replacing === undefined ? 'Add exercise' : 'Replace exercise' }}</h2>
          <button type="button" class="catalog-close" aria-label="Close exercise picker" @click="picker?.close()">×</button></header>
        <div v-if="creating" class="catalog-list"><ExerciseForm :busy="busy" @cancel="creating = false" @save="addCustom" /></div>
        <ExerciseBrowser v-else adding :exercises="exercises" :selected-ids="rows.map(row => row.id)" :busy="busy" @choose="add">
          <button type="button" class="quiet" :disabled="busy" @click="creating = true">New exercise</button>
        </ExerciseBrowser>
      </div>
    </dialog>
  </div>
</template>
