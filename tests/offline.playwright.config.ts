import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:5182';

export default defineConfig({
  testMatch: ['offline-edition.ts', 'offline-set-suggestions.ts', 'offline-catalog.ts', 'offline-resume.ts', 'offline-progress.ts', 'offline-calories.ts', 'offline-workouts.ts', 'offline-weekly-plan.ts', 'offline-data-transfer.ts', 'offline-tutorial.ts'],
  outputDir: './test-results',
  timeout: 90_000,
  use: {
    baseURL: url,
    channel: process.env.OPENFIT_TEST_BROWSER || undefined,
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'npx vite preview --mode android-offline --host 127.0.0.1 --port 5182 --strictPort',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    url,
  },
});
