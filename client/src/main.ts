import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

createApp(App).mount('#app');
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.HybridWebView) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
    window.dispatchEvent(new Event('openfit-offline-unavailable'));
  });
}
