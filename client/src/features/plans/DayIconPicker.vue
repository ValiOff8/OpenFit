<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue';
import DayIcon from './DayIcon.vue';
import { dayIcon, iconLabel, muscleIcons, trainingIcons } from './dayIcons';
import type { TrainingDay } from '../training/training';
const props = defineProps<{ day: Pick<TrainingDay, 'rest' | 'template'>; busy: boolean }>();
const value = defineModel<string>();
const selected = computed(() => dayIcon({ ...props.day, icon: value.value }));
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const id = useId();
function choose(icon?: string) { value.value = icon; dialog.value?.close(); }
</script>
<template>
  <div class="day-icon-field">
    <label :for="id">Day icon</label>
    <button :id="id" class="catalog-trigger" type="button" aria-haspopup="dialog" :aria-describedby="id + '-selected'"
      :disabled="busy" @click="dialog?.showModal()">
      <DayIcon :icon="selected" /><span :id="id + '-selected'">{{ iconLabel(selected) }}</span><span class="catalog-chevron" aria-hidden="true"></span>
    </button>
    <dialog ref="dialog" class="catalog-dialog icon-dialog" :aria-labelledby="id + '-heading'" @click.self="dialog?.close()">
      <div class="catalog-page">
        <header class="catalog-title"><h2 :id="id + '-heading'">Choose day icon</h2>
          <button type="button" class="catalog-close" aria-label="Close icon picker" @click="dialog?.close()">×</button></header>
        <div class="catalog-list">
          <section v-for="group in [{ name: 'Training', icons: trainingIcons }, { name: 'Muscle groups', icons: muscleIcons }]" :key="group.name">
            <h3 class="catalog-overline">{{ group.name }}</h3>
            <div class="icon-options">
              <button v-for="icon in group.icons" :key="icon.key" type="button" :aria-pressed="selected === icon.key" @click="choose(icon.key)">
                <DayIcon :icon="icon.key" />{{ icon.label }}
              </button>
            </div>
          </section>
          <button v-if="value" type="button" class="quiet" @click="choose()">Use default icon</button>
        </div>
      </div>
    </dialog>
  </div>
</template>
