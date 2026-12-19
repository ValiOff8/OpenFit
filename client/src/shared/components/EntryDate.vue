<script setup lang="ts">
import { toDateInput } from '../utilities/format';

const date = defineModel<string | null>({ required: true });
const props = defineProps<{ id: string; label: string; busy: boolean; editing?: boolean; currentTime?: string }>();

function toggleDate() {
  date.value = date.value === null ? toDateInput(props.currentTime ?? new Date().toISOString()) : null;
}
</script>

<template>
  <div class="entry-date">
    <button v-if="!editing" type="button" class="quiet" :disabled="busy" :aria-expanded="date !== null"
      :aria-controls="date === null ? undefined : id" @click="toggleDate">{{ date === null ? 'Log past entry' : 'Use current time' }}</button>
    <template v-if="date !== null">
      <label :for="id">{{ label }}</label>
      <input :id="id" v-model="date" type="datetime-local" :disabled="busy" required>
    </template>
  </div>
</template>
