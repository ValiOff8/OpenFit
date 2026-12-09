import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { button } from './day-ui';
import { pull, register, signIn } from './weight-ui';

test('syncs encrypted calorie entries, groups and the tracking day between devices', async ({ browser, page, baseURL }) => {
  const account = 'cal-' + randomUUID().slice(0, 12);
  await register(page, account);
  await button(page, 'Calories').click();
  await button(page, 'Settings').click();
  await page.getByLabel('Daily calorie limit').fill('2400');
  await page.getByLabel('Start hour').selectOption('5');
  await button(page, 'Save settings').click();
  await button(page, 'New group').click();
  await page.getByLabel('Group name').fill('After training');
  await button(page, 'Create').click();
  await page.getByLabel('Calories eaten').fill('450');
  await page.getByLabel('Comment').fill('Porridge with berries');
  const upload = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/calories/changes'));
  await button(page, 'Log entry').click();
  const request = await upload;
  expect(request.postDataJSON().cipher).toMatch(/^1\./);
  expect(request.postData()).not.toContain('Porridge with berries');
  await pull(page);

  const other = await browser.newContext({ baseURL });
  try {
    const peer = await other.newPage();
    await signIn(peer, account);
    await pull(peer);
    await button(peer, 'Progress').click();
    await button(peer, 'Calories').click();
    const balance = peer.getByRole('region', { name: 'Daily calorie balance' });
    await expect(balance).toContainText('1,950 kcal');
    await expect(balance).toContainText('05:00–04:59');
    await expect(peer.getByRole('radio', { name: 'After training' })).toBeVisible();
    await peer.getByText('Logged entries (1)').click();
    await expect(peer.locator('.calorie-history li')).toContainText('Porridge with berries');

    await other.setOffline(true);
    await button(peer, 'Settings').click();
    await peer.getByLabel('Daily calorie limit').fill('2100');
    await button(peer, 'Save settings').click();
    await expect(balance).toContainText('1,650 kcal');
    await button(page, 'Settings').click();
    await page.getByLabel('Daily calorie limit').fill('2300');
    await button(page, 'Save settings').click();
    await pull(page);
    await other.setOffline(false);
    const review = peer.getByRole('region', { name: 'Calorie changes to review' });
    await expect(review).toContainText('2,300 kcal daily limit');
    await review.getByRole('button', { name: 'Use server version' }).click();
    await expect(review).toHaveCount(0);
    await expect(balance).toContainText('1,850 kcal');
  } finally { await other.close(); }
});
