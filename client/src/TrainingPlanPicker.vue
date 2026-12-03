<script setup lang="ts">
import { computed } from 'vue';
import { localToday, planCatalog, planGroups, type PlanPreferences } from './trainingPlans';

const props = defineProps<{ preferences: PlanPreferences; busy: boolean }>();
const emit = defineEmits<{ select: [preferences: PlanPreferences] }>();
const plan = computed(() => planCatalog.plans.find(item => item.id === props.preferences.activeId));
const schedule = computed(() => plan.value?.schedule);
const startDate = computed(() => props.preferences.startDates[props.preferences.activeId] ?? localToday());

function changePlan(event: Event, changeStart = false) {
  const field = event.target as HTMLSelectElement | HTMLInputElement;
  const id = changeStart ? props.preferences.activeId : field.value;
  const start = changeStart ? field.value : props.preferences.startDates[id] ?? localToday();
  field.value = changeStart ? startDate.value : plan.value?.id ?? '';
  if (!start) return;
  const startDates = { ...props.preferences.startDates };
  if (id) startDates[id] = start;
  emit('select', { ...props.preferences, activeId: id, startDates });
}
</script>

<template>
  <div class="plan-controls">
    <div class="exercise-control">
      <label for="training-plan">Training plan</label>
      <select id="training-plan" :value="plan?.id ?? ''" :disabled="busy" @change="changePlan($event)">
        <option value="">My training days</option>
        <optgroup v-for="group in planGroups" :key="group.key" :label="group.name">
          <option v-for="p in planCatalog.plans.filter(p => p.category === group.key)" :key="p.id" :value="p.id">{{ p.name }}</option>
        </optgroup>
      </select>
    </div>
    <slot />
    <div v-if="schedule && (schedule.kind === 'rolling' || schedule.days.length > 7)" class="exercise-control">
      <label for="plan-start">{{ schedule.kind === 'rolling' ? 'Cycle start date' : 'Week 1 (week of)' }}</label>
      <input id="plan-start" type="date" :value="startDate" :disabled="busy" @change="changePlan($event, true)">
    </div>
  </div>
</template>
