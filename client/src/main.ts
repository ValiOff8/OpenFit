import { createApp } from 'vue';
import App from './App.vue';
import { initializeTheme } from './theme';
import { initializeUnits } from './units';
import './style.css';
import './catalog.css';
import './weekly-plan.css';

if (window.HybridWebView) document.documentElement.classList.add('native-shell');

void Promise.all([initializeTheme(), initializeUnits()]).then(() => {
  createApp(App).mount('#app');
  if (!__OPENFIT_OFFLINE__ && import.meta.env.PROD && 'serviceWorker' in navigator && !window.HybridWebView) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      window.dispatchEvent(new Event('openfit-offline-unavailable'));
    });
  }
});
