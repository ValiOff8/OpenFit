<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import CatalogSearch from '../../shared/components/CatalogSearch.vue';
import MuscleMap from './MuscleMap.vue';
import MuscleTiles from './MuscleTiles.vue';
import { catalogById, compareExercises, exerciseOptionLabel, fold, muscleGroups, regions, type ExerciseChoice } from './exerciseCatalog';
import { maxDayExercises } from './training';

const props = defineProps<{
  exercises: ExerciseChoice[];
  selectedIds: string[];
  busy: boolean;
  multiple?: boolean;
  adding?: boolean;
}>();
const emit = defineEmits<{ choose: [id: string]; move: [id: string, offset: number] }>();
const list = useTemplateRef<HTMLDivElement>('list');
const all = useTemplateRef<HTMLButtonElement>('all');
const back = useTemplateRef<HTMLButtonElement>('back');
const query = ref('');
const region = ref('');
const groupFilter = ref('');
const selectedOnly = ref(false);
const custom = { key: 'custom', label: 'Unassigned', alias: 'my exercises', region: '' };
const groups = [custom, ...muscleGroups];
const groupByKey = new Map(groups.map(group => [group.key, group]));
const selected = computed(() => new Set(props.selectedIds));
const ordered = computed(() => {
  const choices = new Map(props.exercises.map(exercise => [exercise.id, exercise]));
  return props.selectedIds.flatMap(id => choices.get(id) ?? []);
});
const hasPersonal = computed(() => props.exercises.some(exercise => !catalogById.has(exercise.id)));

const terms = computed(() => fold(query.value).split(' ').filter(Boolean));
const highlight = computed(() => {
  if (!terms.value.length) return;
  const patterns = [...new Set(terms.value)].sort((a, b) => b.length - a.length)
    .map(term => Array.from(term).join('[\\s-]*'));
  return new RegExp('(' + patterns.join('|') + ')', 'iu');
});
function nameParts(name: string) { return highlight.value ? name.split(highlight.value) : [name]; }
const overview = computed(() => !terms.value.length && !groupFilter.value && !selectedOnly.value);
const index = computed(() => [...props.exercises].sort(compareExercises).map(exercise => {
  const group = groupByKey.get(exercise.muscleGroup ?? '') ?? custom;
  const name = fold(exercise.name);
  const text = [name, name.replaceAll(' ', ''), fold([exercise.nameDe, group.label, group.key, group.alias].join(' '))].join(' ');
  return { exercise, group, text };
}));
const results = computed(() => {
  if (selectedOnly.value) return ordered.value.length ? [{ key: 'selected', label: 'Training order', exercises: ordered.value }] : [];
  const buckets = new Map<string, ExerciseChoice[]>();
  for (const { exercise, group, text } of index.value) {
    if (region.value && group.region !== region.value) continue;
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
const counts = computed(() => new Map(results.value.map(group => [group.key, group.exercises.length])));
const rows = computed(() => overview.value ? results.value.filter(group => group.key === custom.key) : results.value);
const detail = computed(() => groupFilter.value === custom.key ? 'My exercises' : groupByKey.get(groupFilter.value)?.label);
const countText = computed(() => count.value + (count.value === 1 ? ' exercise' : ' exercises'));
watch([query, groupFilter, region, selectedOnly], () => list.value?.scrollTo(0, 0));
let overviewTop = 0;
async function showGroup(key: string) {
  overviewTop = region.value ? 0 : list.value?.scrollTop ?? 0;
  region.value = '';
  groupFilter.value = key;
  await nextTick();
  back.value?.focus({ preventScroll: true });
  back.value?.scrollIntoView({ block: 'nearest' });
}

function clearFilters() {
  query.value = '';
  region.value = '';
  groupFilter.value = '';
  selectedOnly.value = false;
}
async function allGroups() {
  const previous = groupFilter.value;
  clearFilters();
  await nextTick();
  const tile = previous && list.value?.querySelector<HTMLButtonElement>('.muscle-tile[value="' + previous + '"]');
  if (tile) {
    list.value?.scrollTo(0, overviewTop);
    tile.focus({ preventScroll: true });
    tile.scrollIntoView({ block: 'nearest' });
  } else all.value?.focus({ preventScroll: true });
}
function toggleSelected() {
  if (selectedOnly.value) clearFilters();
  else reviewSelection();
}
function reviewSelection() {
  clearFilters();
  selectedOnly.value = true;
}
const backAction = computed(() => !overview.value || region.value ? allGroups : undefined);
function searchView() {
  return { query: query.value, group: groupFilter.value, region: region.value, top: list.value?.scrollTop ?? 0, overviewTop };
}
function restoreSearch(view: ReturnType<typeof searchView>) {
  query.value = view.query;
  groupFilter.value = view.group;
  region.value = view.region;
  overviewTop = view.overviewTop;
  void nextTick(() => list.value?.scrollTo(0, view.top));
}
defineExpose({ focusOverview: () => all.value?.focus({ preventScroll: true }), reviewSelection, backAction, searchView, restoreSearch });
</script>

<template>
  <div class="exercise-browser" @keydown.esc="!query && (detail || selectedOnly) && allGroups()">
    <CatalogSearch v-model="query" label="Search exercises" :placeholder="detail ? 'Search these exercises' : 'Search exercises or muscles'"
      @update:model-value="selectedOnly = false" />
    <div v-if="!detail && !selectedOnly" class="catalog-tabs" role="group" aria-label="Body region">
      <button ref="all" type="button" :aria-pressed="!region" @click="region = ''">All</button>
      <button v-for="area in regions" :key="area.key" type="button" :aria-pressed="area.key === region"
        @click="region = area.key">{{ area.key }}</button>
    </div>
    <span class="visually-hidden" role="status">{{ detail }} {{ countText }}</span>
    <div v-if="detail || selectedOnly || hasPersonal || multiple || $slots.default" class="browser-actions">
      <button v-if="detail || selectedOnly" ref="back" type="button" class="quiet" @click="allGroups"><span aria-hidden="true">←</span> All groups</button>
      <button v-else-if="hasPersonal" type="button" class="quiet" @click="showGroup(custom.key)">My exercises</button>
      <button v-if="multiple" type="button" class="quiet review-selection" :aria-pressed="selectedOnly" @click="toggleSelected">Selected ({{ selectedIds.length }})</button>
      <slot />
    </div>
    <div ref="list" class="browser-results">
      <h3 v-if="detail" class="muscle-detail">
        <strong>{{ detail }}</strong><small>{{ countText }}</small>
        <MuscleMap v-if="groupFilter !== custom.key" :group="groupFilter" />
      </h3>
      <div v-for="group in rows" :key="group.key" class="browser-group">
        <h3 v-if="!detail || groupFilter === custom.key" class="catalog-overline">{{ group.label }} · {{ group.exercises.length }}</h3>
        <ul>
          <li v-for="(exercise, index) in group.exercises" :key="exercise.id" :class="{ 'ordered-exercise': selectedOnly }">
            <component :is="multiple ? 'label' : 'button'" class="browser-option"
              :type="multiple ? undefined : 'button'" :disabled="multiple ? undefined : busy || adding && selected.has(exercise.id)"
              :aria-label="multiple ? undefined : exerciseOptionLabel(exercise)" :aria-pressed="multiple ? undefined : selected.has(exercise.id)"
              @click="!multiple && emit('choose', exercise.id)">
              <span>
                <template v-for="(part, n) in nameParts(exercise.name)" :key="n"><mark v-if="n % 2">{{ part }}</mark><template v-else>{{ part }}</template></template>
                <small v-if="!catalogById.has(exercise.id)">Custom</small>
                <small v-if="adding && selected.has(exercise.id)">In workout</small>
              </span>
              <span class="exercise-mark" :class="{ checked: selected.has(exercise.id) }">
                <input v-if="multiple" type="checkbox" :aria-label="exerciseOptionLabel(exercise)" :checked="selected.has(exercise.id)"
                  :disabled="busy || !selected.has(exercise.id) && selected.size >= maxDayExercises" @change="emit('choose', exercise.id)">
                <span aria-hidden="true">{{ selected.has(exercise.id) ? '✓' : multiple || adding ? '+' : '›' }}</span>
              </span>
            </component>
            <template v-if="selectedOnly">
              <button type="button" class="quiet" :disabled="busy || index === 0" :aria-label="'Move ' + exercise.name + ' up'" @click="emit('move', exercise.id, -1)">↑</button>
              <button type="button" class="quiet" :disabled="busy || index === group.exercises.length - 1" :aria-label="'Move ' + exercise.name + ' down'" @click="emit('move', exercise.id, 1)">↓</button>
            </template>
          </li>
        </ul>
      </div>
      <MuscleTiles v-if="overview" :region="region" :counts="counts" @choose="showGroup" />
      <div v-if="!count" class="catalog-empty">
        <p>{{ selectedOnly ? 'No exercises selected.' : 'No matching exercises.' }}</p>
        <button v-if="query" type="button" class="quiet" @click="query = ''">Clear search</button>
        <button v-else type="button" class="quiet" @click="allGroups">Browse all exercises</button>
      </div>
    </div>
  </div>
</template>
