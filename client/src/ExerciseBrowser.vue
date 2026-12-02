<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from 'vue';
import { catalogById, compareExercises, exerciseOptionLabel, muscleGroups, type ExerciseChoice } from './exerciseCatalog';
import { maxDayExercises } from './training';

const props = defineProps<{
  exercises: ExerciseChoice[];
  selectedIds: string[];
  busy: boolean;
  multiple?: boolean;
}>();
const emit = defineEmits<{ choose: [id: string]; move: [id: string, offset: number] }>();
const id = useId();
const search = useTemplateRef<HTMLInputElement>('search');
const query = ref('');
const groupFilter = ref('');
const selectedOnly = ref(false);
const custom = { key: 'custom', label: 'Unassigned', alias: 'my exercises' };
const groups = [custom, ...muscleGroups];
const groupByKey = new Map(groups.map(group => [group.key, group]));
const selected = computed(() => new Set(props.selectedIds));
const ordered = computed(() => {
  const choices = new Map(props.exercises.map(exercise => [exercise.id, exercise]));
  return props.selectedIds.flatMap(id => choices.get(id) ?? []);
});
const hasPersonal = computed(() => props.exercises.some(exercise => !catalogById.has(exercise.id)));

function fold(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const terms = computed(() => fold(query.value).split(' ').filter(Boolean));
const highlight = computed(() => {
  if (!terms.value.length) return;
  const patterns = [...new Set(terms.value)].sort((a, b) => b.length - a.length)
    .map(term => Array.from(term).join('[\\s-]*'));
  return new RegExp('(' + patterns.join('|') + ')', 'iu');
});
function nameParts(name: string) { return highlight.value ? name.split(highlight.value) : [name]; }
const filtered = computed(() => !!(terms.value.length || groupFilter.value || selectedOnly.value));
const index = computed(() => [...props.exercises].sort(compareExercises).map(exercise => {
  const group = groupByKey.get(exercise.muscleGroup ?? '') ?? custom;
  const name = fold(exercise.name);
  const text = [name, name.replaceAll(' ', ''), fold(group.label + ' ' + group.key + ' ' + (group.alias ?? ''))].join(' ');
  return { exercise, group, text };
}));
const results = computed(() => {
  if (selectedOnly.value) return ordered.value.length ? [{ key: 'selected', label: 'Training order', exercises: ordered.value }] : [];
  const buckets = new Map<string, ExerciseChoice[]>();
  for (const { exercise, group, text } of index.value) {
    if (groupFilter.value === custom.key && catalogById.has(exercise.id)) continue;
    if (groupFilter.value && groupFilter.value !== custom.key && group.key !== groupFilter.value) continue;
    if (!terms.value.every(term => text.includes(term))) continue;
    const bucket = buckets.get(group.key);
    if (bucket) bucket.push(exercise);
    else buckets.set(group.key, [exercise]);
  }
  return groups.flatMap(group => {
    const exercises = buckets.get(group.key);
    return exercises ? [{ ...group, exercises }] : [];
  });
});
const count = computed(() => results.value.reduce((sum, group) => sum + group.exercises.length, 0));

function clearFilters() {
  query.value = '';
  groupFilter.value = '';
  selectedOnly.value = false;
}
function toggleSelected() {
  if (selectedOnly.value) clearFilters();
  else reviewSelection();
}
function reviewSelection() {
  clearFilters();
  selectedOnly.value = true;
}
defineExpose({ focusSearch: () => search.value?.focus(), reviewSelection });
</script>

<template>
  <div class="exercise-browser">
    <div class="browser-filters">
      <div>
        <label :for="id + '-search'">Search exercises</label>
        <input :id="id + '-search'" ref="search" v-model="query" type="search" placeholder="Name or muscle group" maxlength="160" autocomplete="off"
          @input="selectedOnly = false" @keydown.enter.prevent>
      </div>
      <div>
        <label :for="id + '-muscle'">Muscle group</label>
        <select :id="id + '-muscle'" v-model="groupFilter" @change="selectedOnly = false">
          <option value="">All muscle groups</option>
          <option v-if="hasPersonal" :value="custom.key">My exercises</option>
          <option v-for="group in muscleGroups" :key="group.key" :value="group.key">{{ group.label }}</option>
        </select>
      </div>
    </div>
    <div class="browser-summary">
      <span role="status">{{ count }} {{ count === 1 ? 'exercise' : 'exercises' }}</span>
      <div>
        <button v-if="filtered && (count || selectedOnly)" type="button" class="quiet" @click="clearFilters">{{ selectedOnly ? 'Browse all exercises' : 'Clear filters' }}</button>
        <button v-if="multiple" type="button" class="quiet" :aria-pressed="selectedOnly" @click="toggleSelected">Selected ({{ selectedIds.length }})</button>
      </div>
    </div>
    <div v-if="count" class="browser-results" :class="{ 'browser-overview': !filtered }">
      <div v-for="group in results" :key="group.key" class="browser-group" :class="{ 'personal-group': group.key === custom.key }">
        <h3>
          <span v-if="filtered || group.key === custom.key" class="group-title">{{ group.label }} <small>{{ group.exercises.length }}</small></span>
          <button v-else type="button" class="quiet group-title" @click="groupFilter = group.key">
            {{ group.label }} <small>{{ group.exercises.length }}</small>
            <span class="group-caret" aria-hidden="true">›</span>
          </button>
        </h3>
        <ul v-if="filtered || group.key === custom.key">
          <li v-for="(exercise, index) in group.exercises" :key="exercise.id" :class="{ 'ordered-exercise': selectedOnly }">
            <component :is="multiple ? 'label' : 'button'" class="browser-option"
              :type="multiple ? undefined : 'button'" :disabled="multiple ? undefined : busy"
              :aria-label="multiple ? undefined : exerciseOptionLabel(exercise)" :aria-pressed="multiple ? undefined : selected.has(exercise.id)"
              @click="!multiple && emit('choose', exercise.id)">
              <input v-if="multiple" type="checkbox" :aria-label="exerciseOptionLabel(exercise)" :checked="selected.has(exercise.id)"
                :disabled="busy || !selected.has(exercise.id) && selected.size >= maxDayExercises" @change="emit('choose', exercise.id)">
              <span><template v-for="(part, n) in nameParts(exercise.name)" :key="n"><mark v-if="n % 2">{{ part }}</mark><template v-else>{{ part }}</template></template></span>
              <small v-if="!catalogById.has(exercise.id)" class="custom-label">Custom</small>
            </component>
            <template v-if="selectedOnly">
              <button type="button" class="quiet" :disabled="busy || index === 0" :aria-label="'Move ' + exercise.name + ' up'" @click="emit('move', exercise.id, -1)">↑</button>
              <button type="button" class="quiet" :disabled="busy || index === group.exercises.length - 1" :aria-label="'Move ' + exercise.name + ' down'" @click="emit('move', exercise.id, 1)">↓</button>
            </template>
          </li>
        </ul>
      </div>
    </div>
    <div v-else class="browser-empty">
      <p>{{ selectedOnly && !selected.size ? 'No exercises selected.' : 'No matching exercises.' }}</p>
      <button type="button" class="quiet" @click="clearFilters">Clear filters</button>
    </div>
  </div>
</template>
