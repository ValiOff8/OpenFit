<script setup lang="ts" generic="Item">
import { computed, ref, useId, useTemplateRef } from 'vue';

const props = defineProps<{ items: Item[]; label: string }>();
const pageSize = 8;
const expanded = ref(false);
const hasMore = computed(() => props.items.length > pageSize);
const visibleItems = computed(() => expanded.value ? props.items : props.items.slice(0, pageSize));
const listId = useId();
const scrollArea = useTemplateRef<HTMLDivElement>('scrollArea');

function toggle() {
  expanded.value = !expanded.value;
  if (!expanded.value) scrollArea.value?.scrollTo(0, 0);
}
</script>

<template>
  <div v-if="$slots.heading || hasMore" class="history-toolbar">
    <slot name="heading" />
    <button v-if="hasMore" type="button" class="quiet" :aria-controls="listId" :aria-expanded="expanded" @click="toggle">
      {{ expanded ? 'Show less' : 'Show more' }}
    </button>
  </div>
  <div v-if="items.length" :id="listId" ref="scrollArea" class="history-scroll" role="group" :aria-label="label" tabindex="0">
    <slot :items="visibleItems" />
  </div>
  <slot v-else name="empty" />
</template>
