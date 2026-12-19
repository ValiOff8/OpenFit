<script setup lang="ts">
import { computed, ref } from 'vue';
import PlanBrowser from './PlanBrowser.vue';
import type { TrainingDay, TrainingRecord } from '../training/training';
import { localToday, planCatalog, type PlanPreferences } from './trainingPlans';
import type { SavedRecord } from '../../shared/records';

const props = defineProps<{
  preferences: PlanPreferences;
  busy: boolean;
  starting?: boolean;
  days: SavedRecord<TrainingDay>[];
  training: SavedRecord<TrainingRecord>[];
  save: (preferences: PlanPreferences, apply?: boolean) => Promise<boolean>;
}>();
const open = ref(false);
function browsePlans() { if (!props.busy) open.value = true; }
defineExpose({ browsePlans });
const plan = computed(() => planCatalog.plans.find(item => item.id === props.preferences.activeId));
const schedule = computed(() => plan.value?.schedule);
const startDate = computed(() => props.preferences.startDates[props.preferences.activeId] ?? localToday());

function changePlan(id: string, start = props.preferences.startDates[id] ?? localToday(), apply = true) {
  const startDates = { ...props.preferences.startDates };
  if (id) startDates[id] = start;
  return props.save({ ...props.preferences, activeId: id, startDates }, apply);
}

function changeStart(event: Event) {
  const field = event.target as HTMLInputElement;
  const start = field.value;
  field.value = startDate.value;
  if (start) void changePlan(props.preferences.activeId, start, false);
}
</script>

<template>
  <div class="plan-controls">
    <div class="exercise-control" :class="{ 'starting-template': starting }">
      <label for="training-plan">{{ starting ? 'Starting template' : 'Training plan' }}</label>
      <button type="button" id="training-plan" class="catalog-trigger" :value="plan?.id ?? ''" :disabled="busy"
        aria-haspopup="dialog" aria-describedby="plan-name" :aria-expanded="open" @click="browsePlans">
        <span id="plan-name">{{ plan?.name ?? 'My training days' }}</span>
        <span class="catalog-chevron" aria-hidden="true"></span>
      </button>
      <p v-if="starting">{{ plan && !schedule ? 'Choose a version to view this benchmark workout.' : 'A template fills in your week. You can edit every day.' }}</p>
      <PlanBrowser v-if="open" :apply-template="starting" :plan="plan" :days="days" :training="training" :choose="changePlan" @close="open = false" />
    </div>
    <slot />
    <div v-if="schedule && (schedule.kind === 'rolling' || schedule.days.length > 7)" class="exercise-control">
      <label for="plan-start">{{ schedule.kind === 'rolling' ? 'Cycle start date' : 'Week 1 (week of)' }}</label>
      <input id="plan-start" type="date" :value="startDate" :disabled="busy" @change="changeStart">
    </div>
  </div>
</template>
