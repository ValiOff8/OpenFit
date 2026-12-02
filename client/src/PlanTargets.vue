<script setup lang="ts">
import { computed } from 'vue';
import { catalogById } from './exerciseCatalog';
import { blockTitle, itemTarget, sessionExercises, type PlanSession } from './trainingPlans';

const props = defineProps<{ session: PlanSession; exercises: { id: string; name: string }[] }>();
const customized = computed(() => {
  const original = sessionExercises(props.session);
  return original.length !== props.exercises.length || props.exercises.some((exercise, index) => exercise.id !== original[index]);
});
const personalTargets = computed(() => props.exercises.map(exercise => ({
  ...exercise,
  targets: props.session.blocks.flatMap(block => block.items.filter(item => item.exerciseId === exercise.id)
    .map(item => ({ text: [blockTitle(block), itemTarget(item)].filter(Boolean).join(' · '), url: block.sourceUrl }))),
})));
</script>

<template>
  <details class="plan-targets" open>
    <summary>{{ customized ? 'Personal exercises and targets' : 'Session targets' }}</summary>
    <ol v-if="customized">
      <li v-for="exercise in personalTargets" :key="exercise.id">
        {{ exercise.name }}
        <small v-for="(target, index) in exercise.targets" :key="index">
          {{ target.text }} <a v-if="target.url" :href="target.url" target="_blank" rel="noopener noreferrer">Open guided class</a>
        </small>
      </li>
    </ol>
    <template v-else>
      <section v-for="(block, index) in session.blocks" :key="index">
        <h3>{{ blockTitle(block) }}</h3>
        <ol>
          <li v-for="(item, position) in block.items" :key="position">
            {{ catalogById.get(item.exerciseId)?.name }}
            <small>{{ itemTarget(item) }}</small>
          </li>
        </ol>
        <a v-if="block.sourceUrl" :href="block.sourceUrl" target="_blank" rel="noopener noreferrer">Open guided class</a>
      </section>
    </template>
  </details>
</template>
