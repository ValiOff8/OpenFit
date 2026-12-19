<script setup lang="ts">
import { savingTheme, theme, toggleTheme } from './theme';
</script>

<template>
  <button class="quiet theme-toggle" type="button" :aria-pressed="theme === 'dark'" :disabled="savingTheme" @click="toggleTheme">
    <span class="theme-switch" aria-hidden="true"></span>Dark mode
  </button>
</template>
