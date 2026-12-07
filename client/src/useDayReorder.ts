import { onDeactivated, onUnmounted, ref, type Ref } from 'vue';

export function useDayReorder(list: Ref<HTMLElement | null>, drop: (from: number, boundary: number) => void) {
  const from = ref(-1);
  const boundary = ref(-1);
  const fingerY = ref(0);
  let press: { id: number; x: number; y: number } | undefined;
  let hold = 0;
  let frame = 0;
  let suppressClickUntil = 0;

  function locate() {
    const buttons = list.value?.querySelectorAll<HTMLElement>('[data-week-position]');
    if (!buttons?.length) return;
    boundary.value = buttons.length;
    for (const [i, button] of buttons.entries()) {
      const box = button.getBoundingClientRect();
      if (fingerY.value < box.top + box.height / 2) { boundary.value = i; break; }
    }
  }
  function scroll() {
    if (from.value < 0) return;
    const bottom = document.querySelector('.sections')?.getBoundingClientRect().top ?? innerHeight;
    const edge = 56;
    const distance = fingerY.value < edge ? fingerY.value - edge : Math.max(0, fingerY.value - bottom + edge);
    if (distance) { window.scrollBy(0, Math.max(-14, Math.min(14, distance / 4))); locate(); }
    frame = requestAnimationFrame(scroll);
  }
  function cancel() {
    window.clearTimeout(hold);
    cancelAnimationFrame(frame);
    if (from.value >= 0) suppressClickUntil = performance.now() + 500;
    press = undefined;
    from.value = boundary.value = -1;
    window.removeEventListener('touchmove', touchMove);
    window.removeEventListener('touchend', touchEnd);
    window.removeEventListener('touchcancel', cancel);
    window.removeEventListener('pointermove', pointerMove);
    window.removeEventListener('pointerup', pointerEnd);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('keydown', escape);
  }
  function escape(event: KeyboardEvent) { if (event.key === 'Escape') cancel(); }
  function start(index: number, id: number, x: number, y: number, touch: boolean) {
    cancel();
    suppressClickUntil = 0;
    press = { id, x, y };
    hold = window.setTimeout(() => {
      from.value = index;
      fingerY.value = y;
      boundary.value = index;
      frame = requestAnimationFrame(scroll);
    }, 420);
    if (touch) {
      window.addEventListener('touchmove', touchMove, { passive: false });
      window.addEventListener('touchend', touchEnd, { passive: false });
      window.addEventListener('touchcancel', cancel);
    } else {
      window.addEventListener('pointermove', pointerMove);
      window.addEventListener('pointerup', pointerEnd);
      window.addEventListener('pointercancel', cancel);
    }
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape);
  }
  function touchStart(event: TouchEvent, index: number) {
    if (event.touches.length !== 1) { cancel(); return; }
    const point = event.touches[0];
    start(index, point.identifier, point.clientX, point.clientY, true);
  }
  function pointerStart(event: PointerEvent, index: number) {
    if (event.pointerType !== 'touch' && event.isPrimary && event.button === 0)
      start(index, event.pointerId, event.clientX, event.clientY, false);
  }
  function move(x: number, y: number, event: Event) {
    if (!press) return;
    if (from.value < 0) {
      // A swipe before the hold threshold remains ordinary page scrolling.
      if (Math.hypot(x - press.x, y - press.y) > 8) cancel();
      return;
    }
    if (event.cancelable) event.preventDefault();
    fingerY.value = y;
    locate();
  }
  function touchMove(event: TouchEvent) {
    if (event.touches.length !== 1) { cancel(); return; }
    const point = event.touches[0];
    if (point.identifier === press?.id) move(point.clientX, point.clientY, event);
  }
  function pointerMove(event: PointerEvent) {
    if (event.pointerId === press?.id) move(event.clientX, event.clientY, event);
  }
  function finish(y: number, event: Event) {
    if (from.value < 0) { cancel(); return; }
    if (event.cancelable) event.preventDefault();
    fingerY.value = y;
    locate();
    const source = from.value;
    const target = boundary.value;
    cancel();
    if (target !== source && target !== source + 1) drop(source, target);
  }
  function touchEnd(event: TouchEvent) {
    const point = Array.from(event.changedTouches).find(touch => touch.identifier === press?.id);
    if (point) finish(point.clientY, event);
  }
  function pointerEnd(event: PointerEvent) { if (event.pointerId === press?.id) finish(event.clientY, event); }
  onDeactivated(cancel);
  onUnmounted(cancel);
  return { from, boundary, fingerY, touchStart, pointerStart, cancel,
    suppressClick: () => from.value >= 0 || performance.now() < suppressClickUntil };
}
