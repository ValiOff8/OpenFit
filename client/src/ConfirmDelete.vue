<script setup lang="ts">
import { nextTick, ref } from 'vue';

defineProps<{ label: string; question: string; disabled: boolean }>();
const emit = defineEmits<{ confirm: [] }>();
const asking = ref(false);
const openButton = ref<HTMLButtonElement>();
const cancelButton = ref<HTMLButtonElement>();

async function ask() {
  asking.value = true;
  await nextTick();
  cancelButton.value?.focus();
}

async function cancel() {
  asking.value = false;
  await nextTick();
  openButton.value?.focus();
}

function confirm() {
  asking.value = false;
  emit('confirm');
}
</script>

<template>
  <div v-if="asking" class="delete-confirmation" role="group" :aria-label="question"
    @keydown.esc.stop.prevent="cancel">
    <p>{{ question }}</p>
    <div class="row-actions">
      <button ref="cancelButton" type="button" class="quiet" @click="cancel">Abbrechen</button>
      <button type="button" class="quiet danger" :disabled="disabled" @click="confirm">Löschen bestätigen</button>
    </div>
  </div>
  <button v-else ref="openButton" type="button" class="quiet danger" :disabled="disabled" @click="ask">{{ label }}</button>
</template>
