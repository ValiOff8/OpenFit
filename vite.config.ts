import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import exerciseCatalog from './docs/exercise-catalog.json';

// Keep catalog references stable inside encrypted workouts and training days.
// UUIDv5 uses the URL namespace and the permanent catalog key, never the display name or rank.
function catalogUuid(key: string) {
  const namespace = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');
  const bytes = createHash('sha1').update(namespace).update('urn:openfit:exercise:' + key).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex', 0, 16);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const exerciseChoices = exerciseCatalog.exercises.map(({ key, name, muscleGroup }) => ({
  id: catalogUuid(key), name: name.en, germanName: name.de, muscleGroup,
}));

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
    define: { __OPENFIT_OFFLINE__: localOnly, __OPENFIT_EXERCISES__: exerciseChoices },
    plugins: [vue(), offlineShell(android, localOnly)],
    build: {
      outDir: localOnly ? 'offline/dist' : android ? 'dist-android' : 'dist',
      rollupOptions: localOnly ? undefined : { output: { manualChunks: { opaque: ['@serenity-kit/opaque'] } } },
    },
  };
});
