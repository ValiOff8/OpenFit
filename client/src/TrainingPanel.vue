<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import WeightChart from './WeightChart.vue';
import ConfirmDelete from './ConfirmDelete.vue';
import SetHistory from './SetHistory.vue';
import { dateTime, formatKg, kgNumber, parseGrams, toDateInput } from './format';
import { highestWeight, maxExerciseName, maxSets, type Exercise, type TrainingEntry, type TrainingRecord } from './training';
import type { ViewRow } from './vault';

type TrainingRow = ViewRow<TrainingRecord>;
const props = defineProps<{
  rows: TrainingRow[];
  busy: boolean;
  saveRecord: (id: string, value: TrainingRecord | null, stamp?: string) => Promise<boolean>;
  useServer: (row: TrainingRow) => Promise<boolean>;
}>();
const selected = ref('');
const exerciseForm = ref<'new' | 'rename'>();
const exerciseName = ref('');
const exerciseRevision = ref<{ id: string; stamp: string }>();
const editing = ref<TrainingRow>();
const trainingDate = ref(toDateInput(new Date().toISOString()));
const sets = ref<{ id: number; kg: string; reps: string }[]>([]);
let setId = 0;
const error = ref('');

const source = (row: TrainingRow) => row.local ?? row.remote ?? row.previous;
const getExercise = (value: TrainingRecord | null) => value?.kind === 'exercise' ? value : null;
const getSession = (value: TrainingRecord | null) => value?.kind === 'session' ? value : null;
const exercises = computed(() => props.rows.flatMap(row => {
  const exercise = getExercise(source(row));
  return exercise ? [{ row, exercise }] : [];
}).sort((a, b) => a.exercise.name.localeCompare(b.exercise.name, 'de') || a.row.id.localeCompare(b.row.id)));
const active = computed(() => exercises.value.find(item => item.row.id === selected.value) ?? exercises.value[0]);
const conflictExercises = computed(() => new Set(props.rows
  .filter(row => row.conflict)
  .map(row => getSession(source(row))?.exerciseId ?? row.id)));
const history = computed(() => props.rows.flatMap(row => {
  const session = getSession(source(row));
  return session?.exerciseId === active.value?.row.id && session ? [{ row, session }] : [];
}).sort((a, b) => Number(b.row.conflict) - Number(a.row.conflict) ||
  Date.parse(b.session.measuredAt) - Date.parse(a.session.measuredAt)));
const measurements = computed(() => history.value.flatMap(({ row }) => {
  const session = getSession(row.local);
  return session ? [{ id: row.id, measuredAt: session.measuredAt, grams: highestWeight(session), pending: row.pending || row.conflict }] : [];
}));

function appendSet() {
  if (sets.value.length < maxSets) sets.value.push({ id: ++setId, kg: '', reps: '' });
}
function resetEntry() {
  editing.value = undefined;
  trainingDate.value = toDateInput(new Date().toISOString());
  sets.value = [];
  appendSet();
}
function resetExercise() {
  exerciseForm.value = undefined;
  exerciseName.value = '';
  exerciseRevision.value = undefined;
}
watch(() => active.value?.row.id, () => {
  resetEntry();
  resetExercise();
  error.value = '';
}, { immediate: true });

function openExercise(form: 'new' | 'rename') {
  error.value = '';
  exerciseForm.value = form;
  exerciseName.value = form === 'rename' ? active.value?.exercise.name ?? '' : '';
  exerciseRevision.value = form === 'rename' && active.value ? {
    id: active.value.row.id, stamp: active.value.row.stamp,
  } : undefined;
}

async function saveExercise() {
  error.value = '';
  const name = exerciseName.value.trim();
  if (!name || name.length > maxExerciseName) {
    error.value = 'Gib der Übung einen Namen mit höchstens 64 Zeichen.';
    return;
  }
  const revision = exerciseRevision.value;
  const id = revision?.id ?? crypto.randomUUID();
  const exercise: Exercise = { kind: 'exercise', name };
  if (await props.saveRecord(id, exercise, revision?.stamp)) {
    selected.value = id;
    resetExercise();
  }
}

function editEntry(row: TrainingRow) {
  const session = getSession(source(row));
  if (!session) return;
  error.value = '';
  editing.value = row;
  trainingDate.value = toDateInput(session.measuredAt);
  sets.value = session.sets.map(set => ({ id: ++setId, kg: kgNumber.format(set.grams / 1000), reps: String(set.reps) }));
  document.getElementById('training-date')?.focus();
}

async function saveEntry() {
  error.value = '';
  const exerciseId = active.value?.row.id;
  const measured = new Date(trainingDate.value);
  const items = sets.value.map(set => ({ grams: parseGrams(set.kg), reps: /^\d{1,4}$/.test(set.reps) ? Number(set.reps) : NaN }));
  if (!exerciseId || !Number.isFinite(measured.valueOf()) || !items.length || items.length > maxSets ||
    items.some(set => !Number.isInteger(set.grams) || set.grams < 0 || set.grams > 500_000 ||
      !Number.isInteger(set.reps) || set.reps < 1 || set.reps > 1000)) {
    error.value = 'Gib einen gültigen Zeitpunkt und pro Satz 0 bis 500 kg sowie 1 bis 1.000 Wiederholungen ein.';
    return;
  }
  const session: TrainingEntry = { kind: 'session', exerciseId, measuredAt: measured.toISOString(), sets: items };
  if (await props.saveRecord(editing.value?.id ?? crypto.randomUUID(), session, editing.value?.stamp)) resetEntry();
}

async function remove(row: TrainingRow) {
  if (await props.saveRecord(row.id, null, row.stamp) && editing.value?.id === row.id) resetEntry();
}

async function acceptServer(row: TrainingRow) {
  if (!await props.useServer(row)) return;
  if (editing.value?.id === row.id) resetEntry();
  if (exerciseRevision.value?.id === row.id) resetExercise();
}
</script>

<template>
  <section class="training">
    <p v-if="error" class="notice error training-error" role="alert">{{ error }}</p>

    <section class="card exercise-card" aria-labelledby="exercises-heading">
      <h2 id="exercises-heading">Übungen</h2>
      <div class="exercise-toolbar">
        <div v-if="active" class="exercise-control">
          <label for="active-exercise">Übung auswählen</label>
          <select id="active-exercise" :value="active.row.id" :disabled="busy"
            @change="selected = ($event.target as HTMLSelectElement).value">
            <option v-for="item in exercises" :key="item.row.id" :value="item.row.id">
              {{ item.exercise.name }}{{ conflictExercises.has(item.row.id) ? ' · Konflikt' : '' }}
            </option>
          </select>
        </div>
        <p v-else-if="!exerciseForm" class="muted">Lege deine erste Übung an, um Sätze zu erfassen.</p>
        <div class="exercise-actions">
          <button v-if="active && !active.row.conflict" type="button" class="quiet" :disabled="busy"
            @click="openExercise('rename')">Übung umbenennen</button>
          <button type="button" :disabled="busy" @click="openExercise('new')">Neue Übung</button>
        </div>
      </div>

      <p v-if="active?.row.pending && !active.row.conflict" class="exercise-pending entry-status pending">Übung ausstehend</p>
      <div v-if="active?.row.conflict" class="exercise-conflict">
        <p><strong>Konflikt bei der Übung</strong> · Server: {{ getExercise(active.row.remote)?.name ?? 'gelöscht' }}</p>
        <div class="exercise-actions">
          <button type="button" class="quiet" :disabled="busy" @click="openExercise('rename')">Namen bearbeiten</button>
          <button type="button" class="quiet" :disabled="busy" @click="acceptServer(active.row)">Serverfassung übernehmen</button>
        </div>
      </div>
      <form v-if="exerciseForm" class="exercise-form" @submit.prevent="saveExercise">
        <label for="exercise-name">Übungsname</label>
        <input id="exercise-name" v-model="exerciseName" :maxlength="maxExerciseName" :disabled="busy" required>
        <div class="exercise-actions">
          <button :disabled="busy">{{ exerciseForm === 'new' ? 'Übung speichern' : 'Namen speichern' }}</button>
          <button type="button" class="quiet" :disabled="busy" @click="resetExercise">Abbrechen</button>
        </div>
      </form>
    </section>

    <div v-if="active" class="dashboard training-dashboard">
      <section class="card editor" aria-labelledby="training-editor-heading">
        <h2 id="training-editor-heading">{{ editing?.conflict ? 'Trainingskonflikt bearbeiten' : editing ? 'Training korrigieren' : 'Training erfassen' }}</h2>
        <form @submit.prevent="saveEntry">
          <label for="training-date">Trainingszeitpunkt</label>
          <input id="training-date" v-model="trainingDate" type="datetime-local" :disabled="busy" required>
          <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
            <legend>Satz {{ index + 1 }}</legend>
            <div class="set-fields">
              <div>
                <label :for="'set-kg-' + set.id">Gewicht in kg</label>
                <input :id="'set-kg-' + set.id" v-model="set.kg" inputmode="decimal" maxlength="7" required>
              </div>
              <div>
                <label :for="'set-reps-' + set.id">Wiederholungen</label>
                <input :id="'set-reps-' + set.id" v-model="set.reps" inputmode="numeric" maxlength="4" required>
              </div>
            </div>
            <button v-if="sets.length > 1" type="button" class="quiet danger" @click="sets.splice(index, 1)">Satz entfernen</button>
          </fieldset>
          <button type="button" class="quiet" :disabled="busy || sets.length >= maxSets" @click="appendSet">Satz hinzufügen</button>
          <button :disabled="busy">{{ editing?.conflict ? 'Als neue Trainingsfassung speichern' : 'Training speichern' }}</button>
          <button v-if="editing" type="button" class="quiet" :disabled="busy" @click="resetEntry">Abbrechen</button>
        </form>
      </section>

      <WeightChart :key="active.row.id" :measurements="measurements" title="Höchstes Satzgewicht"
        empty-message="Nach dem ersten Training erscheint hier das höchste Gewicht pro Eintrag."
        singular="Trainingseintrag" plural="Trainingseinträge" />

      <section class="card history training-history" aria-labelledby="training-history-heading">
        <h2 id="training-history-heading">Satzhistorie</h2>
        <p v-if="!history.length" class="muted">Für diese Übung sind noch keine Sätze erfasst.</p>
        <article v-for="{ row, session } in history" :key="row.id" class="training-history-entry"
          :class="{ 'training-conflict': row.conflict }">
          <div class="training-entry-header">
            <div>
              <h3><time :datetime="session.measuredAt">{{ dateTime.format(new Date(session.measuredAt)) }}</time></h3>
              <p v-if="!row.local" class="muted">Gelöscht</p>
              <p v-if="row.conflict" class="entry-status pending">Konflikt</p>
              <p v-else-if="row.pending" class="entry-status pending">Ausstehend</p>
              <p v-else class="entry-status">Abgeglichen</p>
            </div>
            <div class="row-actions">
              <button v-if="row.local || row.conflict" type="button" class="quiet" :disabled="busy"
                @click="editEntry(row)">{{ row.conflict ? 'Trainingsfassung bearbeiten' : 'Training bearbeiten' }}</button>
              <ConfirmDelete v-if="row.local || row.conflict && row.remote" label="Training löschen"
                question="Diesen Trainingseintrag löschen?" :disabled="busy" @confirm="remove(row)" />
            </div>
          </div>
          <SetHistory v-if="getSession(row.local)" :sets="getSession(row.local)!.sets" label="Lokale Sätze" />
          <div v-if="row.conflict" class="server-training">
            <template v-if="getSession(row.remote)">
              <strong>Serverfassung</strong>
              <p>{{ dateTime.format(new Date(getSession(row.remote)!.measuredAt)) }}</p>
              <SetHistory :sets="getSession(row.remote)!.sets" label="Sätze auf dem Server" />
            </template>
            <p v-else>Serverfassung gelöscht</p>
            <button type="button" class="quiet" :disabled="busy" @click="acceptServer(row)">Serverfassung übernehmen</button>
          </div>
        </article>
      </section>
    </div>
  </section>
</template>
