<script setup lang="ts">
import { computed } from 'vue';
import { blockTitle, itemTarget, sessionExercises, type DayExercise, type PlanSession } from './trainingPlans';

const props = defineProps<{ session?: PlanSession; exercises: DayExercise[]; preview?: boolean }>();
const byId = computed(() => new Map(props.exercises.map(exercise => [exercise.id, exercise])));
const planOrder = computed(() => {
  if (!props.session) return false;
  const original = sessionExercises(props.session);
  return original.length === props.exercises.length && props.exercises.every((exercise, index) => exercise.id === original[index]);
});
const personal = computed(() => !planOrder.value || props.exercises.some(exercise => exercise.override));
</script>

<template>
  <details class="plan-targets" :open="!preview">
    <summary><slot name="summary">{{ personal ? 'Personal exercises and targets' : 'Session targets' }}</slot></summary>
    <ol v-if="!planOrder">
      <li v-for="exercise in exercises" :key="exercise.id">
        {{ exercise.name }}
        <small v-for="(target, index) in exercise.targets" :key="index">
          {{ [target.block && blockTitle(target.block), target.text].filter(Boolean).join(' · ') }}
          <a v-if="target.block?.sourceUrl" :href="target.block.sourceUrl" target="_blank" rel="noopener noreferrer">Open guided class</a>
        </small>
      </li>
    </ol>
    <template v-else-if="session">
      <section v-for="(block, index) in session.blocks" :key="index">
        <h3>{{ blockTitle(block) }}</h3>
        <ol>
          <li v-for="(item, position) in block.items" :key="position">
            {{ byId.get(item.exerciseId)?.name }}
            <small>{{ itemTarget(item, byId.get(item.exerciseId)?.override) }}</small>
          </li>
        </ol>
        <a v-if="block.sourceUrl" :href="block.sourceUrl" target="_blank" rel="noopener noreferrer">Open guided class</a>
      </section>
    </template>
    <slot />
  </details>
</template>
