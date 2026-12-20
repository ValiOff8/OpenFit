<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import DayIcon from '../plans/DayIcon.vue';
import { dayIcon } from '../plans/dayIcons';
import { dayExercise, planCatalog } from '../plans/trainingPlans';
import type { DraftWeek } from '../plans/useTrainingPlan';
import { exerciseOptionLabel, type ExerciseChoice } from '../training/exerciseCatalog';
import type { TrainingDay } from '../training/training';
import { dayLabels, scheduled } from './tourPlan';

const props = defineProps<{
  week: DraftWeek; exercises: ExerciseChoice[]; mode: 'customise' | 'finish' | 'move'; canUndo: boolean;
}>();
const emit = defineEmits<{ edit: [index: number]; change: [days: TrainingDay[]]; undo: [] }>();
const labels = computed(() => dayLabels(props.week));
const training = computed(() => scheduled(props.week.days));
const open = ref<number>(props.mode === 'move' ? training.value[0] : -1);
const copy = ref(false);
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const message = ref('');
const byId = computed(() => new Map(props.exercises.map(item => [item.id, item])));
const details = computed(() => {
  const day = props.week.days[open.value];
  const session = planCatalog.sessions[day?.template?.sessionId ?? ''];
  return day?.exerciseIds.map((id, i) => {
    const exercise = byId.value.get(id);
    return dayExercise({ id, name: exercise ? exerciseOptionLabel(exercise) : 'Unavailable exercise' }, session, day.targets?.[i]);
  });
});

function toggle(i: number) {
  const rest = props.week.days[i].rest;
  if (rest && props.mode === 'customise') emit('edit', i);
  else if (!rest) open.value = open.value === i ? -1 : i;
}

function destination(duplicate: boolean) {
  copy.value = duplicate;
  dialog.value?.showModal();
}

function move(i: number) {
  dialog.value?.close();
  const days = props.week.days.slice();
  const source = days[open.value];
  if (copy.value) days[i] = { ...source };
  else days.splice(i, 0, days.splice(open.value, 1)[0]);
  message.value = source.name + (copy.value ? ' copied to ' : ' moved to ') + labels.value[i] + '.';
  open.value = i;
  emit('change', days);
  void nextTick(() => feedback.value?.scrollIntoView({ block: 'nearest' }));
}
const feedback = useTemplateRef<HTMLElement>('feedback');
function undo() {
  open.value = -1;
  message.value = 'Last change undone.';
  emit('undo');
}
</script>

<template>
  <div class="tour-week" :class="{ compact: mode === 'finish' }">
    <div v-if="mode !== 'finish'" ref="feedback" class="feedback">
      <small role="status">{{ message || training.length + (training.length === 1 ? ' training day' : ' training days') }}</small>
      <button v-if="canUndo" type="button" class="quiet" @click="undo">Undo</button>
    </div>
    <div class="card days">
      <div v-for="(day, i) in week.days" :key="i" class="row">
        <button type="button" class="quiet toggle" :class="{ rest: day.rest }" :disabled="day.rest && mode !== 'customise'"
          :aria-expanded="!day.rest && open === i" @click="toggle(i)">
          <DayIcon :icon="dayIcon(day)" />
          <span><small>{{ labels[i] }}</small><strong>{{ day.rest ? 'Rest day' : day.name }}</strong></span>
          <span aria-hidden="true">{{ day.rest ? mode === 'customise' ? '＋' : '' : open === i ? '−' : '›' }}</span>
        </button>
        <div v-if="open === i && !day.rest" class="detail">
          <ul v-if="mode !== 'move'">
            <li v-for="item in details" :key="item.id">{{ item.name }}
              <small v-for="(target, t) in item.targets" :key="t">{{ target.text }}</small>
            </li>
          </ul>
          <div v-if="mode !== 'finish'" class="actions">
            <button type="button" class="secondary" @click="destination(false)">Move day</button>
            <template v-if="mode === 'customise'">
              <button type="button" class="quiet" @click="destination(true)">Duplicate day</button>
              <button type="button" @click="emit('edit', i)">Edit day</button>
            </template>
          </div>
        </div>
      </div>
    </div>
    <dialog ref="dialog" class="sheet move-destination" aria-labelledby="tour-destination" @click.self="dialog?.close()">
      <h2 id="tour-destination">{{ copy ? 'Copy' : 'Move' }} {{ labels[open] }} to</h2>
      <p class="muted">{{ copy ? 'A copy replaces the selected day in your draft. You can undo this.' : 'Days in between shift by one place.' }}</p>
      <button v-for="(day, i) in week.days" :key="i" type="button" class="quiet" :disabled="i === open" @click="move(i)">
        {{ labels[i] }} · {{ day.rest ? 'Rest day' : day.name }}
      </button>
      <button type="button" class="quiet" @click="dialog?.close()">Cancel</button>
    </dialog>
  </div>
</template>

<style scoped>
.days { padding: 2px 12px; }
.row + .row { border-top: 1px solid var(--border); }
.toggle.quiet { padding: 8px 0; display: grid; grid-template-columns: 35px minmax(0, 1fr) 20px; align-items: center; gap: 12px; width: 100%; text-align: left; }
.toggle span:nth-child(2) { display: grid; color: var(--text); }
.toggle span:last-child { font-size: 20px; text-align: center; }
.toggle.rest strong { color: var(--muted); font-weight: 450; font-size: 14px; }
.toggle:disabled { opacity: 1; }
.toggle :deep(.day-icon) { width: 35px; height: 35px; }
.compact .toggle { padding-block: 4px; gap: 8px; }
.compact .rest { min-height: 32px; }
.compact .rest :deep(.day-icon) { height: 24px; width: 24px; margin: auto; }
.compact .toggle span:nth-child(2) { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 6px; }
.compact .toggle small { min-width: 80px; }
.compact .toggle strong { font-size: 14px; }
.detail { padding: 0 0 10px; }
ul { padding: 0; margin: 0 0 10px; list-style: none; }
li { font-size: 14px; padding: 5px 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px; }
li small { font-size: 13px; }
.actions, .feedback { display: flex; align-items: center; gap: 6px; justify-content: space-between; flex-wrap: wrap; }
.actions button { font-size: 14px; padding-inline: 8px; flex-grow: 1; }
.feedback { min-height: 34px; margin-bottom: 5px; }
</style>
