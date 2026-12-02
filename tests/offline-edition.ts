import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { _android, expect, test, type Page } from '@playwright/test';
import { row, save } from './weight-ui';
import { addExercise, goToTraining, history } from './training-ui';
import { createDay, enterSets, goToDays } from './day-ui';

const packageName = 'org.openfit.offline';
const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const apk = process.env.OPENFIT_TEST_OFFLINE_APK ??
  'android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk';
const run = promisify(execFile);

async function expectTracking(page: Page) {
  await expect(page.getByRole('heading', { name: 'Body weight' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /sign in|create account|sync now|change password/i })).toHaveCount(0);
}

async function recordEntries(page: Page) {
  await expectTracking(page);
  await save(page, '72.156');
  await expect(row(page, '72.156 kg')).toBeVisible();
  await expect(row(page, '72.156 kg').getByText(/pending|up to date/i)).toHaveCount(0);

  await goToTraining(page);
  await addExercise(page, 'Front squat');
  await goToDays(page);
  await createDay(page, 'Lower body', ['Front squat']);
  await enterSets(page, 'Front squat', [['60', '8']]);
  await expect(page.getByText('Autosaved for 1 exercise.')).toBeVisible();

  const theme = page.getByRole('button', { name: 'Dark mode' });
  await expect(theme).toBeEnabled();
  const nextTheme = await theme.getAttribute('aria-pressed') === 'true' ? 'false' : 'true';
  await theme.click();
  await expect(theme).toHaveAttribute('aria-pressed', nextTheme);
  await expect(theme).toBeEnabled();
  return nextTheme;
}

async function expectEntries(page: Page, theme: string) {
  await expectTracking(page);
  await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', theme);
  await expect(row(page, '72.156 kg')).toBeVisible();
  await goToTraining(page);
  await page.getByLabel('Select exercise').selectOption({ label: 'Front squat' });
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/]);
  await expect(history(page).getByText(/pending|up to date/i)).toHaveCount(0);
  await goToDays(page);
  await expect(page.getByLabel('Select training day').locator('option:checked')).toHaveText('Lower body');
}

test('offline bundle records and reopens entries without an API', async ({ context, page, baseURL }) => {
  const pageOrigin = new URL(baseURL!).origin;
  const unexpectedRequests: string[] = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== pageOrigin || url.pathname.startsWith('/api/') ||
        ['fetch', 'xhr'].includes(request.resourceType())) {
      unexpectedRequests.push(request.url());
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto('/');
  const theme = await recordEntries(page);
  await page.reload();
  await expectEntries(page, theme);

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Body weight' }).click();
  await row(page, '72.156 kg').getByRole('button', { name: 'Edit', exact: true }).click();
  await save(page, '72.2');
  await page.reload();
  await expect(row(page, '72.2 kg')).toBeVisible();
  await expect(row(page, '72.156 kg')).toHaveCount(0);
  await row(page, '72.2 kg').getByRole('button', { name: 'Delete', exact: true }).click();
  await row(page, '72.2 kg').getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByText('Your measurements will appear here.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your measurements will appear here.')).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});

test('offline APK works on first launch in airplane mode and keeps entries after restart', async () => {
  test.skip(!serial, 'Set OPENFIT_EMULATOR_SERIAL to run against an Android emulator.');
  expect(serial).toMatch(/^emulator-\d+$/);
  const adb = async (...args: string[]) => (await run(
    process.env.OPENFIT_TEST_ADB || 'adb', ['-s', serial!, ...args], { timeout: 20_000 },
  )).stdout;
  const devices = await _android.devices();
  const device = devices.find(candidate => candidate.serial() === serial);
  await Promise.all(devices.filter(candidate => candidate !== device).map(candidate => candidate.close()));
  if (!device) throw new Error('The selected emulator is not connected to ADB.');
  const shell = async (command: string) => (await device.shell(command)).toString().trim();
  const launch = async () => {
    await shell('am force-stop ' + packageName);
    const resolved = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief',
      '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-p', packageName);
    const activity = resolved.trim().split(/\r?\n/).at(-1)?.trim();
    if (!activity?.startsWith(packageName + '/')) throw new Error('Cannot resolve OpenFit launcher: ' + resolved);
    const result = await adb('shell', 'am', 'start', '-W', '-n', activity);
    expect(result).toContain('Status: ok');
    return (await device.webView({ pkg: packageName }, { timeout: 20_000 })).page();
  };

  let installed = false;
  let enabledAirplaneMode = false;
  try {
    expect(await shell('pm path ' + packageName), 'Use a test emulator without OpenFit Offline installed.').toBe('');
    if (await shell('cmd connectivity airplane-mode') === 'disabled') {
      await shell('cmd connectivity airplane-mode enable');
      enabledAirplaneMode = true;
    }
    await expect.poll(() => shell('dumpsys connectivity')).toContain('Active default network: none');
    await device.installApk(apk);
    installed = true;
    expect(await shell('dumpsys package ' + packageName)).not.toContain('android.permission.INTERNET');

    const page = await launch();
    expect(await page.evaluate(() => isSecureContext && 'HybridWebView' in window)).toBe(true);
    const theme = await recordEntries(page);
    await expectEntries(await launch(), theme);
  } finally {
    try {
      if (enabledAirplaneMode) await shell('cmd connectivity airplane-mode disable');
      if (installed) await adb('uninstall', packageName);
    } finally { await device.close(); }
  }
});
