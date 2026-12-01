<script setup lang="ts">
import { blankSet, maxSets, type SetDraft } from './training';

const sets = defineModel<SetDraft[]>({ required: true });
defineProps<{ busy: boolean; required?: boolean }>();
</script>

<template>
  <fieldset v-for="(set, index) in sets" :key="set.id" class="training-set" :disabled="busy">
    <legend>Set {{ index + 1 }}</legend>
    <div class="set-fields">
      <div>
        <label :for="'set-kg-' + set.id">Weight in kg</label>
        <input :id="'set-kg-' + set.id" v-model="set.kg" inputmode="decimal" maxlength="7" :required="required">
      </div>
      <div>
        <label :for="'set-reps-' + set.id">Reps</label>
        <input :id="'set-reps-' + set.id" v-model="set.reps" inputmode="numeric" maxlength="4" :required="required">
      </div>
    </div>
    <button v-if="sets.length > 1" type="button" class="quiet danger" @click="sets.splice(index, 1)">Remove set</button>
  </fieldset>
  <button type="button" class="quiet" :disabled="busy || sets.length >= maxSets" @click="sets.push(blankSet())">Add set</button>
</template>
