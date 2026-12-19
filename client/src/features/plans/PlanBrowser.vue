<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue';
import CatalogSearch from '../../shared/components/CatalogSearch.vue';
import { catalogById, exerciseOptionLabel, fold } from '../training/exerciseCatalog';
import { displayLocale } from '../../shared/utilities/format';
import type { TrainingDay, TrainingRecord } from '../training/training';
import { planCatalog, planGroups, sessionExercises, type PlanTemplate } from './trainingPlans';
import type { SavedRecord } from '../../shared/records';

const props = defineProps<{
  plan?: PlanTemplate;
  applyTemplate?: boolean;
  days: SavedRecord<TrainingDay>[];
  training: SavedRecord<TrainingRecord>[];
  choose: (id: string) => Promise<boolean>;
}>();
defineEmits<{ close: [] }>();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const sheet = useTemplateRef<HTMLDialogElement>('sheet');
const list = useTemplateRef<HTMLDivElement>('list');
const query = ref('');
const frequency = ref(0);
const preview = ref<PlanTemplate>();
const saving = ref(false);
const saveFailed = ref(false);
const personal: PlanTemplate = { id: '', name: 'My training days', category: 'personal', sessionIds: [] };
const active = computed(() => props.plan ?? personal);
const chooseLabel = computed(() => {
  const item = preview.value;
  if (saving.value || !item) return 'Saving…';
  if (!props.applyTemplate && item.id === active.value.id) return 'Done';
  if (!item.id) return 'Use my training days';
  if (!item.schedule) return 'Choose this workout';
  return props.applyTemplate ? 'Use template' : 'Choose this plan';
});
const categories = [{ key: 'personal', name: 'Personal' }, ...planGroups];
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const catalog = [...planCatalog.plans, personal];
function daysPerWeek({ schedule }: PlanTemplate) {
  if (schedule?.kind === 'calendar') return schedule.days.filter(Boolean).length * 7 / schedule.days.length;
}
const frequencies = [...new Set(catalog.flatMap(p => daysPerWeek(p) ?? []))].sort((a, b) => a - b);

function description(p: PlanTemplate) {
  if (!p.id) return 'Flexible schedule';
  if (!p.schedule) return 'One workout · Rx or Beginner';
  const cadence = p.schedule.kind === 'rolling'
    ? p.schedule.days.filter(Boolean).length + ' workouts / ' + p.schedule.days.length + ' days'
    : daysPerWeek(p) + ' days / week';
  return [cadence, p.level].filter(Boolean).join(' · ');
}
const sections = computed(() => {
  const terms = fold(query.value).split(' ');
  const ordered = [active.value, ...catalog.filter(item => item.id !== active.value.id)];
  const groups = [...categories].sort((a, b) => Number(b.key === active.value.category) - Number(a.key === active.value.category));
  return groups.flatMap(group => {
    const plans = ordered.filter(p => {
      if (p.category !== group.key || frequency.value && daysPerWeek(p) !== frequency.value) return false;
      const text = fold([p.name, p.nameDe, group.name, p.level].join(' '));
      return terms.every(term => text.includes(term));
    });
    return plans.length ? [{ ...group, plans }] : [];
  });
});
watch([query, frequency], () => list.value?.scrollTo(0, 0));
const strip = computed(() => {
  const schedule = active.value.schedule;
  if (!schedule) return [];
  const weekly = schedule.kind === 'calendar';
  return (weekly ? schedule.days.slice(0, 7) : schedule.days).map((session, i) => ({
    label: weekly ? weekdays[i] : String(i + 1), train: !!session,
  }));
});

const personalDays = computed(() => props.days.flatMap(({ data }) => !data.weekly ? [data] : [])
  .sort((a, b) => a.name.localeCompare(b.name, displayLocale)));
const exerciseNames = computed(() => {
  const names = new Map(Array.from(catalogById, ([id, item]) => [id, item.name]));
  for (const { id, data } of props.training) {
    if (data.kind === 'exercise') names.set(id, exerciseOptionLabel({ id, name: data.name }));
  }
  return names;
});
const sessions = computed(() => {
  const plan = preview.value;
  if (!plan) return [];
  if (!plan.id) return personalDays.value.map(day => ({ week: 0, label: '', day }));
  const schedule = plan.schedule;
  return (schedule?.days ?? plan.sessionIds).map((id, index) => {
    const label = !schedule ? '' : schedule.kind === 'rolling' ? 'Day ' + (index + 1) : weekdays[index % 7];
    const week = schedule?.kind === 'calendar' && schedule.days.length > 7 && index % 7 === 0 ? index / 7 + 1 : 0;
    const session = id && planCatalog.sessions[id];
    const day = session ? { name: session.name, exerciseIds: sessionExercises(session) } : null;
    return { week, label, day };
  });
});

onMounted(() => dialog.value?.showModal());
async function inspect(item: PlanTemplate) {
  preview.value = item;
  saveFailed.value = false;
  await nextTick();
  sheet.value?.showModal();
}
async function confirm() {
  if (saving.value || !preview.value) return;
  if (!props.applyTemplate && preview.value.id === active.value.id) { sheet.value?.close(); return; }
  saving.value = true;
  try {
    if (!await props.choose(preview.value.id)) { saveFailed.value = true; return; }
    sheet.value?.close();
    dialog.value?.close();
  } finally { saving.value = false; }
}
</script>

<template>
  <dialog ref="dialog" class="catalog-dialog" aria-labelledby="plans-title" @close="$emit('close')" @click.self="dialog?.close()">
    <div class="catalog-page">
      <header>
        <div class="catalog-title">
          <h2 id="plans-title">Training plans</h2>
          <button type="button" class="catalog-close" aria-label="Close plans" @click="dialog?.close()">×</button>
        </div>
        <CatalogSearch v-model="query" label="Search plans" />
        <div class="catalog-tabs" role="group" aria-label="Training days per week">
          <span>Days/week</span>
          <button v-for="n in [0, ...frequencies]" :key="n" type="button" :aria-pressed="frequency === n"
            :aria-label="n ? n + ' days per week' : 'All plans'" @click="frequency = n">{{ n || 'All' }}</button>
        </div>
      </header>
      <div ref="list" class="catalog-list">
        <span class="visually-hidden" role="status">{{ sections.reduce((n, s) => n + s.plans.length, 0) }} results</span>
        <section v-for="group in sections" :key="group.key">
          <h3 class="catalog-overline">{{ group.name }}</h3>
          <button v-for="item in group.plans" :key="item.id" type="button" class="plan-option" :value="item.id"
            :class="{ current: item.id === active.id }" aria-haspopup="dialog" @click="inspect(item)">
            <span v-if="item.id === active.id" class="plan-caption">
              <span aria-hidden="true">✓</span> {{ !item.id ? 'Current selection' : !item.schedule ? 'Current workout' : applyTemplate ? 'Starting template' : 'Current plan' }}
              <span class="catalog-chevron" aria-hidden="true"></span>
            </span>
            <span><strong>{{ item.name }}</strong><small>{{ description(item) }}</small></span>
            <span v-if="item.id !== active.id" class="catalog-chevron" aria-hidden="true"></span>
            <span v-else-if="strip.length" class="plan-week" role="img"
              :aria-label="'Training days ' + strip.filter(day => day.train).map(day => day.label).join(', ')">
              <span v-for="day in strip" :key="day.label" :class="{ train: day.train }">{{ day.label }}</span>
            </span>
          </button>
        </section>
        <div v-if="!sections.length" class="catalog-empty">
          <p>No matching plans.</p>
          <button class="quiet" type="button" @click="query = ''; frequency = 0">Show all plans</button>
        </div>
      </div>
    </div>
  </dialog>

  <dialog ref="sheet" class="catalog-dialog plan-sheet" aria-labelledby="plan-preview-title"
    @cancel="saving && $event.preventDefault()" @close="!sheet?.open && (preview = undefined)" @click.self="!saving && sheet?.close()">
    <div v-if="preview" :key="preview.id" class="sheet-body">
      <header class="catalog-title">
        <div>
          <p>{{ categories.find(group => group.key === preview?.category)?.name }}</p>
          <h2 id="plan-preview-title">{{ preview.name }}</h2>
          <small>{{ description(preview) }}</small>
        </div>
        <button type="button" class="catalog-close" aria-label="Close preview" :disabled="saving" @click="sheet?.close()">×</button>
      </header>
      <div class="catalog-list">
        <p v-if="!sessions.length" class="muted">Create a reusable workout under Training days.</p>
        <template v-for="({ week, label, day }, i) in sessions" :key="i">
          <h3 v-if="week" class="catalog-overline">Week {{ week }}</h3>
          <details v-if="day" class="plan-session">
            <summary>
              <span v-if="label" class="plan-day">{{ label }}</span>
              {{ day.name }} <span class="catalog-chevron" aria-hidden="true"></span>
            </summary>
            <ol><li v-for="id in day.exerciseIds" :key="id">{{ exerciseNames.get(id) ?? 'Unavailable exercise' }}</li></ol>
          </details>
          <div v-else class="plan-rest"><span class="plan-day">{{ label }}</span> Rest</div>
        </template>
      </div>
      <footer>
        <p v-if="saveFailed" role="alert" class="notice error">Could not apply this template. Close the preview for details.</p>
        <button type="button" :disabled="saving" @click="confirm">{{ chooseLabel }}</button>
      </footer>
    </div>
  </dialog>
</template>
