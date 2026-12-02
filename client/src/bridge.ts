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
  const response = JSON.parse((event as CustomEvent<{message: string}>).detail.message) as BridgeResponse;
  pending.get(response.id)?.(response);
});

export function bridgeRequest(method: string, path: string, body?: unknown, token = ''): Promise<BridgeResponse> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error('Android request timed out.'));
    }, 7500);
    pending.set(id, response => {
      window.clearTimeout(timer);
      pending.delete(id);
      resolve(response);
    });
    try {
      window.HybridWebView!.SendRawMessage(JSON.stringify({
        id, method, path, body: body === undefined ? '' : JSON.stringify(body), token,
      }));
    } catch (error) {
      window.clearTimeout(timer);
      pending.delete(id);
      reject(error);
    }
  });
}
