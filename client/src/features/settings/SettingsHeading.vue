<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { bridgeRequest } from '../../platform/android';

const version = ref('');

onMounted(async () => {
  if (!window.HybridWebView) return;
  try {
    const { status, content } = await bridgeRequest('GET', '/app/version');
    if (status === 200) version.value = content;
  } catch {
    // Keep Settings available if Android cannot report the version.
  }
});
</script>

<template>
  <div class="settings-heading">
    <h1>Settings</h1>
    <small v-if="version">Version {{ version }}</small>
  </div>
</template>
