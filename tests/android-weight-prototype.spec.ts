import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { _android, expect, test as base, type Page } from '@playwright/test';
import { password, pull, register, resetPassword, row, save, signIn } from './weight-ui';
import { addExercise, addTraining, goToTraining, history, saveTraining, setFields, trainingChart } from './training-ui';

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
      await expect(page.getByRole('heading', { name: 'Anmelden', exact: true })).toBeVisible({ timeout: 15_000 });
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
        const button = page.getByRole('navigation', { name: 'Bereiche' }).getByRole('button', { name: 'Training', exact: true });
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

test.describe('Android APK update', () => {
  test.skip(!baselineApk, 'Set OPENFIT_TEST_BASELINE_APK to the previous debug APK.');
  test.use({ previousApk: baselineApk });

  test('keeps unsynced weight and training when installing over the old APK', async ({ browser, baseURL, emulator }) => {
    test.setTimeout(150_000);
    const account = 'fit-' + randomUUID().slice(0, 12);
    let phone = await emulator.launch();
    await register(phone, account, false);
    await goToTraining(phone);
    await addExercise(phone, 'Kurzhantelrudern');
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 15_000 });

    await emulator.closeTunnel();
    phone = await emulator.launch();
    await signIn(phone, account, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
    await save(phone, '76,23');
    await expect(row(phone, '76,23 kg').getByText('Ausstehend')).toBeVisible();
    await goToTraining(phone);
    await addTraining(phone, '2026-03-19T10:00', [['18', '12'], ['25', '8']]);
    await expect(phone.getByText('2 Änderungen offen')).toBeVisible();

    await emulator.installUpdate();
    phone = await emulator.launch();
    await signIn(phone, account, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible();
    await expect(row(phone, '76,23 kg').getByText('Ausstehend')).toBeVisible();
    await goToTraining(phone);
    await expect(history(phone).getByText('25 kg')).toBeVisible();
    await expect(phone.getByText('2 Änderungen offen')).toBeVisible();

    await emulator.openTunnel();
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 20_000 });
    const desktop = await browser.newContext({ baseURL });
    try {
      const web = await desktop.newPage();
      await signIn(web, account);
      await expect(row(web, '76,23 kg')).toHaveCount(1);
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
  await save(phone, '73,517');
  await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(phone.getByRole('region', { name: 'Gewichtsdiagramm' }).getByText('1 Messung')).toBeVisible();

  const desktop = await browser.newContext({ baseURL });
  const freshProfile = await browser.newContext({ baseURL });
  try {
    const web = await desktop.newPage();
    await signIn(web, name);
    await expect(row(web, '73,517 kg')).toBeVisible();

    await closeTunnel();
    // Removing an ADB reverse listener can leave existing HTTP connections alive.
    phone = await launch();
    await signIn(phone, name, password, false);
    await expect(phone.getByText('Offline', { exact: true })).toBeVisible({ timeout: 15_000 });
    await row(phone, '73,517 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(phone, '74,2');
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toBeVisible();
    await save(phone, '75,4');
    await expect(row(phone, '75,4 kg').getByText('Ausstehend')).toBeVisible();
    const chart = phone.getByRole('region', { name: 'Gewichtsdiagramm' });
    await chart.getByRole('button', { name: '30 Tage' }).click();
    await expect(chart.getByText('2 Messungen')).toBeVisible();
    await expect(chart.getByText('Noch nicht synchronisiert')).toBeVisible();
    await expect(phone.getByRole('status').getByText('2 Änderungen offen')).toBeVisible();
    phone = await launch();
    await signIn(phone, name, password, false);
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toBeVisible({ timeout: 15_000 });
    await expect(row(phone, '75,4 kg').getByText('Ausstehend')).toBeVisible();
    await pull(web);
    await expect(row(web, '73,517 kg')).toBeVisible();
    await expect(row(web, '74,2 kg')).toHaveCount(0);

    await openTunnel();
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toHaveCount(0, { timeout: 20_000 });
    await pull(web);
    await expect(row(web, '74,2 kg')).toBeVisible();
    await expect(row(web, '75,4 kg')).toBeVisible();
    await row(web, '74,2 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(web, '74,3');
    await expect(row(phone, '74,3 kg')).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByRole('region', { name: 'Gewichtsdiagramm' }).getByText('Noch nicht synchronisiert')).toHaveCount(0);

    const restored = await freshProfile.newPage();
    await restored.goto('/');
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await restored.getByLabel('Benutzername').fill(name);
    await restored.getByLabel('Wiederherstellungscode').fill(recoveryCode);
    await restored.getByLabel('Neues Passwort').fill(resetPassword);
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    const replacement = await restored.getByTestId('recovery-code').textContent();
    expect(replacement).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(replacement).not.toBe(recoveryCode);
    await restored.getByRole('button', { name: 'Code gesichert' }).click();
    await expect(row(restored, '74,3 kg')).toBeVisible();
    await expect(phone.getByText('Zum Synchronisieren erneut anmelden')).toBeVisible({ timeout: 15_000 });
    await phone.getByRole('button', { name: 'Sperren' }).click();
    await signIn(phone, name, resetPassword, false);
    await expect(row(phone, '74,3 kg')).toBeVisible();
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible();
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
  await addExercise(phone, 'Rudern mit Hantel');
  await addTraining(phone, '2026-03-19T10:00', [['18', '12'], ['24', '8'], ['20', '9']]);
  await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(trainingChart(phone).getByText('1 Trainingseintrag')).toBeVisible();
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
    await addExercise(phone, 'Klimmzug');
    await addTraining(phone, '2026-03-22T11:00', [['0', '6'], ['5', '4']]);
    await expect(phone.getByText('2 Änderungen offen')).toBeVisible();
    await expect(trainingChart(phone).getByText('Noch nicht synchronisiert')).toBeVisible();

    phone = await launch();
    await signIn(phone, account, password, false);
    await goToTraining(phone);
    await phone.getByLabel('Übung auswählen').selectOption({ label: 'Klimmzug' });
    await expect(history(phone).getByText('0 kg', { exact: true })).toBeVisible();
    await expect(history(phone).getByText('4 Wiederholungen')).toBeVisible();
    await expect(phone.getByText('2 Änderungen offen')).toBeVisible();
    await expect(web.getByRole('option', { name: 'Klimmzug' })).toHaveCount(0);

    await openTunnel();
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 20_000 });
    await pull(web);
    await web.getByLabel('Übung auswählen').selectOption({ label: 'Klimmzug' });
    await expect(history(web).getByText('5 kg', { exact: true })).toBeVisible();
    await expect(history(web).getByRole('listitem')).toHaveCount(2);
    await history(web).getByRole('button', { name: 'Training bearbeiten' }).click();
    await setFields(web, 2).getByLabel('Gewicht in kg').fill('7,5');
    await saveTraining(web);
    await expect(web.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await expect(history(phone).getByText('7,5 kg', { exact: true })).toBeVisible({ timeout: 15_000 });
    await trainingChart(phone).locator('canvas').press('ArrowRight');
    await expect(trainingChart(phone).getByText('7,5 kg', { exact: true })).toBeVisible();
    await history(phone).getByRole('button', { name: 'Training löschen' }).click();
    await history(phone).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(history(phone).getByText('7,5 kg', { exact: true })).toBeVisible();
    await history(phone).getByRole('button', { name: 'Training löschen' }).click();
    await history(phone).getByRole('button', { name: 'Löschen bestätigen' }).click();
    await expect(history(phone).getByText('Für diese Übung sind noch keine Sätze erfasst.')).toBeVisible({ timeout: 15_000 });
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 15_000 });
    await pull(web);
    await expect(history(web).getByText('Für diese Übung sind noch keine Sätze erfasst.')).toBeVisible();
  } finally { await desktop.close(); }
});
