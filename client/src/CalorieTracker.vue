<script setup lang="ts">
import FeatureTip from './FeatureTip.vue';
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import { clockTime, commentLength, groupNameLength, mealGroups, shortDate, trackingDate, useCalorieDay,
  wholeCalories, type CalorieRecord, type CalorieSettings } from './calories';
import { dateTime, decimalNumber } from './format';
import type { ViewRow } from './vault';

const props = defineProps<{
  rows: ViewRow<CalorieRecord>[]; settings: CalorieSettings; busy: boolean;
  save: (id: string, record: CalorieRecord | null, stamp: string | null) => Promise<boolean>;
  useServer: (row: ViewRow<CalorieRecord>) => Promise<boolean>;
}>();
defineEmits<{ settings: [] }>();
const day = useCalorieDay(() => props.settings.dayStartMinutes);
const entries = computed(() => props.rows.flatMap(row => {
  if (row.local?.kind !== 'entry') return [];
  const at = new Date(row.local.measuredAt);
  return at >= day.value.start && at < day.value.end ? [{ id: row.id, entry: row.local, at }] : [];
}).sort((a, b) => b.at.getTime() - a.at.getTime()));
const used = computed(() => entries.value.reduce((sum, { entry }) => sum + entry.kcal, 0));
const groups = computed(() => {
  const names = new Map(mealGroups.map(name => [name.toLowerCase(), name]));
  for (const { local } of props.rows) {
    const name = local?.kind === 'group' ? local.name : local?.kind === 'entry' ? local.group : undefined;
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
});
const conflicts = computed(() => props.rows.filter(row => row.conflict));
const amount = ref<number | ''>('');
const comment = ref('');
const group = ref('');
const creating = ref(false);
const name = ref('');
const error = ref('');
const groupError = ref('');
const status = ref('');
const nameInput = useTemplateRef<HTMLInputElement>('nameInput');
const newGroupButton = useTemplateRef<HTMLButtonElement>('newGroupButton');

async function toggleGroup(open: boolean) {
  creating.value = open;
  groupError.value = name.value = '';
  await nextTick();
  (open ? nameInput.value : newGroupButton.value)?.focus();
}
defineExpose({ backAction: computed(() => creating.value ? () => toggleGroup(false) : undefined) });

async function createGroup() {
  const label = name.value.trim();
  if (!label) { groupError.value = 'Enter a group name.'; return; }
  const existing = groups.value.find(item => item.toLowerCase() === label.toLowerCase());
  if (!existing && !await props.save(crypto.randomUUID(), { kind: 'group', name: label }, null)) return;
  group.value = existing ?? label;
  error.value = '';
  status.value = existing ? existing + ' selected.' : label + ' created and selected.';
  await toggleGroup(false);
}

async function logEntry() {
  error.value = status.value = '';
  if (!wholeCalories(amount.value)) { error.value = 'Enter a whole number of calories above zero.'; return; }
  if (!groups.value.includes(group.value)) { error.value = 'Choose a group.'; return; }
  const kcal = amount.value;
  if (!await props.save(crypto.randomUUID(), { kind: 'entry', kcal, measuredAt: new Date().toISOString(),
    group: group.value, comment: comment.value.trim() }, null)) return;
  amount.value = '';
  comment.value = '';
  creating.value = false;
  status.value = decimalNumber.format(kcal) + ' kcal logged in ' + group.value + '.';
}

function describe(record: CalorieRecord | null) {
  if (!record) return 'Deleted';
  if (record.kind === 'group') return 'Group · ' + record.name;
  if (record.kind === 'settings') {
    const limit = record.dailyLimit === null ? 'No daily limit' : decimalNumber.format(record.dailyLimit) + ' kcal daily limit';
    const hour = String(Math.floor(record.dayStartMinutes / 60)).padStart(2, '0');
    return limit + ' · Day starts at ' + hour + ':' + String(record.dayStartMinutes % 60).padStart(2, '0');
  }
  return [dateTime.format(new Date(record.measuredAt)), record.group, decimalNumber.format(record.kcal) + ' kcal', record.comment].filter(Boolean).join(' · ');
}
</script>

<template>
  <section class="calorie-tracker" aria-labelledby="calories-title">
    <div class="calorie-heading"><h2 id="calories-title">Calories</h2><span>{{ trackingDate.format(day.start) }}</span></div>
    <section class="card calorie-summary" aria-label="Daily calorie balance">
      <dl class="calorie-metrics" aria-live="polite">
        <div><dt>Daily limit</dt><dd v-if="settings.dailyLimit !== null"><strong>{{ decimalNumber.format(settings.dailyLimit) }}</strong> kcal</dd>
          <dd v-else><button type="button" class="quiet" @click="$emit('settings')">Set limit</button></dd></div>
        <div><dt>Remaining</dt><dd v-if="settings.dailyLimit !== null"><strong>{{ decimalNumber.format(Math.max(0, settings.dailyLimit - used)) }}</strong> kcal</dd>
          <dd v-else aria-label="Set a daily limit to see remaining calories">—</dd></div>
      </dl>
      <progress v-if="settings.dailyLimit !== null" aria-label="Calories logged towards the daily limit"
        :value="Math.min(used, settings.dailyLimit)" :max="settings.dailyLimit"></progress>
      <div class="calorie-caption"><span><strong>{{ decimalNumber.format(used) }}</strong> kcal logged<template
        v-if="settings.dailyLimit !== null && used > settings.dailyLimit"> · {{ decimalNumber.format(used - settings.dailyLimit) }} kcal over limit</template></span>
        <span>{{ clockTime.format(day.start) }}–{{ clockTime.format(day.through) }}</span></div>
    </section>
    <FeatureTip v-if="settings.dailyLimit === null" feature="calories">Tap Set limit to see how many calories you have left today.</FeatureTip>
    <form class="card calorie-log" aria-labelledby="calorie-log-title" novalidate @submit.prevent="logEntry" @input="error = status = ''">
      <h2 id="calorie-log-title">Log calories</h2>
      <div class="calorie-field">
        <label for="calorie-amount">Calories eaten</label>
        <div class="calorie-quantity"><input id="calorie-amount" v-model="amount" type="number" inputmode="numeric" min="1" step="1"
          placeholder="e.g. 350" :disabled="busy" required><span>kcal</span></div>
      </div>
      <div class="calorie-field">
        <label for="calorie-comment">Comment <small>(optional)</small></label>
        <input id="calorie-comment" v-model="comment" type="text" :maxlength="commentLength" placeholder="e.g. Yoghurt with berries" :disabled="busy">
      </div>
      <fieldset class="calorie-options" :disabled="busy">
        <legend>Group</legend>
        <div class="calorie-groups">
          <label v-for="choice in groups" :key="choice"><input v-model="group" type="radio" name="calorie-group" :value="choice" required><span>{{ choice }}</span></label>
          <button ref="newGroupButton" type="button" class="quiet new-calorie-group" :aria-expanded="creating" :aria-controls="creating ? 'new-calorie-group' : undefined"
            @click="toggleGroup(!creating)"><span aria-hidden="true">+</span> New group</button>
        </div>
        <div v-if="creating" id="new-calorie-group" class="calorie-field calorie-create">
          <label for="calorie-group-name">Group name</label>
          <div><input id="calorie-group-name" ref="nameInput" v-model="name" :maxlength="groupNameLength" placeholder="e.g. Post-workout"
            @input="groupError = ''" @keydown.enter.prevent="createGroup" @keydown.esc.prevent="toggleGroup(false)">
            <button type="button" @click="createGroup">Create</button>
            <button type="button" class="quiet" @click="toggleGroup(false)">Cancel</button></div>
          <p v-if="groupError" class="calorie-error" role="alert">{{ groupError }}</p>
        </div>
      </fieldset>
      <button type="submit" :disabled="busy">Log entry</button>
      <p v-if="error" class="calorie-error" role="alert">{{ error }}</p>
      <p v-if="status" class="calorie-status" role="status">{{ status }}</p>
    </form>
    <details class="card calorie-history">
      <summary>Logged entries ({{ decimalNumber.format(entries.length) }})</summary>
      <ul v-if="entries.length" class="entries">
        <li v-for="{ id, entry, at } in entries" :key="id"><div><strong>{{ entry.group }}</strong>
          <small><time :datetime="entry.measuredAt"><template v-if="at.toDateString() !== day.start.toDateString()">{{ shortDate.format(at) }}, </template>{{ clockTime.format(at) }}</time><template v-if="entry.comment"> · {{ entry.comment }}</template></small></div>
          <b>{{ decimalNumber.format(entry.kcal) }} kcal</b></li>
      </ul>
      <p v-else class="muted">No entries for this tracking day.</p>
    </details>
    <section v-if="conflicts.length" class="card calorie-conflicts" aria-labelledby="calorie-conflicts-title">
      <h2 id="calorie-conflicts-title">Calorie changes to review</h2>
      <div v-for="row in conflicts" :key="row.id">
        <dl><dt>Your version</dt><dd>{{ describe(row.local) }}</dd><dt>Server version</dt><dd>{{ describe(row.remote) }}</dd></dl>
        <button type="button" class="quiet" :disabled="busy" @click="save(row.id, row.local, row.stamp)">Keep my version</button>
        <button type="button" class="quiet" :disabled="busy" @click="useServer(row)">Use server version</button>
      </div>
    </section>
  </section>
</template>
