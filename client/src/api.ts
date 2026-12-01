declare global {
  interface Window {
    HybridWebView?: {
      SendRawMessage(message: string): void;
    };
  }
}

export class ApiError extends Error {
  constructor(public status: number, public data?: unknown) {
    super(({ 0: 'Server nicht erreichbar. Deine lokalen Änderungen bleiben gespeichert.',
      400: 'Die Anfrage ist ungültig.',
      401: 'Die Anmeldung ist ungültig oder abgelaufen.',
      409: 'Der Benutzername ist bereits vergeben.',
      429: 'Zu viele Anfragen. Bitte versuche es in einer Minute erneut.',
    } as Record<number, string>)[status] ?? 'Der Server konnte die Anfrage nicht verarbeiten.');
  }
}

interface BridgeResponse { id: string; status: number; content: string }
const pending = new Map<string, (response: BridgeResponse) => void>();
window.addEventListener('HybridWebViewMessageReceived', event => {
  const response = JSON.parse((event as CustomEvent<{message: string}>).detail.message) as BridgeResponse;
  pending.get(response.id)?.(response);
});

function bridgeRequest(method: string, path: string, body: unknown, token: string): Promise<BridgeResponse> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new ApiError(0));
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

export async function api<T>(path: string, body?: unknown, token = ''): Promise<T> {
  const method = body === undefined ? 'GET' : 'POST';
  let status: number;
  let content: string;
  try {
    if (window.HybridWebView) {
      ({ status, content } = await bridgeRequest(method, path, body, token));
    } else {
      const headers = new Headers();
      if (body !== undefined) headers.set('Content-Type', 'application/json');
      if (token) headers.set('Authorization', 'Bearer ' + token);
      const response = await fetch('/api' + path, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store', signal: AbortSignal.timeout(6000),
      });
      status = response.status;
      content = await response.text();
    }
  } catch {
    throw new ApiError(0);
  }
  let data: unknown;
  if (content) {
    try { data = JSON.parse(content); }
    catch {
      if (status >= 200 && status < 300) throw new ApiError(502);
    }
  }
  if (status < 200 || status >= 300) throw new ApiError(status, data);
  return data as T;
}
