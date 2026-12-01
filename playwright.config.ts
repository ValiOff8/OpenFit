import { execFileSync } from 'node:child_process';
import { defineConfig } from '@playwright/test';

const keys = JSON.parse(execFileSync(process.execPath, ['server/opaque-worker.mjs', '--setup'], { encoding: 'utf8' }));
const url = 'http://127.0.0.1:5181';

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  use: {
    baseURL: url,
    channel: process.env.OPENFIT_TEST_BROWSER || undefined,
  },
  webServer: {
    command: 'dotnet run --project server/OpenFit.Api.csproj --no-launch-profile -- --urls ' + url,
    url: url + '/api/health',
    timeout: 60_000,
    env: {
      OPENFIT_PAKE_SETUP: keys.serverSetup,
      OPENFIT_LOOKUP_KEY: keys.lookupKey,
      // All test profiles use the same loopback IP, including the account rate-limit test.
      OpenFit__Auth__RequestsPerMinute: '300',
      ConnectionStrings__OpenFit: process.env.OPENFIT_TEST_DB ??
        'Host=127.0.0.1;Port=55432;Database=openfit_test;Username=openfit;Password=openfit-local',
    },
  },
});
