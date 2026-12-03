import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { _android, expect, test as base, type Page } from '@playwright/test';
import { goToWeight, password, pull, register, resetPassword, row, save, signIn } from './weight-ui';
import { progress, addExercise, addTraining, goToTraining, history, saveTraining, setFields, trainingChart } from './training-ui';
import { addBaselineExercise, queueBaselineChanges, registerBaseline } from './upgrade-ui';
import { startDay, createDay, dayExercisePicker, dayHistory, enterSets, goToDays, showHistory, showPlan } from './day-ui';
import { backdate } from './entry-date-ui';

const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const baselineApk = process.env.OPENFIT_TEST_BASELINE_APK;
const packageName = 'org.openfit.prototype';
const apk = 'android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk';
const run = promisify(execFile);

const test = base.extend<{ previousApk: string | undefined; testApk: string; emulator: {
  launch: () => Promise<Page>;
  shell: (command: string) => Promise<string>;
  openTunnel: () => Promise<void>;
  closeTunnel: () => Promise<void>;
  installUpdate: () => Promise<void>;
  tapTraining: (page: Page) => Promise<void>;
} }>({
  previousApk: [undefined, { option: true }],
  testApk: [apk, { option: true }],
  emulator: async ({ baseURL, previousApk, testApk }, use) => {
    expect(serial).toMatch(/^emulator-\d+$/);
    const adb = async (...args: string[]) => (await run(
      process.env.OPENFIT_TEST_ADB || 'adb', ['-s', serial!, ...args], { timeout: 15_000 },
    )).stdout;
    const listen = 'tcp:5080';
    const origin = new URL(baseURL!);
    const upstream = 'tcp:' + origin.port;
    if (origin.protocol === 'http:') {
      const forwardings = (await adb('reverse', '--list')).split(/\r?\n/);
      if (forwardings.some(line => line.trim().split(/\s+/).slice(-2)[0] === listen)) {
        throw new Error('Emulator port 5080 already has an ADB reverse mapping. Use a test emulator without this mapping.');
      }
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
      if (previousApk) await adb('install', '--no-incremental', '-r', '-d', previousApk);
      else await device.installApk(testApk);
      if (origin.protocol === 'http:') await openTunnel();
      const installUpdate = async () => {
        await adb('shell', 'am', 'force-stop', packageName);
        await adb('install', '--no-incremental', '-r', testApk);
      };
      const tapTraining = async (page: Page) => {
        const button = page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Plans & exercises', exact: true });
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
      await use({ launch, openTunnel, closeTunnel, installUpdate, tapTraining,
        shell: async command => (await device.shell(command)).toString().trim() });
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

test.describe('Android airplane mode against an HTTPS test deployment', () => {
  const origin = process.env.OPENFIT_TEST_HTTPS_ORIGIN;
  const testApk = process.env.OPENFIT_TEST_HTTPS_APK;
  const username = process.env.OPENFIT_TEST_ACCOUNT;
  const pass = process.env.OPENFIT_TEST_PASSWORD;
  test.skip(!origin || !testApk || !username || !pass, 'Requires a deployment APK and a seeded test account.');
  test.use({ baseURL: origin, testApk });

  test('manual and automatic sync keep an unlocked workout open during network loss', async ({ browser, page: web, emulator }) => {
    test.setTimeout(120_000);
    expect(new URL(origin!).protocol).toBe('https:');
    expect(await emulator.shell('cmd connectivity airplane-mode')).toBe('disabled');
    const phone = await emulator.launch();
    await signIn(phone, username!, pass!, false);
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 });
    await goToDays(phone);
    await showPlan(phone);
    await phone.getByLabel('Select training day').selectOption({ label: 'Legday' });
    await startDay(phone);
    const exercises = (await dayExercisePicker(phone).locator('option').allTextContents()).slice(0, 2);
    expect(exercises).toHaveLength(2);
    const sets: [string, string][][] = [[['62.5', '8'], ['67.5', '6']], [['105', '10']]];
    let workoutTime: string | null;
    const pid = await emulator.shell('pidof ' + packageName);
    expect(pid).toMatch(/^\d+$/);
    async function workoutsFor(page: Page, name: string) {
      await page.getByLabel('Select exercise').selectOption({ label: name });
      const entries = history(page);
      const showMore = entries.getByRole('button', { name: 'Show more', exact: true });
      if (await showMore.isVisible()) await showMore.click();
      return entries.getByRole('article');
    }
    await signIn(web, username!, pass!);
    await progress(web);
    const before: number[] = [];
    for (const name of exercises) {
      const workouts = await workoutsFor(web, name);
      before.push(await workouts.count());
    }

    // The WebView also emits an offline event. Wait for the native HTTP result to prove the request completed.
    const bridgeReply = (status: number) => phone.evaluate(expected => new Promise<void>(resolve => {
      function receive(event: Event) {
        if (JSON.parse((event as CustomEvent).detail.message).status === expected) {
          window.removeEventListener('HybridWebViewMessageReceived', receive);
          resolve();
        }
      }
      window.addEventListener('HybridWebViewMessageReceived', receive);
    }), status);
    const syncNow = phone.getByRole('button', { name: 'Sync now' });
    try {
      await Promise.all([bridgeReply(0), emulator.shell('cmd connectivity airplane-mode enable')]);
      await expect.poll(() => emulator.shell('dumpsys connectivity')).toContain('Active default network: none');
      await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
      await Promise.all([bridgeReply(0), syncNow.click()]);
      for (const [i, name] of exercises.entries()) await enterSets(phone, name, sets[i]);
      await expect(phone.getByText('1 set saved on this device')).toBeVisible();
      const firstExercise = exercises[0]!;
      await showHistory(phone);
      await phone.getByRole('button', { name: 'History for ' + firstExercise, exact: true }).click();
      const saved = dayHistory(phone, firstExercise).getByRole('article').filter({ has: phone.getByText('Pending', { exact: true }) });
      workoutTime = await saved.locator('time').getAttribute('datetime');
      expect(workoutTime).toBeTruthy();
      await expect(phone.getByText('2 pending changes')).toBeVisible();
      await pull(web);
      for (const [i, name] of exercises.entries()) {
        const workouts = await workoutsFor(web, name);
        await expect(workouts).toHaveCount(before[i]);
      }
    } finally {
      await emulator.shell('cmd connectivity airplane-mode disable');
    }

    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(phone.getByText('2 pending changes')).toHaveCount(0);
    await Promise.all([bridgeReply(200), syncNow.click()]);
    expect(await emulator.shell('pidof ' + packageName)).toBe(pid);
    const fresh = await browser.newContext({ baseURL: origin });
    try {
      const peer = await fresh.newPage();
      await signIn(peer, username!, pass!);
      await progress(peer);
      for (const [i, name] of exercises.entries()) {
        const workouts = await workoutsFor(peer, name);
        await expect(workouts).toHaveCount(before[i] + 1);
        const saved = workouts.filter({ has: peer.locator(`time[datetime="${workoutTime}"]`) })
          .filter({ has: peer.getByText(sets[i][0][0] + ' kg', { exact: true }) }).first();
        const items = saved.getByRole('listitem');
        await expect(items.locator('strong')).toHaveText(sets[i].map(([kg]) => kg + ' kg'));
        await expect(items.locator('span:last-child')).toHaveText(sets[i].map(([, reps]) => reps + ' reps'));
      }
    } finally { await fresh.close(); }
  });
});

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
  await startDay(phone);
  await backdate(phone, '2026-03-19T10:00');
  await enterSets(phone, 'Squat', [['60', '8'], ['65', '6']]);
  await enterSets(phone, 'Calf raise', [['25', '12']]);
  await expect(phone.getByText('1 set saved on this device')).toBeVisible();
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
  await expect(web.getByLabel('Select training day').locator('option:checked')).toHaveText('Legday');
  await progress(web);
  await web.getByLabel('Select exercise').selectOption({ label: 'Squat' });
  await expect(history(web).getByRole('listitem')).toHaveText([/60 kg.*8 reps/, /65 kg.*6 reps/]);
  await web.getByLabel('Select exercise').selectOption({ label: 'Calf raise' });
  await expect(history(web).getByRole('listitem')).toHaveText([/25 kg.*12 reps/]);

  await goToDays(web);
  await web.context().setOffline(true);
  await startDay(web);
  await backdate(web, '2026-03-26T10:00');
  await enterSets(web, 'Squat', [['67.5', '7']]);
  await enterSets(web, 'Calf raise', [['27.5', '10']]);
  await expect(web.getByText('1 set saved on this device')).toBeVisible();
  await expect(web.getByText('2 pending changes')).toBeVisible();
  await web.context().setOffline(false);
  await expect(web.getByText('Synced', { exact: true })).toBeVisible();
  await progress(phone);
  await pull(phone);
  await phone.getByLabel('Select exercise').selectOption({ label: 'Squat' });
  await expect(history(phone).getByRole('article')).toHaveCount(2);
  await expect(history(phone).getByText('67.5 kg')).toBeVisible();
  await expect(trainingChart(phone).getByText('2 workouts')).toBeVisible();
  await phone.getByLabel('Select exercise').selectOption({ label: 'Calf raise' });
  await expect(history(phone).getByText('27.5 kg')).toBeVisible();
  await expect(history(phone).getByText('10 reps')).toBeVisible();
});

test('Android keeps both theme choices across offline restarts and APK updates', async ({ emulator }) => {
  let phone = await emulator.launch();
  const dark = await phone.locator('html').getAttribute('data-theme') === 'dark';
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(phone, account, false);
  await emulator.closeTunnel();
  for (const selected of [!dark, dark]) {
    const check = async () => {
      await expect(phone.getByRole('button', { name: 'Dark mode' })).toHaveCount(0);
      await expect(phone.locator('html')).toHaveCSS('color-scheme', selected ? 'dark' : 'light');
      await expect(phone.getByRole('button', { name: 'Sign in', exact: true }))
        .toHaveCSS('background-color', selected ? 'rgb(37, 99, 235)' : 'rgb(36, 72, 125)');
    };
    if (selected === dark) await signIn(phone, account, password, false);
    await phone.getByRole('button', { name: 'Settings' }).click();
    const toggle = phone.getByRole('button', { name: 'Dark mode' });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', String(selected));
    await expect(toggle).toBeEnabled();
    // Losing the WebView's old preference store must not erase the Android user's choice.
    await phone.evaluate(() => new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('openfit-preferences');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('The theme database could not be closed.'));
    }));
    phone = await emulator.launch();
    await check();
    await emulator.installUpdate();
    phone = await emulator.launch();
    await check();
  }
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
    await goToWeight(phone);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
    await expect(row(phone, '76.23 kg').getByText('Pending')).toBeVisible();
    await progress(phone);
    await expect(history(phone).getByText('25 kg')).toBeVisible();
    await expect(phone.getByText('2 pending changes')).toBeVisible();

    await emulator.openTunnel();
    await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 20_000 });
    const desktop = await browser.newContext({ baseURL });
    try {
      const web = await desktop.newPage();
      await signIn(web, account);
      await goToWeight(web);
      await expect(row(web, '76.23 kg')).toHaveCount(1);
      await progress(web);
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
  await expect(phone.getByRole('region', { name: 'Weight trend' }).getByText('1 measurement')).toBeVisible();

  const desktop = await browser.newContext({ baseURL });
  const freshProfile = await browser.newContext({ baseURL });
  try {
    const web = await desktop.newPage();
    await signIn(web, name);
    await goToWeight(web);
    await expect(row(web, '73.517 kg')).toBeVisible();

    await closeTunnel();
    // Removing an ADB reverse listener can leave existing HTTP connections alive.
    phone = await launch();
    await signIn(phone, name, password, false);
    await goToWeight(phone);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible({ timeout: 15_000 });
    await row(phone, '73.517 kg').getByRole('button', { name: 'Edit' }).click();
    await save(phone, '74.2');
    await expect(row(phone, '74.2 kg').getByText('Pending')).toBeVisible();
    await save(phone, '75.4', '2026-03-23T12:15');
    await expect(row(phone, '75.4 kg').getByText('Pending')).toBeVisible();
    const chart = phone.getByRole('region', { name: 'Weight trend' });
    await chart.getByRole('combobox', { name: 'Date range' }).selectOption('30');
    await expect(chart.getByText('2 measurements')).toBeVisible();
    await chart.getByRole('button', { name: '7-day average' }).click();
    await chart.locator('canvas').press('ArrowLeft');
    await expect(chart.getByText('74.8 kg', { exact: true })).toBeVisible();
    await expect(chart.getByText('+0.6 kg', { exact: true })).toBeVisible();
    await expect(chart.getByText('Not synced yet')).toBeVisible();
    await expect(phone.getByRole('status').getByText('2 pending changes')).toBeVisible();
    phone = await launch();
    await signIn(phone, name, password, false);
    await goToWeight(phone);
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
    await expect(phone.getByRole('region', { name: 'Weight trend' }).getByText('Not synced yet')).toHaveCount(0);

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
    await goToWeight(restored);
    await expect(row(restored, '74.3 kg')).toBeVisible();
    await expect(phone.getByText('Sign in again to sync')).toBeVisible({ timeout: 15_000 });
    await phone.getByRole('button', { name: 'Lock' }).click();
    await signIn(phone, name, resetPassword, false);
    await goToWeight(phone);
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
  await expect(phone.getByRole('heading', { name: 'Plans & exercises', level: 1, exact: true })).toBeVisible();
  await phone.getByRole('button', { name: 'Exercises', exact: true }).click();
  await addExercise(phone, 'Dumbbell row');
  await addTraining(phone, '2026-03-19T10:00', [['18', '12'], ['24', '8'], ['20', '9']]);
  await expect(phone.getByText('Synced', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(trainingChart(phone).getByText('1 workout')).toBeVisible();
  await expect(history(phone).getByRole('listitem')).toHaveCount(3);

  const desktop = await browser.newContext({ baseURL });
  try {
    const web = await desktop.newPage();
    await signIn(web, account);
    await progress(web);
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
    await progress(phone);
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
