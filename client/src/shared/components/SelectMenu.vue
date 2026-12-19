<script setup lang="ts" generic="T extends string | number">
import { computed, nextTick, onDeactivated, ref, useId, useTemplateRef } from 'vue';
import CatalogSearch from './CatalogSearch.vue';
import { fold } from '../../features/training/exerciseCatalog';

const props = defineProps<{
  id?: string;
  label: string;
  options: { value: T; label: string; detail?: string }[];
  disabled?: boolean;
  caption?: string;
  numbered?: boolean;
}>();
const value = defineModel<T>({ required: true });
const emit = defineEmits<{ reselect: [] }>();
const trigger = useTemplateRef<HTMLSelectElement>('trigger');
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const titleId = useId();
const open = ref(false);
const query = ref('');
const current = computed(() => props.options.find(item => item.value === value.value));
const searchable = computed(() => props.options.length > 8);
const choices = computed(() => {
  const words = searchable.value && fold(query.value);
  const items = props.options.map((item, index) => ({ ...item, number: index + 1 }));
  if (!words) return items;
  const terms = words.split(' ');
  return items.filter(item => {
    const name = fold(item.label);
    return terms.every(term => name.includes(term));
  });
});
const tabStop = computed(() => choices.value.find(item => item.value === value.value) ?? choices.value[0]);

function focus() { trigger.value?.focus(); }
defineExpose({ focus });

async function show() {
  if (open.value || trigger.value?.matches(':disabled')) return;
  trigger.value?.focus({ preventScroll: true });
  query.value = '';
  open.value = true;
  await nextTick();
  dialog.value?.showModal();
  dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' });
}

function activate(event: KeyboardEvent) {
  if (!['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  void show();
}

function close() { dialog.value?.close(); }
onDeactivated(close);

function choose(next: T) {
  close();
  if (trigger.value?.matches(':disabled')) return;
  if (value.value === next) emit('reselect');
  else value.value = next;
}

function move(event: KeyboardEvent) {
  const list = event.currentTarget as HTMLElement;
  const item = event.target as HTMLElement;
  let next;
  switch (event.key) {
    case 'ArrowDown': next = item.nextElementSibling; break;
    case 'ArrowUp': next = item.previousElementSibling; break;
    case 'Home': next = list.firstElementChild; break;
    case 'End': next = list.lastElementChild; break;
    default: return;
  }
  event.preventDefault();
  if (next instanceof HTMLElement) next.focus();
}
</script>

<template>
  <span class="select-field" :class="{ compact: caption }">
    <span class="select-caption" aria-hidden="true">
      <span>{{ caption ?? current?.label }}</span>
      <svg width="16" height="16" viewBox="0 0 16 16"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>
    </span>
    <!-- Keep the native value, label and type-ahead. Open the sheet on click, after a touch scroll can cancel the tap. -->
    <select :id="id" ref="trigger" v-model="value" :disabled="disabled" :aria-label="label"
      aria-haspopup="dialog" :aria-expanded="open"
      @pointerdown.prevent @mousedown.prevent @click.prevent="show" @keydown="activate">
      <option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option>
    </select>
    <Teleport v-if="open" to="body">
      <dialog ref="dialog" class="catalog-dialog plan-sheet select-menu" :aria-labelledby="titleId"
        @click.self="close" @close="open = false">
        <div class="select-body" :class="{ searchable }">
          <header class="catalog-title">
            <h2 :id="titleId">{{ label }}</h2>
            <button type="button" class="catalog-close" aria-label="Close" @click="close">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>
            </button>
          </header>
          <CatalogSearch v-if="searchable" v-model="query" label="Search"
            @keydown.down.prevent="dialog?.querySelector<HTMLElement>('[role=option]')?.focus()" />
          <div v-if="choices.length" class="select-list" role="listbox" :aria-labelledby="titleId" @keydown="move">
            <button v-for="item in choices" :key="item.value" type="button" role="option"
              :aria-selected="item.value === value" :aria-label="item.label" :aria-description="item.detail"
              :autofocus="item === tabStop" :tabindex="item === tabStop ? 0 : -1" @click="choose(item.value)">
              <span v-if="numbered" class="select-number" aria-hidden="true">{{ item.number }}</span>
              <span class="select-text">{{ item.label }}<small v-if="item.detail">{{ item.detail }}</small></span>
              <svg v-if="item.value === value" width="21" height="21" viewBox="0 0 20 20" aria-hidden="true">
                <path d="m3.5 10 4.2 4.2 8.8-9"/>
              </svg>
            </button>
          </div>
          <p v-else class="catalog-empty" role="status">No matches</p>
          <footer v-if="$slots.footer"><slot name="footer" :close="close" /></footer>
        </div>
      </dialog>
    </Teleport>
  </span>
</template>

<style scoped>
.select-field { position: relative; min-width: 0; }
.select-field select {
  position: absolute; inset: 0; height: 100%; min-height: 0; opacity: 0; cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.select-caption {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 46px;
  padding: 10px 12px; border: 1px solid var(--field-border); border-radius: 12px;
  font-weight: 550; line-height: 1.3; background: var(--field-bg); color: var(--text); overflow-wrap: anywhere;
}
.select-field.compact .select-caption {
  gap: 6px; min-height: 44px; padding-inline: 12px; color: var(--accent); border-color: transparent;
  background: var(--notice-bg); font-size: 14px; font-weight: 650;
}
.select-field:has(:disabled) { opacity: .6; }
.select-field:has(:focus-visible) .select-caption { outline: 2px solid var(--focus); outline-offset: 2px; }
svg { flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.select-caption svg, .select-list svg { color: var(--accent); }
.select-menu { box-shadow: 0 12px 52px #03061240; }
.select-menu::backdrop { backdrop-filter: blur(2px); }
.select-body {
  display: flex; flex-direction: column; max-height: min(82dvh, 600px);
  padding: 18px 12px; font-size: 16px;
}
.select-body.searchable { height: min(82dvh, 600px); }
.select-body header { margin-inline: 8px 4px; }
.select-body footer { margin-top: auto; padding: 12px 4px 0; }
.select-body h2 { font-size: 22px; }
.select-body .catalog-close { display: grid; place-items: center; background: var(--hover); }
.select-body .catalog-search { margin: 0 4px 12px; }
.select-list { overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.select-list button {
  display: flex; align-items: center; gap: 12px; width: 100%; min-height: 54px;
  padding: 14px 13px; border-radius: 15px; text-align: start; font-weight: 550;
  line-height: 1.32; color: var(--text); background: transparent;
}
.select-list button + button { margin-top: 3px; }
.select-text { flex: 1; min-width: 0; overflow-wrap: anywhere; text-wrap: pretty; }
.select-text small { display: block; margin-top: 4px; font-size: 13px; font-weight: 450; color: var(--muted); }
.select-number {
  display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 11px;
  color: var(--muted); background: var(--hover); font-size: 14px; font-weight: 650; font-variant-numeric: tabular-nums;
}
.select-list [aria-selected=true] { background: var(--selected); font-weight: 650; }
.select-list [aria-selected=true] small { color: var(--accent); }
.select-list [aria-selected=true] .select-number { color: var(--catalog-base); background: var(--accent); }
.select-list button:focus-visible { outline-offset: -2px; }
.select-list button:active { background: var(--hover); }
@media (hover: hover) {
  .select-field:hover .select-caption { border-color: var(--accent); }
  .select-list [aria-selected=false]:hover { background: var(--hover); }
}
@media (max-width: 640px) {
  .select-body { padding-top: 10px; padding-bottom: calc(18px + var(--safe-bottom)); }
  .select-body::before { content: ""; flex: none; width: 38px; height: 4px; margin: 0 auto 14px; border-radius: 4px; background: var(--muted); opacity: .6; }
}
@media (max-height: 380px) {
  .select-body { max-height: 96dvh; padding-top: 6px; overflow-y: auto; }
  .select-body::before { display: none; }
  .select-list { min-height: 54px; }
}
</style>
