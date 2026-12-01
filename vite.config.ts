import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

function offlineShell(android: boolean): Plugin {
  return {
    name: 'openfit-offline-shell',
    apply: 'build',
    transformIndexHtml: android ? {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
        }, injectTo: 'head-prepend' },
        { tag: 'script', attrs: { src: './_framework/hybridwebview.js' }, injectTo: 'head-prepend' },
      ],
    } : undefined,
    generateBundle(_, bundle) {
      if (android) return;
      const assets = ['./', './icon.svg', './manifest.webmanifest',
        ...Object.keys(bundle).filter(file => file.startsWith('assets/')).map(file => './' + file)];
      const hash = createHash('sha256').update(JSON.stringify(assets));
      for (const file of ['index.html', 'public/icon.svg', 'public/manifest.webmanifest'])
        hash.update(readFileSync(new URL('./client/' + file, import.meta.url)));
      const revision = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const name = 'openfit-shell-${revision}';
const assets = ${JSON.stringify(assets)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('openfit-shell-') && key !== name)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/')) return;
  const cachedUrl = event.request.mode === 'navigate' ? self.registration.scope : url.href;
  event.respondWith(caches.open(name).then(cache => cache.match(cachedUrl))
    .then(cached => cached || fetch(event.request)));
});` });
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: 'client',
  base: './',
  plugins: [vue(), offlineShell(mode === 'android')],
  build: {
    outDir: mode === 'android' ? 'dist-android' : 'dist',
    rollupOptions: { output: { manualChunks: { opaque: ['@serenity-kit/opaque'] } } },
  },
}));
