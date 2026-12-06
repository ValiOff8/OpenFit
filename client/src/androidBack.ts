import { onMounted, onUnmounted, watch } from 'vue';

type BackAction = () => void | Promise<void>;

export function useAndroidBack(action: () => BackAction | undefined) {
  const bridge = window.HybridWebView;
  if (!bridge) return;

  let handling = false;
  async function back() {
    if (handling) return;
    // Close only the top dialog, even when a preview is open above the plan picker.
    const dialog = document.activeElement?.closest<HTMLDialogElement>('dialog[open]')
      ?? Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
    if (dialog) {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return;
    }
    handling = true;
    try { await action()?.(); }
    finally { handling = false; }
  }

  onMounted(() => {
    window.addEventListener('openfit:back', back);
    watch(() => !!action(), enabled => {
      bridge.SendRawMessage(enabled ? 'openfit:back:enabled' : 'openfit:back:disabled');
    }, { immediate: true, flush: 'post' });
  });
  onUnmounted(() => {
    window.removeEventListener('openfit:back', back);
    bridge.SendRawMessage('openfit:back:disabled');
  });
  return () => bridge.SendRawMessage('openfit:leave');
}
