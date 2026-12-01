import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { _android, expect, test } from '@playwright/test';
import { password, pull, register, resetPassword, row, save, signIn } from './weight-ui';

const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const packageName = 'org.openfit.prototype';
const apk = 'android/bin/Debug/net10.0-android/org.openfit.prototype-Signed.apk';
const run = promisify(execFile);

test.skip(!serial, 'Set OPENFIT_EMULATOR_SERIAL to run against an Android emulator.');

test('installed Android app syncs with the browser and reconnects after account recovery', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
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
    await device.installApk(apk);
    await openTunnel();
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
  } finally {
    try {
      await device.shell('am force-stop ' + packageName);
      if (tunneled) await closeTunnel();
    } finally {
      await device.close();
    }
  }
});
