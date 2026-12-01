import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { register, row, save, signIn } from './weight-ui';

const username = () => 'fit-' + randomUUID().slice(0, 12);

test('the chart plots dated measurements and follows offline corrections and deletions', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 780 } });
  try {
    const page = await context.newPage();
    await register(page, username());
    const chart = page.getByRole('region', { name: 'Gewichtsdiagramm' });
    await expect(chart.getByText('Hier siehst du die Entwicklung deines Gewichts.')).toBeVisible();

    await save(page, '78,4', '2026-01-03T10:00');
    await save(page, '76,5', '2026-03-01T10:00');
    await save(page, '74,2', '2026-03-22T10:00');
    await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await expect(page.getByText(/Letzter Abgleich/)).toBeVisible();
    await expect(chart.getByText('3 Messungen')).toBeVisible();
    const plot = chart.locator('canvas');
    await expect.poll(() => plot.evaluate(element => {
      const canvas = element as HTMLCanvasElement;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 40 && pixels[i + 1] === 112 && pixels[i + 2] === 78 && pixels[i + 3] === 255) return true;
      }
      return false;
    })).toBe(true);
    await plot.press('ArrowRight');
    await expect(chart.getByText('78,4 kg', { exact: true })).toBeVisible();
    await plot.press('ArrowRight');
    await expect(chart.getByText('76,5 kg', { exact: true })).toBeVisible();
    await chart.getByRole('button', { name: '30 Tage' }).click();
    await expect(chart.getByRole('button', { name: '30 Tage' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chart.getByText('2 Messungen')).toBeVisible();
    await chart.getByRole('button', { name: '90 Tage' }).click();
    await expect(chart.getByText('3 Messungen')).toBeVisible();
    await chart.getByRole('button', { name: 'Alles' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await context.setOffline(true);
    await row(page, '78,4 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(page, '79,1', '2026-01-03T10:00');
    await expect(page.getByRole('status').getByText('1 Änderung offen')).toBeVisible();
    await expect(chart.getByText('Noch nicht synchronisiert')).toBeVisible();
    await row(page, '76,5 kg').getByRole('button', { name: 'Löschen', exact: true }).click();
    await row(page, '76,5 kg').getByRole('button', { name: 'Löschen bestätigen' }).click();
    await expect(page.getByRole('status').getByText('2 Änderungen offen')).toBeVisible();
    await expect(chart.getByText('2 Messungen')).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await expect(chart.getByText('Noch nicht synchronisiert')).toHaveCount(0);
    await expect(row(page, '79,1 kg').getByText('Abgeglichen')).toBeVisible();
    await expect(row(page, '76,5 kg')).toHaveCount(0);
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
    await expect(page.getByRole('status').getByText('Synchronisiere …')).toBeVisible();
    await row(page, '71 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(page, '72');
    await expect(row(page, '72 kg').getByText('Ausstehend')).toBeVisible();
    release();

    await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible();
    const other = await peer.newPage();
    await signIn(other, account);
    await expect(row(other, '72 kg')).toBeVisible();
    await expect(other.getByRole('listitem')).toHaveCount(1);
  } finally {
    release();
    await Promise.all([context.close(), peer.close()]);
  }
});
