import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { _android, expect, test as base, type Page } from '@playwright/test';
import { password, pull, register, resetPassword, row, save, signIn } from './weight-ui';
import { addExercise, addTraining, goToTraining, history, saveTraining, setFields, trainingChart } from './training-ui';
import { addBaselineExercise, queueBaselineChanges, registerBaseline } from './upgrade-ui';
import { createDay, enterSets, goToDays } from './day-ui';

const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const baselineApk = process.env.OPENFIT_TEST_BASELINE_APK;
const packageName = 'org.openfit.prototype';
const apk = 'android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk';
const run = promisify(execFile);

const test = base.extend<{ previousApk: string | undefined; emulator: {
  launch: () => Promise<Page>;
  openTunnel: () => Promise<void>;
  closeTunnel: () => Promise<void>;
  installUpdate: () => Promise<void>;
  tapTraining: (page: Page) => Promise<void>;
} }>({
  previousApk: [undefined, { option: true }],
  emulator: async ({ baseURL, previousApk }, use) => {
    expect(serial).toMatch(/^emulator-\d+$/);
    const adb = async (...args: string[]) => (await run(
      process.env.OPENFIT_TEST_ADB || 'adb', ['-s', serial!, ...args], { timeout: 15_000 },
    )).stdout;
    const listen = 'tcp:5080';
    const upstream = 'tcp:' + new URL(baseURL!).port;
    const forwardings = (await adb('reverse', '--list')).split(/\r?\n/);
    if (forwardings.some(line => line.trim().split(/\s+/).slice(-2)[0] === listen)) {
      throw new Error('Emulator port 5080 already has an ADB reverse mapping. Use a test emulator without this mapping.');
    }

    const devices = await _android.devices();
    const device = devices.find(candidate => candidate.serial() === serial);
    await Promise.all(devices.filter(candidate => candidate !== device).map(candidate => candidate.close()));
    if (!device) throw new Error('The selected emulator is not connected to ADB.');
    let tunneled = false;
    const openTunnel = async () => {
      await adb('reverse', '--no-rebind', listen, upstream);
      tunneled = true;
    };
    const closeTunnel = async () => {
      await adb('reverse', '--remove', listen);
      tunneled = false;
    };
    const launch = async () => {
      await device.shell('am force-stop ' + packageName);
      const resolved = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief',
        '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-p', packageName);
      const activity = resolved.trim().split(/\r?\n/).at(-1)?.trim();
      if (!activity?.startsWith(packageName + '/')) throw new Error('Cannot resolve OpenFit launcher: ' + resolved);
      const output = await adb('shell', 'am', 'start', '-W', '-n', activity);
      if (!output.includes('Status: ok')) throw new Error(output);
      const webView = await device.webView({ pkg: packageName }, { timeout: 20_000 });
      const page = await webView.page();
      await expect(page.locator('#username')).toBeVisible({ timeout: 15_000 });
      expect(await page.evaluate(() => isSecureContext && 'HybridWebView' in window)).toBe(true);
      return page;
    };

    try {
      if (previousApk) await adb('install', '-r', '-d', previousApk);
      else await device.installApk(apk);
      await openTunnel();
      const installUpdate = async () => {
        await adb('shell', 'am', 'force-stop', packageName);
        await adb('install', '-r', apk);
      };
      const tapTraining = async (page: Page) => {
        const button = page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training', exact: true });
        const target = await button.boundingBox();
        if (!target) throw new Error('The Training section button is outside the viewport.');
        const pixelRatio = await page.evaluate(() => window.devicePixelRatio);
        const path = '/data/local/tmp/openfit-layout-test.xml';
        await adb('shell', 'uiautomator', 'dump', path);
        const xml = await adb('shell', 'cat', path);
        const bounds = xml.match(/<node\b[^>]*\bclass="android\.webkit\.WebView"[^>]*\bbounds="\[(\d+),(\d+)\]/);
        if (!bounds) throw new Error('Android did not expose the WebView bounds.');
        const [left, top] = bounds.slice(1).map(Number);
        const x = Math.round(left + (target.x + target.width / 2) * pixelRatio);
        const y = Math.round(top + (target.y + target.height / 2) * pixelRatio);
        await adb('shell', 'input', 'tap', String(x), String(y));
      };
      await use({ launch, openTunnel, closeTunnel, installUpdate, tapTraining });
    } finally {
      try {
        await device.shell('am force-stop ' + packageName);
        if (tunneled) await closeTunnel();
      } finally {
        await device.close();
      }
    }
  },
});

test.skip(!serial, 'Set OPENFIT_EMULATOR_SERIAL to run against an Android emulator.');

test('Android and Chrome log the same reusable training day offline in both directions', async ({ page: web, emulator }) => {
  test.setTimeout(150_000);
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(web, account);
  await goToTraining(web);
  await addExercise(web, 'Squat');
  await addExercise(web, 'Calf raise');
  await expect(web.getByText('Synced', { exact: true })).toBeVisible();
  await goToDays(web);

  let phone = await emulator.launch();
  await signIn(phone, account, password, false);
  await expect(phone.getByText('Synced', { exact: true })).toBeVisible();
  await emulator.closeTunnel();
  phone = await emulator.launch();
  await signIn(phone, account, password, false);
  await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
  await goToDays(phone);
  await createDay(phone, 'Legday', ['Squat', 'Calf raise']);
  await phone.getByLabel('Workout date and time').fill('2026-03-19T10:00');
  await enterSets(phone, 'Squat', [['60', '8'], ['65', '6']]);
  await enterSets(phone, 'Calf raise', [['25', '12']]);
  await phone.getByRole('button', { name: 'Save workout' }).click();
  await expect(phone.getByText('Workout saved for 2 exercises.')).toBeVisible();
  await expect(phone.getByText('3 pending changes')).toBeVisible();
  await expect(web.getByLabel('Select training day')).toHaveCount(0);

  phone = await emulator.launch();
  await signIn(phone, account, password, false);
  await goToDays(phone);
  await expect(phone.getByLabel('Select training day').locator('option:checked')).toHaveText('Legday');
  await expect(phone.getByText('3 pending changes')).toBeVisible();
  await emulator.openTunnel();
  await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 });
  await pull(web);
  await expect(web.getByRole('heading', { name: 'Squat' })).toBeVisible();
  await goToTraining(web);
  await web.getByLabel('Select exercise').selectOption({ label: 'Squat' });
  await expect(history(web).getByRole('listitem')).toHaveText([/60 kg.*8 reps/, /65 kg.*6 reps/]);
  await web.getByLabel('Select exercise').selectOption({ label: 'Calf raise' });
  await expect(history(web).getByRole('listitem')).toHaveText([/25 kg.*12 reps/]);

  await goToDays(web);
  await web.context().setOffline(true);
  await web.getByLabel('Workout date and time').fill('2026-03-26T10:00');
  await enterSets(web, 'Squat', [['67.5', '7']]);
  await enterSets(web, 'Calf raise', [['27.5', '10']]);
  await web.getByRole('button', { name: 'Save workout' }).click();
  await expect(web.getByText('2 pending changes')).toBeVisible();
  await web.context().setOffline(false);
  await expect(web.getByText('Synced', { exact: true })).toBeVisible();
  await goToTraining(phone);
  await pull(phone);
  await phone.getByLabel('Select exercise').selectOption({ label: 'Squat' });
  await expect(history(phone).getByRole('article')).toHaveCount(2);
  await expect(history(phone).getByText('67.5 kg')).toBeVisible();
  await expect(trainingChart(phone).getByText('2 workouts')).toBeVisible();
  await phone.getByLabel('Select exercise').selectOption({ label: 'Calf raise' });
  await expect(history(phone).getByText('27.5 kg')).toBeVisible();
  await expect(history(phone).getByText('10 reps')).toBeVisible();
});

test('installed Android app remembers both theme choices after offline restarts', async ({ emulator }) => {
  let phone = await emulator.launch();
  const initial = await phone.locator('html').getAttribute('data-theme');
  const next = initial === 'dark' ? 'light' : 'dark';
  await phone.getByRole('button', { name: 'Dark mode' }).click();
  await expect(phone.locator('html')).toHaveCSS('color-scheme', next);

  await emulator.closeTunnel();
  phone = await emulator.launch();
  const toggle = phone.getByRole('button', { name: 'Dark mode' });
  await expect(toggle).toHaveAttribute('aria-pressed', String(next === 'dark'));
  await expect(phone.locator('html')).toHaveCSS('color-scheme', next);

  await toggle.click();
  phone = await emulator.launch();
  await expect(phone.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', String(initial === 'dark'));
  await expect(phone.locator('html')).toHaveCSS('color-scheme', initial === 'dark' ? 'dark' : 'light');
});

test.describe('Android APK update', () => {
  test.skip(!baselineApk, 'Set OPENFIT_TEST_BASELINE_APK to the previous debug APK.');
  test.use({ previousApk: baselineApk });

  test('keeps unsynced weight and training when installing over the old APK', async ({ browser, baseURL, emulator }) => {
    test.setTimeout(150_000);
    const account = 'fit-' + randomUUID().slice(0, 12);
    let phone = await emulator.launch();
    await registerBaseline(phone, account);
    await addBaselineExercise(phone, 'Dumbbell row');

    await emulator.closeTunnel();
    phone = await emulator.launch();
    await queueBaselineChanges(phone, account, '76,23');

    await emulator.installUpdate();
    phone = await emulator.launch();
    await expect(phone.locator('html')).toHaveAttribute('lang', 'en-GB');
    await signIn(phone, account, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
    await expect(row(phone, '76.23 kg').getByText('Pending')).toBeVisible();
    await goToTraining(phone);
    await expect(history(phone).getByText('25 kg')).toBeVisible();
    await expect(phone.getByText('2 pending changes')).toBeVisible();

    await emulator.openTunnel();
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 });
    const desktop = await browser.newContext({ baseURL });
    try {
      const web = await desktop.newPage();
      await signIn(web, account);
      await expect(row(web, '76.23 kg')).toHaveCount(1);
      await goToTraining(web);
      await expect(history(web).getByRole('listitem')).toHaveCount(2);
      await expect(history(web).getByText('25 kg')).toBeVisible();
    } finally { await desktop.close(); }
  });
});

test('installed Android app syncs with the browser and reconnects after account recovery', async ({ browser, baseURL, emulator }) => {
  test.setTimeout(150_000);
  const { launch, openTunnel, closeTunnel } = emulator;
  let phone = await launch();
  const name = 'fit-' + randomUUID().slice(0, 12);
  const recoveryCode = await register(phone, name, false);
  await save(phone, '73.517');
  await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(phone.getByRole('region', { name: 'Weight chart' }).getByText('1 measurement')).toBeVisible();

  const desktop = await browser.newContext({ baseURL });
  const freshProfile = await browser.newContext({ baseURL });
  try {
    const web = await desktop.newPage();
    await signIn(web, name);
    await expect(row(web, '73.517 kg')).toBeVisible();

    await closeTunnel();
    // Removing an ADB reverse listener can leave existing HTTP connections alive.
    phone = await launch();
    await signIn(phone, name, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible({ timeout: 15_000 });
    await row(phone, '73.517 kg').getByRole('button', { name: 'Edit' }).click();
    await save(phone, '74.2');
    await expect(row(phone, '74.2 kg').getByText('Pending')).toBeVisible();
    await save(phone, '75.4', '2026-03-23T12:15');
    await expect(row(phone, '75.4 kg').getByText('Pending')).toBeVisible();
    const chart = phone.getByRole('region', { name: 'Weight chart' });
    await chart.getByRole('button', { name: '30 days' }).click();
    await expect(chart.getByText('2 measurements')).toBeVisible();
    await chart.getByRole('button', { name: '7-day average' }).click();
    await chart.locator('canvas').press('ArrowLeft');
    await expect(chart.getByText('74.8 kg', { exact: true })).toBeVisible();
    await expect(chart.getByText('+0.6 kg', { exact: true })).toBeVisible();
    await expect(chart.getByText('Not synced yet')).toBeVisible();
    await expect(phone.getByRole('status').getByText('2 pending changes')).toBeVisible();
    phone = await launch();
    await signIn(phone, name, password, false);
    await expect(row(phone, '74.2 kg').getByText('Pending')).toBeVisible({ timeout: 15_000 });
    await expect(row(phone, '75.4 kg').getByText('Pending')).toBeVisible();
    await pull(web);
    await expect(row(web, '73.517 kg')).toBeVisible();
    await expect(row(web, '74.2 kg')).toHaveCount(0);

    await openTunnel();
    await expect(row(phone, '74.2 kg').getByText('Pending')).toHaveCount(0, { timeout: 20_000 });
    await pull(web);
    await expect(row(web, '74.2 kg')).toBeVisible();
    await expect(row(web, '75.4 kg')).toBeVisible();
    await row(web, '74.2 kg').getByRole('button', { name: 'Edit' }).click();
    await save(web, '74.3');
    await expect(row(phone, '74.3 kg')).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByRole('region', { name: 'Weight chart' }).getByText('Not synced yet')).toHaveCount(0);

    const restored = await freshProfile.newPage();
    await restored.goto('/');
    await restored.getByRole('button', { name: 'Recover account' }).click();
    await restored.getByLabel('Username').fill(name);
    await restored.getByLabel('Recovery code').fill(recoveryCode);
    await restored.getByLabel('New password').fill(resetPassword);
    await restored.getByRole('button', { name: 'Recover account' }).click();
    const replacement = await restored.getByTestId('recovery-code').textContent();
    expect(replacement).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(replacement).not.toBe(recoveryCode);
    await restored.getByRole('button', { name: 'Continue after saving the code' }).click();
    await expect(row(restored, '74.3 kg')).toBeVisible();
    await expect(phone.getByText('Sign in again to sync')).toBeVisible({ timeout: 15_000 });
    await phone.getByRole('button', { name: 'Lock' }).click();
    await signIn(phone, name, resetPassword, false);
    await expect(row(phone, '74.3 kg')).toBeVisible();
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible();
  } finally {
    await Promise.all([desktop.close(), freshProfile.close()]);
  }
});

test('installed Android app keeps offline exercises and sets and syncs them with Chrome', async ({ browser, baseURL, emulator }) => {
  test.setTimeout(150_000);
  const { launch, openTunnel, closeTunnel } = emulator;
  let phone = await launch();
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(phone, account, false);
  // Use Android's touch target to detect native UI overlapping the section button.
  await emulator.tapTraining(phone);
  await expect(phone.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
  await addExercise(phone, 'Dumbbell row');
  await addTraining(phone, '2026-03-19T10:00', [['18', '12'], ['24', '8'], ['20', '9']]);
  await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(trainingChart(phone).getByText('1 workout')).toBeVisible();
  await expect(history(phone).getByRole('listitem')).toHaveCount(3);

  const desktop = await browser.newContext({ baseURL });
  try {
    const web = await desktop.newPage();
    await signIn(web, account);
    await goToTraining(web);
    await expect(history(web).getByText('24 kg', { exact: true })).toBeVisible();
    await trainingChart(web).locator('canvas').press('ArrowRight');
    await expect(trainingChart(web).getByText('24 kg', { exact: true })).toBeVisible();

    await closeTunnel();
    phone = await launch();
    await signIn(phone, account, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible({ timeout: 15_000 });
    await goToTraining(phone);
    await addExercise(phone, 'Pull-up');
    await addTraining(phone, '2026-03-22T11:00', [['0', '6'], ['5', '4']]);
    await expect(phone.getByText('2 pending changes')).toBeVisible();
    await expect(trainingChart(phone).getByText('Not synced yet')).toBeVisible();

    phone = await launch();
    await signIn(phone, account, password, false);
    await goToTraining(phone);
    await phone.getByLabel('Select exercise').selectOption({ label: 'Pull-up' });
    await expect(history(phone).getByText('0 kg', { exact: true })).toBeVisible();
    await expect(history(phone).getByText('4 reps')).toBeVisible();
    await expect(phone.getByText('2 pending changes')).toBeVisible();
    await expect(web.getByRole('option', { name: 'Pull-up' })).toHaveCount(0);

    await trainingChart(phone).getByRole('button', { name: 'Volume', exact: true }).click();
    const volume = phone.getByRole('region', { name: 'Training volume' });
    await expect(volume.getByText('Not synced yet')).toBeVisible();
    await volume.locator('canvas').press('ArrowRight');
    await expect(volume.getByText('20 kg', { exact: true })).toBeVisible();
    await volume.getByRole('button', { name: 'Reps', exact: true }).click();
    const reps = phone.getByRole('region', { name: 'Total reps' });
    await reps.locator('canvas').press('ArrowRight');
    await expect(reps.getByText('10 reps', { exact: true })).toBeVisible();
    await reps.getByRole('button', { name: 'Heaviest set', exact: true }).click();

    await openTunnel();
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 });
    await pull(web);
    await web.getByLabel('Select exercise').selectOption({ label: 'Pull-up' });
    await expect(history(web).getByText('5 kg', { exact: true })).toBeVisible();
    await expect(history(web).getByRole('listitem')).toHaveCount(2);
    await history(web).getByRole('button', { name: 'Edit workout' }).click();
    await setFields(web, 2).getByLabel('Weight in kg').fill('7,5');
    await saveTraining(web);
    await expect(web.getByText('Synced', { exact: true })).toBeVisible();
    await expect(history(phone).getByText('7.5 kg', { exact: true })).toBeVisible({ timeout: 15_000 });
    await trainingChart(phone).locator('canvas').press('ArrowRight');
    await expect(trainingChart(phone).getByText('7.5 kg', { exact: true })).toBeVisible();
    await history(phone).getByRole('button', { name: 'Delete workout' }).click();
    await history(phone).getByRole('button', { name: 'Cancel' }).click();
    await expect(history(phone).getByText('7.5 kg', { exact: true })).toBeVisible();
    await history(phone).getByRole('button', { name: 'Delete workout' }).click();
    await history(phone).getByRole('button', { name: 'Confirm deletion' }).click();
    await expect(history(phone).getByText('There are no sets for this exercise yet.')).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 15_000 });
    await pull(web);
    await expect(history(web).getByText('There are no sets for this exercise yet.')).toBeVisible();
  } finally { await desktop.close(); }
});
