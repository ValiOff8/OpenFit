<script setup lang="ts">
import { computed, ref } from 'vue';
import WeightDetails from './WeightDetails.vue';
import { catalogById } from './exerciseCatalog';
import { describeSets, type countSets, type TrainingRecord } from './training';
import type { DayExercise } from './trainingPlans';
import { formatWeight } from './units';
import type { ViewRow } from './vault';
import { startingWeights, type SaveWeightProfile, type WeightProfile } from './weightSuggestion';

const props = defineProps<{
  exercises: DayExercise[];
  time: Date;
  history: ViewRow<TrainingRecord>[];
  profiles?: Record<string, WeightProfile>;
  saveProfile: SaveWeightProfile;
  busy: boolean;
  counts?: ReturnType<typeof countSets>[];
}>();
const emit = defineEmits<{ select: [id: string] }>();
const rows = computed(() => props.exercises.map(exercise => ({
  exercise, weights: startingWeights(exercise, catalogById.get(exercise.id), props.history, props.profiles?.[exercise.id], props.time),
})));
const selected = ref('');
const detail = computed(() => rows.value.find(row => row.exercise.id === selected.value)?.weights);
</script>

<template>
  <div class="workout-list">
    <div v-if="rows.some(row => row.weights)" class="list-labels"><span>Exercise</span><span>Starting weight</span></div>
    <ul>
      <li v-for="({ exercise, weights }, i) in rows" :key="exercise.id">
        <button type="button" class="quiet" :disabled="busy"
          @click="!counts && weights ? selected = exercise.id : emit('select', exercise.id)">
          <span>{{ exercise.name }}
            <small v-if="exercise.targets.length">{{ exercise.targets[0].text }}</small>
            <small v-if="counts && (counts[i].working || counts[i].warmups)" :class="{ recorded: counts[i].working }">
              {{ counts[i].working ? '✓ ' : '' }}{{ describeSets(counts[i]) }}
            </small>
          </span>
          <span>
            <template v-if="weights?.match">{{ formatWeight(weights.match.set.grams) }}<small>Last match</small></template>
            <template v-else-if="weights?.estimate">{{ formatWeight(weights.estimate.rounded) }}<small>Estimate</small></template>
            <small v-else-if="weights">Manual</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>
      </li>
    </ul>
    <WeightDetails v-if="detail" :weights="detail" :save-profile="saveProfile" @close="selected = ''" v-slot="{ close }">
      <button type="button" :disabled="busy" @click="close(); emit('select', selected)">Start with this exercise</button>
    </WeightDetails>
  </div>
</template>

<style scoped>
.workout-list { min-width: 0; }
.list-labels { display: flex; justify-content: space-between; padding-right: 21px; font-size: 13px; color: var(--muted); }
ul { list-style: none; margin: 0; padding: 0; }
li + li { border-top: 1px solid var(--border); }
li button.quiet { display: grid; grid-template-columns: minmax(0, 1fr) auto 13px; align-items: center; gap: 8px; width: 100%;
  min-height: 62px; text-align: right; padding: 9px 0; font-variant-numeric: tabular-nums; }
li button > span:first-child { text-align: left; color: var(--text); font-size: 15px; overflow-wrap: anywhere; }
li small { display: block; margin-top: 3px; color: var(--muted); font-size: 13px; font-weight: 500; }
li small.recorded { color: var(--recorded); }
</style>
