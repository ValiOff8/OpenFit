import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { dayExercisePicker, goToDays } from './day-ui';
import { register, signIn } from './weight-ui';

test('a scheduled day can be customized offline and reused after sync', async ({ browser, page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToDays(page);
  const plan = page.getByLabel('Training plan', { exact: true });
  const day = page.getByLabel('Select training day', { exact: true });
  const date = page.getByLabel('Training date', { exact: true });
  await expect(plan.locator('optgroup option')).toHaveCount(15);
  await plan.selectOption('bb-upper-lower');
  await date.fill('2026-03-26');
  await expect(day).toHaveValue('gym-upper-b');
  const original = await dayExercisePicker(page).locator('option').allTextContents();
  expect(original).toHaveLength(5);
  await expect(page.getByText('3 × 8–12 reps · 2 min rest').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Customize day' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(5);
  await page.getByLabel('Training day name').fill('My Thursday');
  await page.getByRole('checkbox', { name: original[4], exact: true }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
  await page.getByRole('button', { name: 'Move ' + original[1] + ' up', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('Rudern an Ringen');
  await page.getByRole('checkbox', { name: 'Ring Row', exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  const expected = [original[1], original[0], original[2], original[3], 'Ring Row'];
  await expect(dayExercisePicker(page).locator('option')).toHaveText(expected);
  const targets = page.locator('.plan-targets li');
  await expect(targets).toHaveCount(expected.length);
  await expect(targets.first()).toContainText(original[1]);
  await expect(targets.last()).toHaveText('Ring Row');
  await expect(day.locator('option:checked')).toHaveText('My Thursday');
  await expect(page.getByText('Training day pending')).toBeVisible();

  await page.reload();
  await signIn(page, account);
  await goToDays(page);
  await expect(plan).toHaveValue('bb-upper-lower');
  await date.fill('2026-03-26');
  await expect(dayExercisePicker(page).locator('option')).toHaveText(expected);
  await date.fill('2026-03-25');
  await expect(day.locator('option:checked')).toHaveText('Rest day');
  await expect(dayExercisePicker(page)).toHaveCount(0);
  await day.selectOption('gym-upper-a');
  await expect(dayExercisePicker(page).locator('option').first()).toHaveText('Flat Barbell Bench Press');
  await page.context().setOffline(false);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();

  const peer = await browser.newContext();
  try {
    const other = await peer.newPage();
    await signIn(other, account);
    await goToDays(other);
    await expect(other.getByLabel('Select training day').locator('option:checked')).toHaveText('My Thursday');
    await expect(dayExercisePicker(other).locator('option')).toHaveText(expected);
    await other.getByLabel('Training plan', { exact: true }).selectOption('bb-upper-lower');
    await other.getByLabel('Training date', { exact: true }).fill('2026-04-02');
    await expect(other.getByLabel('Select training day').locator('option:checked')).toHaveText('My Thursday');
    await other.getByRole('button', { name: 'Edit day' }).click();
    await other.getByRole('button', { name: 'Delete day' }).click();
    await other.getByRole('button', { name: 'Confirm deletion' }).click();
    await expect(dayExercisePicker(other).locator('option')).toHaveText(original);
  } finally { await peer.close(); }
});
