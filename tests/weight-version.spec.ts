import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { goToWeight, deleteWeight, register, row, save, signIn } from './weight-ui';

const username = () => 'fit-' + randomUUID().slice(0, 12);

test('height stays in the local profile when weight entries sync to another device', async ({ page, browser, baseURL }) => {
  const account = username();
  await register(page, account);
  await save(page, '81');
  await page.getByRole('button', { name: 'Add height', exact: true }).click();
  await page.getByLabel('Height in cm').fill('180');
  await page.getByRole('button', { name: 'Save height' }).click();
  await expect(page.getByText('Height saved.')).toBeVisible();
  await goToWeight(page);
  await expect(page.getByRole('region', { name: 'Body mass index' })).toContainText('25.0 · Overweight');
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  const peer = await browser.newContext({ baseURL });
  try {
    const other = await peer.newPage();
    await signIn(other, account);
    await goToWeight(other);
    await expect(row(other, '81 kg')).toBeVisible();
    await expect(other.getByRole('button', { name: 'Add height', exact: true })).toBeVisible();
  } finally { await peer.close(); }
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await register(page, username(), false);
  await expect(page.getByRole('button', { name: 'Add height', exact: true })).toBeVisible();
});

test('the chart plots dated measurements and follows offline corrections and deletions', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 780 } });
  try {
    const page = await context.newPage();
    await register(page, username());
    const chart = page.getByRole('region', { name: 'Weight trend' });
    await expect(page.getByRole('button', { name: 'Log body weight' })).toBeVisible();
    await expect(chart.getByText('Log a body weight measurement to see your trend.')).toBeVisible();

    await save(page, '78.4', '2026-01-03T10:00');
    await save(page, '76.5', '2026-03-16T10:00');
    await save(page, '74.2', '2026-03-22T10:00');
    await expect(page.getByText('Synced', { exact: true })).toBeVisible();
    await expect(page.getByText(/Last synced/)).toBeVisible();
    await expect(chart.getByText('3 measurements')).toBeVisible();
    await expect(chart.getByText('-4.2 kg', { exact: true })).toBeVisible();
    const plot = chart.locator('canvas');
    await expect.poll(() => plot.evaluate(element => {
      const canvas = element as HTMLCanvasElement;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 36 && pixels[i + 1] === 72 && pixels[i + 2] === 125 && pixels[i + 3] === 255) return true;
      }
      return false;
    })).toBe(true);
    await plot.press('ArrowRight');
    await expect(chart.getByText('78.4 kg', { exact: true })).toBeVisible();
    await plot.press('ArrowRight');
    await expect(chart.getByText('76.5 kg', { exact: true })).toBeVisible();
    const range = chart.getByRole('combobox', { name: 'Date range' });
    await range.selectOption('30');
    await expect(range).toHaveValue('30');
    await expect(chart.getByText('2 measurements')).toBeVisible();
    await expect(chart.getByText('-2.3 kg', { exact: true })).toBeVisible();
    await chart.getByRole('button', { name: '7-day average' }).click();
    await expect(range).toHaveValue('30');
    await expect(chart.getByText('-1.15 kg', { exact: true })).toBeVisible();
    await plot.press('ArrowLeft');
    await expect(chart.getByText('75.35 kg', { exact: true })).toBeVisible();
    await range.selectOption('90');
    await expect(chart.getByText('3 measurements')).toBeVisible();
    await range.selectOption('0');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await context.setOffline(true);
    await row(page, '78.4 kg').getByRole('button', { name: 'Edit' }).click();
    await save(page, '79.1', '2026-03-15T10:00');
    await expect(page.getByRole('status').getByText('1 pending change')).toBeVisible();
    await expect(chart.getByText('Not synced yet')).toBeVisible();
    await plot.press('ArrowLeft');
    await expect(chart.getByText('75.35 kg', { exact: true })).toBeVisible();
    await plot.press('ArrowLeft');
    await expect(chart.getByText('77.8 kg', { exact: true })).toBeVisible();
    await deleteWeight(page, '76.5 kg');
    await expect(page.getByRole('status').getByText('2 pending changes')).toBeVisible();
    await expect(chart.getByText('2 measurements')).toBeVisible();
    await expect(chart.getByText('-4.9 kg', { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText('Synced', { exact: true })).toBeVisible();
    await expect(chart.getByText('Not synced yet')).toHaveCount(0);
    await expect(row(page, '79.1 kg').getByText('Up to date')).toBeVisible();
    await expect(row(page, '76.5 kg')).toHaveCount(0);
  } finally { await context.close(); }
});

test('a local correction is saved while the original upload is waiting', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const peer = await browser.newContext({ baseURL });
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    const account = username();
    await register(page, account);
    let uploads = 0;
    await page.route('**/api/entries/changes', async route => {
      if (++uploads === 1) await waiting;
      await route.continue();
    });
    await save(page, '71');
    await expect.poll(() => uploads).toBe(1);
    await expect(page.getByRole('status').getByText('Syncing…')).toBeVisible();
    await row(page, '71 kg').getByRole('button', { name: 'Edit' }).click();
    await save(page, '72');
    await expect(row(page, '72 kg').getByText('Pending')).toBeVisible();
    release();

    await expect(page.getByText('Synced', { exact: true })).toBeVisible();
    const other = await peer.newPage();
    await signIn(other, account);
    await goToWeight(other);
    await expect(row(other, '72 kg')).toBeVisible();
    await expect(other.getByRole('listitem')).toHaveCount(1);
  } finally {
    release();
    await Promise.all([context.close(), peer.close()]);
  }
});
