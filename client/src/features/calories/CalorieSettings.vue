<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { calorieSettingsId, clockTime, shortDate, useCalorieDay, wholeCalories, type CalorieSettings } from './calories';
import { displayLocale } from '../../shared/utilities/format';

const props = defineProps<{
  settings: CalorieSettings; stamp: string | null; busy: boolean; focused: boolean;
  save: (id: string, value: CalorieSettings, stamp: string | null) => Promise<boolean>;
}>();
const emit = defineEmits<{ saved: [] }>();
const limit = ref<number | ''>('');
const hour = ref(0);
const minute = ref(0);
const editedStamp = ref<string | null>(null);
const original = ref(props.settings);
const error = ref('');
const status = ref('');
const startMinutes = computed(() => hour.value * 60 + minute.value);
const changed = computed(() => (limit.value || null) !== original.value.dailyLimit ||
  startMinutes.value !== original.value.dayStartMinutes);
const day = useCalorieDay(() => startMinutes.value);
const weekday = new Intl.DateTimeFormat(displayLocale, { weekday: 'long' });

function reset() {
  original.value = props.settings;
  editedStamp.value = props.stamp;
  limit.value = props.settings.dailyLimit ?? '';
  hour.value = Math.floor(props.settings.dayStartMinutes / 60);
  minute.value = props.settings.dayStartMinutes % 60;
  error.value = status.value = '';
}
reset();
watch(() => props.stamp, () => { if (!changed.value) reset(); });

async function submit() {
  if (limit.value !== '' && !wholeCalories(limit.value)) {
    error.value = 'Enter a whole number above zero.';
    return;
  }
  if (changed.value && !await props.save(calorieSettingsId, {
    kind: 'settings', dailyLimit: limit.value || null, dayStartMinutes: startMinutes.value,
  }, editedStamp.value)) return;
  reset();
  status.value = 'Calorie settings saved.';
  emit('saved');
}
</script>

<template>
  <form class="calorie-settings" :class="{ embedded: !focused }" aria-label="Calorie tracking settings" novalidate
    @input="error = status = ''" @submit.prevent="submit">
    <h2 v-if="!focused">Calorie tracking</h2>
    <div class="calorie-field">
      <label for="calorie-limit">Daily calorie limit</label>
      <div class="calorie-quantity">
        <input id="calorie-limit" v-model="limit" type="number" inputmode="numeric" min="1" step="1"
          placeholder="e.g. 2200" :aria-invalid="!!error" :disabled="busy"><span>kcal</span>
      </div>
      <p v-if="error" class="calorie-error" role="alert">{{ error }}</p>
    </div>
    <fieldset class="calorie-options" :disabled="busy" aria-describedby="calorie-default">
      <legend>Start of tracking day</legend>
      <div class="calorie-time">
        <select v-model="hour" aria-label="Start hour"><option v-for="n in 24" :key="n" :value="n - 1">{{ String(n - 1).padStart(2, '0') }}</option></select>
        <span aria-hidden="true">:</span>
        <select v-model="minute" aria-label="Start minute"><option v-for="n in 60" :key="n" :value="n - 1">{{ String(n - 1).padStart(2, '0') }}</option></select>
      </div>
      <small id="calorie-default">Defaults to midnight (00:00).</small>
    </fieldset>
    <div class="calorie-window" aria-live="polite">
      <h3>{{ weekday.format(day.start) }}’s tracking day</h3>
      <dl>
        <div><dt>From</dt><dd>{{ shortDate.format(day.start) }}, {{ clockTime.format(day.start) }}</dd></div>
        <div><dt>Through</dt><dd>{{ shortDate.format(day.through) }}, {{ clockTime.format(day.through) }}</dd></div>
      </dl>
    </div>
    <div v-if="editedStamp !== stamp" role="status">
      Calorie settings have changed.
      <button type="button" class="quiet" @click="reset">Load saved settings</button>
    </div>
    <button type="submit" :disabled="busy || editedStamp !== stamp">Save settings</button>
    <p v-if="status" class="calorie-status" role="status">{{ status }}</p>
  </form>
</template>
