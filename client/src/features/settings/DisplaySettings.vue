<script setup lang="ts">
import ThemeToggle from './ThemeToggle.vue';
import { savingUnits, setUnitSystem, unitSystem } from './units';

const unitOptions = [
  { value: 'metric', label: 'Metric', unit: 'kg' },
  { value: 'imperial', label: 'Imperial', unit: 'lb' },
] as const;
</script>

<template>
  <ThemeToggle />
  <fieldset class="unit-options" :disabled="savingUnits">
    <legend>Units</legend>
    <label v-for="option in unitOptions" :key="option.value">
      <input type="radio" name="units" :value="option.value" :checked="unitSystem === option.value"
        :aria-labelledby="'unit-' + option.value" :aria-describedby="'unit-symbol-' + option.value"
        @change="setUnitSystem(option.value)">
      <span :id="'unit-' + option.value">{{ option.label }}</span>
      <small :id="'unit-symbol-' + option.value">{{ option.unit }}</small>
    </label>
  </fieldset>
</template>
