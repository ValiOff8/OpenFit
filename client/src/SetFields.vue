<script setup lang="ts">
import { nextTick } from 'vue';
import { blankSet, maxSets, type SetDraft } from './training';

const sets = defineModel<SetDraft[]>({ required: true });
const props = defineProps<{ busy: boolean; required?: boolean; compact?: boolean }>();

async function addSet() {
  const set = blankSet();
  sets.value.push(set);
  if (props.compact) {
    await nextTick();
    document.getElementById('set-kg-' + set.id)?.focus();
  }
}
</script>

<template>
  <div class="set-list" :class="{ 'compact-set-list': compact }">
    <div v-if="compact" class="compact-set-heading" aria-hidden="true">
      <span>Set</span>
      <span>Weight (kg)</span>
      <span>Reps</span>
    </div>
    <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
      <legend :class="{ 'visually-hidden': compact }">Set {{ index + 1 }}</legend>
      <div class="set-fields">
        <span v-if="compact" class="set-number" aria-hidden="true">{{ index + 1 }}</span>
        <div>
          <label :class="{ 'visually-hidden': compact }" :for="'set-kg-' + set.id">Weight in kg</label>
          <input :id="'set-kg-' + set.id" v-model="set.kg" inputmode="decimal" maxlength="7" :required="required">
        </div>
        <div>
          <label :class="{ 'visually-hidden': compact }" :for="'set-reps-' + set.id">Reps</label>
          <input :id="'set-reps-' + set.id" v-model="set.reps" inputmode="numeric" maxlength="4" :required="required">
        </div>
        <button v-if="sets.length > 1" type="button" class="quiet danger"
          :aria-label="compact ? 'Remove set ' + (index + 1) : undefined"
          @click="sets.splice(index, 1)">{{ compact ? '×' : 'Remove set' }}</button>
      </div>
    </fieldset>
  </div>
  <button type="button" class="quiet" :disabled="busy || sets.length >= maxSets" @click="addSet">Add set</button>
</template>
