import { dataFileRequest } from './android';
import type { makeExport } from '../storage/backup';

function exportBlob(data: ReturnType<typeof makeExport>) {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    parts.push(parts.length ? ',\n  ' : '{\n  ', JSON.stringify(key), ': ');
    if (Array.isArray(value) && value.length) {
      parts.push('[\n    ');
      for (let i = 0; i < value.length; i += 250) {
        if (i) parts.push(',\n    ');
        parts.push(value.slice(i, i + 250).map(row => JSON.stringify(row)).join(',\n    '));
      }
      parts.push('\n  ]');
    } else parts.push(JSON.stringify(value, null, 2).replaceAll('\n', '\n  '));
  }
  parts.push('\n}\n');
  return new Blob(parts, { type: 'application/json' });
}

export async function saveDataFile(data: ReturnType<typeof makeExport>) {
  const blob = exportBlob(data);
  if (window.HybridWebView) {
    const file = await dataFileRequest('create');
    if (file.status === 204) return false;
    try {
      const chunk = 24 * 1024;
      for (let pos = 0; pos < blob.size; pos += chunk) {
        const bytes = new Uint8Array(await blob.slice(pos, pos + chunk).arrayBuffer());
        await dataFileRequest('write', file.content, btoa(String.fromCharCode(...bytes)));
      }
    } finally { await dataFileRequest('close', file.content); }
  } else {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'openfit-export.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}

export async function readAndroidDataFile() {
  const file = await dataFileRequest('open');
  if (file.status === 204) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const parts: string[] = [];
  try {
    while (true) {
      const { content } = await dataFileRequest('read', file.content);
      if (!content) break;
      parts.push(decoder.decode(Uint8Array.from(atob(content), c => c.charCodeAt(0)), { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally { await dataFileRequest('close', file.content); }
}
