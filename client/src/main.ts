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
});
