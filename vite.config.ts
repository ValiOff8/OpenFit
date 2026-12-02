import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

const shellWorker = `
const name = 'openfit-shell-__REVISION__';
const assets = __ASSETS__;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache =>
    cache.addAll(assets.map(asset => new Request(asset, { cache: 'reload' })))));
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
});`;

function offlineShell(android: boolean, localOnly: boolean): Plugin {
  return {
    name: 'openfit-offline-shell',
    apply: 'build',
    transformIndexHtml: android ? {
      order: 'post',
      handler: () => [
        { tag: 'meta', attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: "default-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; " +
            (localOnly ? "script-src 'self'; connect-src 'self'" : "script-src 'self' 'wasm-unsafe-eval'"),
        }, injectTo: 'head-prepend' },
        { tag: 'script', attrs: { src: './_framework/hybridwebview.js' }, injectTo: 'head-prepend' },
      ],
    } : undefined,
    generateBundle(_, bundle) {
      if (android) return;
      const publicFiles = ['icon.svg', 'icon-dark.svg', 'manifest.webmanifest'];
      const assets = ['./', ...publicFiles.map(file => './' + file),
        ...Object.keys(bundle).filter(file => file.startsWith('assets/')).map(file => './' + file)];
      const assetList = JSON.stringify(assets);
      const hash = createHash('sha256').update(shellWorker).update(assetList);
      for (const file of ['index.html', ...publicFiles.map(file => 'public/' + file)])
        hash.update(readFileSync(new URL('./client/' + file, import.meta.url)));
      const revision = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js',
        source: shellWorker.replace('__REVISION__', revision).replace('__ASSETS__', assetList) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const localOnly = mode === 'android-offline';
  const android = localOnly || mode === 'android';
  return {
    root: 'client',
    base: './',
    define: { __OPENFIT_OFFLINE__: localOnly },
    plugins: [vue(), offlineShell(android, localOnly)],
    build: {
      outDir: localOnly ? 'offline/dist' : android ? 'dist-android' : 'dist',
      rollupOptions: localOnly ? undefined : { output: { manualChunks: { opaque: ['@serenity-kit/opaque'] } } },
    },
  };
});
