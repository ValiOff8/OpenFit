import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { addExercise, addTraining, goToTraining, history } from './training-ui';
import { password, register, row, save, signIn } from './weight-ui';

const baseline = process.env.OPENFIT_TEST_BASELINE_WEB;
const types = new Map([
  ['html', 'text/html'], ['js', 'text/javascript'], ['css', 'text/css'],
  ['svg', 'image/svg+xml'], ['webmanifest', 'application/manifest+json'],
]);

test.skip(!baseline, 'Set OPENFIT_TEST_BASELINE_WEB to the previous client/dist.');

test('activates the new PWA with pending weight and training intact', async ({ browser, baseURL }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  const current = resolve('client/dist');
  let shell = resolve(baseline!);
  let apiAvailable = true;
  const server = createServer(async (req, res) => {
    const path = req.url ?? '/';
    if (path.startsWith('/api/')) {
      if (!apiAvailable) { res.destroy(); return; }
      const upstream = request(new URL(path, baseURL), { method: req.method, headers: req.headers }, response => {
        res.writeHead(response.statusCode!, response.headers);
        response.pipe(res);
      });
      upstream.on('error', () => res.destroy());
      req.pipe(upstream);
      return;
    }
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (/^(assets\/)?[a-zA-Z0-9._-]+\.(html|js|css|svg|webmanifest)$/.test(file)) {
      const content = await readFile(resolve(shell, file)).catch(() => undefined);
      if (content) {
        res.writeHead(200, { 'Content-Type': types.get(file.split('.').at(-1)!)!, 'Cache-Control': 'no-cache' });
        res.end(content);
        return;
      }
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((listening, reject) => server.once('error', reject).listen(0, '127.0.0.1', listening));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test server address');
  const origin = 'http://127.0.0.1:' + address.port;
  const upgraded = (await readFile(resolve(current, 'sw.js'), 'utf8')).match(/openfit-shell-[a-f0-9]{16}/)![0];
  const context = await browser.newContext({ baseURL: origin });
  const fresh = await browser.newContext({ baseURL: origin });
  try {
    let page = await context.newPage();
    await register(page, account);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    const old = await page.evaluate(() => caches.keys());
    expect(old).toHaveLength(1);
    expect(old[0]).not.toBe(upgraded);
    await goToTraining(page);
    await addExercise(page, 'Langhantelrudern');
    await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await signIn(page, account, password, false);
    await expect(page.getByText('Offline', { exact: true })).toBeVisible();
    await save(page, '77,13');
    await expect(row(page, '77,13 kg').getByText('Ausstehend')).toBeVisible();
    await goToTraining(page);
    await addTraining(page, '2026-03-19T10:00', [['18', '12'], ['25', '8']]);
    await expect(page.getByText('2 Änderungen offen')).toBeVisible();

    apiAvailable = false;
    shell = current;
    await context.setOffline(false);
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state)).toBe('installed');
    await page.close();
    page = await context.newPage();
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([upgraded]);
    await signIn(page, account, password, false);
    await expect(row(page, '77,13 kg').getByText('Ausstehend')).toBeVisible();
    await goToTraining(page);
    await expect(history(page).getByText('25 kg')).toBeVisible();
    await expect(page.getByText('2 Änderungen offen')).toBeVisible();

    apiAvailable = true;
    await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible({ timeout: 20_000 });
    const other = await fresh.newPage();
    await signIn(other, account);
    await expect(row(other, '77,13 kg')).toHaveCount(1);
    await goToTraining(other);
    await expect(history(other).getByRole('listitem')).toHaveCount(2);
    await expect(history(other).getByText('25 kg')).toBeVisible();
  } finally {
    await Promise.all([context.close(), fresh.close()]);
    await new Promise<void>(done => server.close(() => done()));
  }
});
