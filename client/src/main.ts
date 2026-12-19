import { createApp } from 'vue';
import App from './app/App.vue';
import { initializeTheme } from './features/settings/theme';
import { initializeUnits } from './features/settings/units';
import './styles/style.css';
import './styles/catalog.css';
import './styles/weekly-plan.css';

if (window.HybridWebView) document.documentElement.classList.add('native-shell');

void Promise.all([initializeTheme(), initializeUnits()]).then(() => {
  createApp(App).mount('#app');
});
