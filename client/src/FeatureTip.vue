<script setup lang="ts">
import { inject, onDeactivated, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { featureTips, type Feature } from './featureTips';

const props = defineProps<{ feature: Feature }>();
const tips = inject(featureTips)!;
const visible = ref(tips.pending(props.feature));
const tip = useTemplateRef<HTMLElement>('tip');
let observer: IntersectionObserver | undefined;

function seen() {
  observer?.disconnect();
  tips.seen(props.feature);
}
onMounted(() => {
  if (!tip.value) return;
  // A tip below the fold still belongs to the first visit on which it is actually read.
  observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.intersectionRatio >= 0.5)) seen();
  }, { threshold: 0.5, rootMargin: '0px 0px -72px' });
  observer.observe(tip.value);
});
onDeactivated(() => { if (!tips.pending(props.feature)) visible.value = false; });
onUnmounted(() => observer?.disconnect());
</script>

<template>
  <aside v-if="visible" ref="tip" class="feature-tip" aria-label="Tip">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM9 20h6m-4 3h2" />
    </svg>
    <span><slot /></span>
    <button class="quiet" type="button" aria-label="Dismiss tip" @click="seen(); visible = false">×</button>
  </aside>
</template>

<style scoped>
.feature-tip {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 44px;
  align-items: center;
  gap: 5px;
  padding-left: 9px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--notice-bg);
  color: var(--accent);
  font-size: 13px;
  line-height: 1.4;
  margin-block: 6px 10px;
}
.feature-tip span { padding: 8px 0 8px 3px; }
.feature-tip button { padding: 0; font-size: 20px; font-weight: 500; }
</style>
