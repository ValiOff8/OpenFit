import { onMounted, onUnmounted, shallowRef, watch } from 'vue';

type BackAction = () => void | Promise<void>;

export function useAndroidBack(action: () => BackAction | undefined) {
  const bridge = window.HybridWebView;
  if (!bridge) return;

  // showModal() and close() update the DOM independently of Vue. A plan preview
  // can also be open on top of the plan picker.
  const modal = shallowRef<HTMLDialogElement>();
  const dialogs = new MutationObserver(changes => {
    // Finishing a workout removes the entire view while its dialog is still open.
    if (modal.value?.isConnected === false || changes.some(change => change.attributeName === 'open')) {
      modal.value = document.activeElement?.closest<HTMLDialogElement>('dialog[open]')
        ?? Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]')).at(-1);
    }
  });
  let handling = false;
  async function back() {
    if (handling) return;
    const dialog = modal.value;
    if (dialog?.open) {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      return;
    }
    handling = true;
    try { await action()?.(); }
    finally { handling = false; }
  }

  onMounted(() => {
    dialogs.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open'] });
    window.addEventListener('openfit:back', back);
    watch(() => !!modal.value || !!action(), enabled => {
      bridge.SendRawMessage(enabled ? 'openfit:back:enabled' : 'openfit:back:disabled');
    }, { immediate: true, flush: 'post' });
  });
  onUnmounted(() => {
    dialogs.disconnect();
    window.removeEventListener('openfit:back', back);
    bridge.SendRawMessage('openfit:back:disabled');
  });
}
