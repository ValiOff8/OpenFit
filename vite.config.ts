import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import exerciseCatalog from './docs/exercise-catalog.json';
import trainingCatalog from './docs/training-plans.de.json';
import type { PlanBlock, PlanCatalog, PlanItem } from './client/src/features/plans/trainingPlans';

// Keep catalog references stable inside encrypted workouts and training days.
// UUIDv5 uses the URL namespace and the permanent catalog key, never the display name or rank.
function catalogUuid(key: string) {
  const namespace = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const bytes = createHash('sha1').update(namespace).update('urn:openfit:exercise:' + key).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const exercises = [...exerciseCatalog.exercises, ...exerciseCatalog.planExercises];
const exerciseIds = new Map(exercises.map(({ key }) => [key, catalogUuid(key)]));
const exerciseChoices = exercises.map(({ key, name, muscleGroup, tracking, equipment }) => ({
  id: exerciseIds.get(key)!, name: name.en, nameDe: name.de, muscleGroup, key, tracking,
  barbell: equipment.includes('barbell') || undefined,
}));

const defaults: Record<string, string> = trainingCatalog.exerciseDefaults;
const sources: Record<string, { url: string }> = trainingCatalog.sources;
function compileBlock(block: { format: string; items: PlanItem[]; sourceId?: string }): PlanBlock {
  const { sourceId, items, ...fields } = block;
  return {
    ...fields, format: block.format as PlanBlock['format'],
    ...(sourceId ? { sourceUrl: sources[sourceId].url } : {}),
    items: items.map(({ restSeconds, ...item }) => {
      const id = exerciseIds.get(defaults[item.exerciseId] ?? item.exerciseId);
      if (!id) throw new Error('Missing catalog exercise for ' + item.exerciseId);
      return { ...item, exerciseId: id };
    }),
  };
}

const levels: Record<string, string> = {
  Einstieg: 'Beginner', 'Mit Grundkondition': 'Basic fitness',
  'Mit Trainingserfahrung': 'Intermediate', Fortgeschritten: 'Advanced',
};
const templates: PlanCatalog = {
  sessions: Object.fromEntries(Object.entries(trainingCatalog.sessions).map(([id, session]) =>
    [id, { name: session.nameEn, blocks: session.blocks.map(compileBlock) }])),
  plans: trainingCatalog.plans.map(({ id, name, nameEn, category, schedule, level }) => ({
    id, name: nameEn, nameDe: name, category, level: levels[level],
    schedule: { kind: schedule.kind as 'calendar' | 'rolling', days: schedule.days },
    sessionIds: [...new Set(schedule.days.filter((day): day is string => day !== null))],
  })),
};
for (const [id, benchmark] of Object.entries(trainingCatalog.benchmarks)) {
  const sessionIds = Object.entries(benchmark.variants).map(([variant, block]) => {
    const key = id + '-' + variant;
    templates.sessions[key] = { name: benchmark.name + (variant === 'rx' ? ' · Rx' : ' · Beginner'), blocks: [compileBlock(block)] };
    return key;
  });
  templates.plans.push({ id, name: benchmark.name, category: 'benchmarks', sessionIds });
}
for (const plan of templates.plans) {
  if (plan.sessionIds.some(id => !templates.sessions[id])) throw new Error('Missing session in ' + plan.id);
}

export default defineConfig({
  root: 'client',
  base: './',
  define: { __OPENFIT_EXERCISES__: exerciseChoices, __OPENFIT_TRAINING_PLANS__: templates },
  build: { outDir: 'offline/dist', modulePreload: false },
  plugins: [vue(), {
    name: 'openfit-android',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: {
          'http-equiv': 'Content-Security-Policy',
          // MAUI sends messages to the native app through the WebView's own origin.
          content: "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'",
        }, injectTo: 'head-prepend' },
        { tag: 'script', attrs: { src: './_framework/hybridwebview.js' }, injectTo: 'head-prepend' },
      ],
    },
  }],
});
