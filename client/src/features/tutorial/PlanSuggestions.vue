<script setup lang="ts">
import { computed, ref } from 'vue';
import { weekdays } from '../plans/trainingDayChoices';
import { planCatalog, type PlanTemplate } from '../plans/trainingPlans';
import { cadence, suggestions, templates, type Place } from './tourPlan';

const props = defineProps<{ frequency: number; place: Place; draft?: string }>();
defineEmits<{ choose: [plan?: PlanTemplate]; free: []; resume: [] }>();
const all = ref(false);
const matches = computed(() => suggestions(props.frequency, props.place));
const visible = computed(() => all.value ? templates : matches.value);
const preview = (plan: PlanTemplate) => plan.sessionIds.slice(0, 2).map(id => planCatalog.sessions[id].name).join(' · ');
</script>

<template>
  <div class="tour-stack">
    <h1>Let’s find your training plan</h1>
    <p v-if="draft" class="guide">You have a draft. You can try another plan before saving.</p>
    <button v-if="draft" class="secondary" type="button" @click="$emit('resume')">Continue with {{ draft }}</button>
    <p v-if="frequency === 1 || frequency === 7" class="intro">No template has exactly {{ frequency }} {{ frequency === 1 ? 'day' : 'days' }} a week.</p>
    <p class="guide">Adapting a similar plan is usually quicker than starting from scratch.</p>
    <div class="options">
      <h2>{{ all ? 'All plans' : 'Suggested for you' }}</h2>
      <button type="button" class="quiet" @click="all = !all">{{ all ? 'Show suggestions' : 'View all plans' }}</button>
    </div>
    <button v-for="plan in visible" :key="plan.id" type="button" class="card option" :aria-label="plan.name" @click="$emit('choose', plan)">
      <strong>{{ plan.name }}</strong>
      <small>{{ cadence(plan) }} · {{ plan.level }}</small>
      <span class="strip" aria-hidden="true">
        <span v-for="(id, i) in plan.schedule!.days.slice(0, plan.schedule!.kind === 'rolling' ? 8 : 7)" :key="i" :class="{ on: id }">
          {{ plan.schedule!.kind === 'rolling' ? i + 1 : weekdays[i].slice(0, 2) }}
        </span>
      </span>
      <small class="preview">{{ preview(plan) }}</small>
    </button>
    <button type="button" class="secondary" @click="$emit('choose')">Create my own plan</button>
    <button type="button" class="quiet" @click="$emit('free')">Train without a plan</button>
  </div>
</template>

<style scoped>
.options { display: flex; justify-content: space-between; align-items: center; gap: 4px; margin-block: -6px; }
.options .quiet { font-size: 14px; }
button.option { position: relative; text-align: left; color: var(--text); padding: 11px 14px; display: grid; gap: 4px; }
button.option:hover { border-color: var(--accent); background: var(--surface); }
.option::after { content: '›'; color: var(--accent); position: absolute; right: 14px; top: 9px; font-size: 22px; }
.option strong { padding-right: 14px; }
.option small { font-weight: 500; }
.strip { display: flex; gap: 4px; margin-block: 4px; }
.strip span { flex: 1; text-align: center; color: var(--muted); font-size: 12px; background: var(--page); padding: 4px 0; border-radius: 6px; }
.strip .on { color: var(--accent); background: var(--selected); font-weight: 800; box-shadow: inset 0 -2px var(--accent); }
.preview { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
</style>
