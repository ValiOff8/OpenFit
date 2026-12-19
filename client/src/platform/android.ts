declare global {
  interface Window {
    HybridWebView?: {
      SendRawMessage(message: string): void;
    };
  }
}

interface BridgeResponse { id: string; status: number; content: string }
const pending = new Map<string, (response: BridgeResponse) => void>();
window.addEventListener('HybridWebViewMessageReceived', event => {
  const message = (event as CustomEvent<{message: string}>).detail.message;
  if (message === 'openfit:back') {
    window.dispatchEvent(new Event(message));
    return;
  }
  const response = JSON.parse(message) as BridgeResponse;
  pending.get(response.id)?.(response);
});

export function bridgeRequest(method: 'GET' | 'POST', path: '/app/version' | '/preferences/dark-mode', body?: boolean) {
  const id = crypto.randomUUID();
  return sendMessage(id, JSON.stringify({
    id, method, path, body: body === undefined ? '' : JSON.stringify(body),
  }), 7500);
}

export async function saveAndroidChartPng(fileName: string, png: string) {
  const id = crypto.randomUUID();
  // The user can leave Android's document picker open for as long as needed.
  const { status } = await sendMessage(id, 'openfit:chart-png:' + JSON.stringify({ id, fileName, png }));
  if (status !== 200 && status !== 204) throw new Error('Could not save PNG.');
}

export async function dataFileRequest(operation: 'open' | 'create' | 'read' | 'write' | 'close', fileHandle?: string, body = '') {
  const id = crypto.randomUUID();
  const result = await sendMessage(id, JSON.stringify({ id, method: 'POST', path: '/data-file/' + operation, fileHandle, body }));
  if (result.status !== 200 && result.status !== 204) throw new Error('Could not access the selected JSON file.');
  return result;
}

function sendMessage(id: string, message: string, timeout?: number): Promise<BridgeResponse> {
  return new Promise((resolve, reject) => {
    const timer = timeout === undefined ? undefined : window.setTimeout(() => {
      pending.delete(id);
      reject(new Error('Android request timed out.'));
    }, timeout);
    pending.set(id, response => {
      window.clearTimeout(timer);
      pending.delete(id);
      resolve(response);
    });
    try {
      window.HybridWebView!.SendRawMessage(message);
    } catch (error) {
      window.clearTimeout(timer);
      pending.delete(id);
      reject(error);
    }
  });
}
