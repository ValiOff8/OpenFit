<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import DayHistory from './DayHistory.vue';
import FeatureTip from './FeatureTip.vue';
import DayIcon from './DayIcon.vue';
import PlanDayEditor from './PlanDayEditor.vue';
import TrainingPlanPicker from './TrainingPlanPicker.vue';
import { dayIcon } from './dayIcons';
import { availableExercises } from './exerciseCatalog';
import { blockTitle, localToday, scheduleIndex, type PlanPreferences, type PlanTemplate } from './trainingPlans';
import { weekdays, type TrainingDayChoice } from './trainingDayChoices';
import type { Exercise, TrainingDay, TrainingRecord, WeekSchedule } from './training';
import { useListReorder } from './useListReorder';
import type { ViewRow } from './vault';

const props = defineProps<{
  slots: TrainingDayChoice[]; calendar: PlanTemplate; scheduleRow?: ViewRow<WeekSchedule>;
  preferences: PlanPreferences; days: ViewRow<TrainingDay>[]; training: ViewRow<TrainingRecord>[]; busy: boolean;
  chooseTemplate: (preferences: PlanPreferences, apply?: boolean) => Promise<boolean>; canUndo: boolean;
  saveWeekday: (index: number, day: TrainingDay, dayStamp: string | null, stamp: string | null) => Promise<boolean>;
  rearrange: (order: number[], stamp: string | null) => Promise<boolean>;
  saveExercise: (id: string, value: Exercise) => Promise<boolean>;
}>();
const emit = defineEmits<{ undo: []; savedDays: [] }>();
const date = defineModel<string>('date', { required: true });
const catalog = computed(() => availableExercises(props.training));
const expanded = ref(0);
const stamp = computed(() => props.scheduleRow?.stamp ?? null);
const startDate = computed(() => props.preferences.startDates[props.preferences.activeId] ?? localToday());
const visible = computed(() => {
  const monday = new Date((date.value || localToday()) + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  return weekdays.map((label, position) => {
    const iso = new Date(monday.getTime() + position * 86400000).toISOString().slice(0, 10);
    const index = scheduleIndex(props.calendar.schedule!, iso, startDate.value);
    return { label, index, slot: index === undefined ? undefined : props.slots[index] };
  });
});
const count = computed(() => visible.value.filter(({ slot }) => slot && !slot.day.rest).length);
const restCount = computed(() => visible.value.filter(({ slot }) => slot?.day.rest).length);
const blocked = computed(() => props.busy || !!props.scheduleRow?.conflict);
const list = useTemplateRef<HTMLElement>('list');
const moveDialog = useTemplateRef<HTMLDialogElement>('moveDialog');
const moveFrom = ref(0);
const notice = ref('');
const editing = ref<{ day: TrainingDay; index: number; weekday: string; dayStamp: string | null; stamp: string | null }>();
const dayStamp = (slot: TrainingDayChoice) => slot.personal?.row.stamp ?? null;
const unavailable = (slot: TrainingDayChoice) => !!props.scheduleRow?.local && !slot.personal?.row.local;
function edit(position: number) {
  const { slot, index, label } = visible.value[position];
  if (!slot || index === undefined || unavailable(slot)) return;
  editing.value = { day: slot.day, index, weekday: label, dayStamp: dayStamp(slot), stamp: stamp.value };
  window.scrollTo(0, 0);
}
function save(day: TrainingDay) {
  const draft = editing.value!;
  return props.saveWeekday(draft.index, day, draft.dayStamp, draft.stamp);
}
function closeEditor() {
  editing.value = undefined;
  void nextTick(() => list.value?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus());
}
const picker = useTemplateRef<InstanceType<typeof TrainingPlanPicker>>('picker');
defineExpose({ backAction: computed(() => editing.value ? closeEditor : undefined), browsePlans: () => picker.value?.browsePlans() });
async function move(from: number, to: number) {
  if (blocked.value || from === to || !visible.value[from]?.slot || !visible.value[to]?.slot) return;
  const positions = visible.value.filter(row => row.index !== undefined).map(row => row.index!);
  const moved = [...positions];
  const origin = positions.indexOf(visible.value[from].index!);
  const destination = positions.indexOf(visible.value[to].index!);
  moved.splice(destination, 0, moved.splice(origin, 1)[0]);
  const order = props.slots.map((_, i) => i);
  positions.forEach((index, i) => { order[index] = moved[i]; });
  const name = visible.value[from].slot!.day.rest ? 'Rest day' : visible.value[from].slot!.day.name;
  if (await props.rearrange(order, stamp.value)) {
    expanded.value = to;
    notice.value = name + ' moved to ' + weekdays[to] + '.';
  }
}
const { from, boundary, fingerY, touchStart, pointerStart, suppressClick, cancel } = useListReorder(list, (source, destination) => {
  const first = visible.value.findIndex(day => day.slot);
  void move(source, Math.max(first, destination));
});
watch([stamp, date], cancel);
watch(() => props.preferences.activeId, () => { expanded.value = 0; editing.value = undefined; notice.value = ''; });
function openMove(i: number) { moveFrom.value = i; moveDialog.value?.showModal(); }
function chooseDestination(to: number) { moveDialog.value?.close(); void move(moveFrom.value, to); }
const expandedTargets = computed(() => {
  const slot = visible.value[expanded.value]?.slot;
  const byId = new Map(slot?.exercises.map(exercise => [exercise.id, exercise]));
  return slot?.day.exerciseIds.map(id => byId.get(id) ?? { id, name: 'Unavailable exercise', targets: [] }) ?? [];
});
const repsOnly = computed(() => expandedTargets.value.every(exercise => exercise.targets.every(target =>
  (!target.block || target.block.format === 'sets') && / reps?(?: per side)?$/.test(target.text))));
</script>
<template>
  <PlanDayEditor v-if="editing" :key="editing.index" :weekday="editing.weekday" :initial="editing.day" :exercises="catalog"
    :busy="blocked" :save="save" :save-exercise="saveExercise" @close="closeEditor" />
  <section v-else class="weekly-planner" aria-label="Weekly plan">
    <TrainingPlanPicker ref="picker" starting :preferences="preferences" :days="days" :training="training" :busy="blocked" :save="chooseTemplate" />
    <div v-if="canUndo" class="template-feedback"><span>Template applied.</span><button type="button" class="quiet" :disabled="blocked" @click="emit('undo')">Undo</button></div>
    <div class="week-heading"><h2>Your week</h2><small>{{ count }} training {{ count === 1 ? 'day' : 'days' }} · {{ restCount }} rest {{ restCount === 1 ? 'day' : 'days' }}</small></div>
    <FeatureTip v-if="count" feature="week">Hold and drag a day to move it, or open the day and choose Move day.</FeatureTip>
    <div ref="list" class="weekday-list">
      <article v-for="({ label, slot }, i) in visible" :key="label" class="weekday" :class="{
        expanded: expanded === i, 'rest-slot': slot?.day.rest, lifted: from === i,
        'insert-before': from >= 0 && boundary === i, 'insert-after': from >= 0 && boundary === 7 && i === 6,
      }">
        <button type="button" class="weekday-toggle" data-reorder-item :aria-expanded="expanded === i" :aria-controls="'weekday-panel-' + i"
          :disabled="!slot" @touchstart.passive="slot && !blocked && touchStart($event, i)" @pointerdown="slot && !blocked && pointerStart($event, i)"
          @contextmenu.prevent @click="!suppressClick() && (expanded = expanded === i ? -1 : i)">
          <DayIcon :icon="slot ? dayIcon(slot.day) : 'rest'" />
          <span class="weekday-title"><small>{{ label }}</small><strong>{{ slot ? slot.day.rest ? 'Rest day' : slot.day.name : 'Before plan start' }}</strong></span>
          <small v-if="slot && !slot.day.rest">{{ slot.day.exerciseIds.length }} {{ slot.day.exerciseIds.length === 1 ? 'exercise' : 'exercises' }}</small>
          <span class="week-chevron" aria-hidden="true"></span>
        </button>
        <div v-if="slot" v-show="expanded === i" :id="'weekday-panel-' + i" class="weekday-detail">
          <template v-if="expanded === i">
            <p v-if="slot.day.rest || !slot.day.exerciseIds.length" class="muted">{{ slot.day.rest ? 'No exercises scheduled.' : 'No exercises yet.' }}</p>
            <table v-else class="week-targets" :class="{ 'reps-only': repsOnly }"><thead><tr><th scope="col">Exercise</th><th scope="col">{{ repsOnly ? 'Sets × reps' : 'Target' }}</th></tr></thead>
              <tbody><tr v-for="exercise in expandedTargets" :key="exercise.id">
                <td>{{ exercise.name }}</td>
                <td><template v-for="(target, t) in exercise.targets" :key="t">
                  <small v-if="target.block && target.block.format !== 'sets'">{{ blockTitle(target.block) }}</small>
                  <span>{{ repsOnly ? target.text.replace(/ reps?\b/, '') : target.text }}</span><a v-if="target.block?.sourceUrl" :href="target.block.sourceUrl" target="_blank" rel="noopener noreferrer">Open guided class</a>
                </template><span v-if="!exercise.targets.length">—</span></td>
              </tr></tbody>
            </table>
            <div class="week-detail-actions"><button class="quiet" type="button" :disabled="blocked" :aria-label="'Move ' + label" @click="openMove(i)">Move day</button>
              <button type="button" class="secondary" :disabled="blocked || unavailable(slot) || !!slot.personal?.row.conflict" :aria-label="'Edit day for ' + label" @click="edit(i)">Edit day →</button></div>
            <DayHistory v-if="!slot.day.rest && slot.exercises.length && training.some(row => row.local?.kind === 'session')" :exercises="slot.exercises" :rows="training" />
          </template>
        </div>
      </article>
    </div>
    <div v-if="from >= 0" class="reorder-label" :style="{ top: Math.max(4, fingerY - 46) + 'px' }" aria-hidden="true">
      {{ visible[from].slot?.day.rest ? 'Rest day' : visible[from].slot?.day.name }}
    </div>
    <p class="visually-hidden" role="status">{{ notice }}</p>
    <details class="week-date-options" :open="calendar.schedule!.days.length !== 7">
      <summary>Training date</summary><label for="weekly-date">Training date</label>
      <input id="weekly-date" v-model="date" type="date">
    </details>
    <button v-if="!preferences.activeId" class="quiet" type="button" @click="emit('savedDays')">Saved training days ›</button>
    <dialog ref="moveDialog" class="sheet move-destination" aria-labelledby="move-weekday-title" @click.self="moveDialog?.close()">
      <h2 id="move-weekday-title">Move {{ weekdays[moveFrom] }} to</h2>
      <button v-for="({ label, slot }, i) in visible" :key="label" class="quiet" type="button" :disabled="!slot || i === moveFrom" @click="chooseDestination(i)">{{ label }}</button>
      <button type="button" class="quiet" @click="moveDialog?.close()">Cancel</button>
    </dialog>
  </section>
</template>
