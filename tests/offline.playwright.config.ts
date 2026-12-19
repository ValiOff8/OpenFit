import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const url = 'http://127.0.0.1:5182';

export default defineConfig({
  testDir: fileURLToPath(new URL('.', import.meta.url)),
  testMatch: ['offline-*.ts', '*.spec.ts'],
  outputDir: fileURLToPath(new URL('../test-results', import.meta.url)),
  timeout: 90_000,
  use: {
    baseURL: url,
    channel: process.env.OPENFIT_TEST_BROWSER || undefined,
  },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 5182 --strictPort',
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    url,
  },
});
