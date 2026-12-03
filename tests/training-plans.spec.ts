import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { startDay, home, finishDay, choosePlan, dayExercisePicker, editDay, goToDays, showHistory, showPlan } from './day-ui';
import { register, signIn } from './weight-ui';

test('a scheduled day can be customized offline and reused after sync', async ({ browser, page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToDays(page);
  const plan = page.getByLabel('Training plan', { exact: true });
  const day = page.getByLabel('Select training day', { exact: true });
  const date = page.getByLabel('Training date', { exact: true });
  await plan.click();
  await expect(page.locator('.plan-option:not([value=""])')).toHaveCount(15);
  await page.getByRole('button', { name: 'Close plans' }).click();
  await choosePlan(page, 'bb-upper-lower');
  await date.fill('2026-03-26');
  await expect(day).toHaveValue('gym-upper-b');
  await startDay(page);
  const original = await dayExercisePicker(page).locator('option').allTextContents();
  expect(original).toHaveLength(5);
  await expect(page.getByText('3 × 8–12 reps · 2 min rest').first()).toBeVisible();
  await finishDay(page);
  await goToDays(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Customize day' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(5);
  await page.getByLabel('Training day name').fill('My Thursday');
  const editor = page.getByRole('group', { name: 'Exercise targets' });
  await expect(editor.getByLabel('Sets', { exact: true })).toHaveValue('3');
  await expect(editor.getByLabel('Reps', { exact: true })).toHaveValue('8–12');
  await expect(editor.getByLabel('Rest (s)')).toHaveValue('120');
  await editor.getByLabel('Sets', { exact: true }).fill('4');
  await editor.getByLabel('Reps', { exact: true }).fill('6-10');
  await editor.getByLabel('Rest (s)').fill('90');
  await page.getByRole('checkbox', { name: original[4], exact: true }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(4);
  await page.getByRole('button', { name: 'Move ' + original[1] + ' up', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('ring row');
  await page.getByRole('checkbox', { name: 'Ring Row', exact: true }).check();
  await editor.getByLabel('Targets for').selectOption({ label: 'Ring Row' });
  await expect(editor.getByLabel('Reps', { exact: true })).toBeEmpty();
  await editor.getByLabel('Reps', { exact: true }).fill('14');
  await editor.getByLabel('Rest (s)').fill('0');
  await page.getByRole('button', { name: 'Save training day' }).click();
  const expected = [original[1], original[0], original[2], original[3], 'Ring Row'];

  const targets = page.locator('.plan-targets li');
  await expect(targets).toHaveCount(expected.length);
  await expect(targets.first()).toContainText(original[1]);
  await expect(targets.nth(1)).toContainText('4 × 6–10 reps · 90 s rest');
  await expect(targets.last()).toContainText('14 reps · 0 s rest');
  await startDay(page);
  await expect(dayExercisePicker(page).locator('option')).toHaveText(expected);
  await dayExercisePicker(page).selectOption({ label: 'Ring Row' });
  const workout = page.getByRole('region', { name: 'Ring Row', exact: true });
  await expect(workout.getByText('14 reps · 0 s rest')).toBeVisible();
  await expect(workout.getByLabel('Reps', { exact: true })).toBeEmpty();
  await showHistory(page);
  await expect(page.getByText('No workouts yet.')).toBeVisible();
  await finishDay(page);
  await goToDays(page);
  await expect(day.locator('option:checked')).toHaveText('My Thursday');
  await expect(page.getByText('Training day pending')).toBeVisible();

  await page.reload();
  await signIn(page, account);
  await goToDays(page);
  await showPlan(page);
  await expect(plan).toHaveAttribute('value', 'bb-upper-lower');
  await date.fill('2026-03-26');
  await startDay(page);
  await expect(dayExercisePicker(page).locator('option')).toHaveText(expected);
  await finishDay(page);
  await goToDays(page);
  await expect(targets.nth(1)).toContainText('4 × 6–10 reps · 90 s rest');
  await date.fill('2026-03-25');
  await expect(day.locator('option:checked')).toHaveText('Rest day');
  await expect(dayExercisePicker(page)).toHaveCount(0);
  await home(page);
  await page.getByRole('button', { name: 'Preview workout' }).click();
  await expect(page.locator('.workout-hero')).toContainText('My Thursday');
  await expect(targets.nth(1)).toContainText('4 × 6–10 reps · 90 s rest');
  await goToDays(page);
  await expect(date).toHaveValue('2026-03-25');
  await showPlan(page);
  await day.selectOption('gym-upper-a');
  await startDay(page);
  await expect(dayExercisePicker(page).locator('option').first()).toHaveText('Flat Barbell Bench Press');
  await page.context().setOffline(false);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();

  const peer = await browser.newContext();
  try {
    const other = await peer.newPage();
    await signIn(other, account);
    await goToDays(other);
    await expect(other.getByLabel('Select training day').locator('option:checked')).toHaveText('My Thursday');
    await startDay(other);
    await expect(dayExercisePicker(other).locator('option')).toHaveText(expected);
    await finishDay(other);
    await goToDays(other);
    await expect(other.locator('.plan-targets li').last()).toContainText('14 reps · 0 s rest');
    await showPlan(other);
    await choosePlan(other, 'bb-upper-lower');
    await other.getByLabel('Training date', { exact: true }).fill('2026-04-02');
    await expect(other.getByLabel('Select training day').locator('option:checked')).toHaveText('My Thursday');
    await editDay(other);
    const synced = other.getByRole('group', { name: 'Exercise targets' });
    await synced.getByLabel('Targets for').selectOption({ label: original[0] });
    await expect(synced.getByLabel('Sets', { exact: true })).toHaveValue('4');
    await expect(synced.getByLabel('Reps', { exact: true })).toHaveValue('6–10');
    await expect(synced.getByLabel('Rest (s)')).toHaveValue('90');
    await other.getByRole('button', { name: 'Delete day' }).click();
    await other.getByRole('button', { name: 'Confirm deletion' }).click();
    await startDay(other);
    await expect(dayExercisePicker(other).locator('option')).toHaveText(original);
  } finally { await peer.close(); }
});

test('a full training day with targets on all 100 exercises fits encrypted sync', async ({ page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToDays(page);
  await page.getByRole('button', { name: 'New training day' }).click();
  await page.getByLabel('Training day name').fill('Full exercise day');
  const values = await page.locator('.muscle-tile').evaluateAll(tiles => tiles.map(tile => (tile as HTMLButtonElement).value));
  let selected = 0;
  for (const value of values) {
    await page.locator('.muscle-tile[value="' + value + '"]').click();
    for (const checkbox of await page.locator('.exercise-browser').getByRole('checkbox').all()) {
      await checkbox.check();
      if (++selected === 100) break;
    }
    if (selected === 100) break;
    await page.getByRole('button', { name: 'All groups' }).click();
  }
  const editor = page.getByRole('group', { name: 'Exercise targets' });
  const exercises = editor.getByLabel('Targets for');
  await expect(exercises.locator('option')).toHaveCount(100);
  for (let index = 0; index < selected; index++) {
    await exercises.selectOption({ index });
    await editor.getByLabel('Sets', { exact: true }).fill('30');
    await editor.getByLabel('Reps', { exact: true }).fill('900–1000');
    await editor.getByLabel('Rest (s)').fill('120');
  }
  const upload = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/training-days/changes'));
  await page.getByRole('button', { name: 'Save training day' }).click();
  expect((await upload).postDataJSON().cipher.length).toBeGreaterThan(8192);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await page.reload();
  await signIn(page, account);
  await goToDays(page);
  await expect(page.locator('.plan-targets li').filter({ hasText: '30 × 900–1000 reps · 2 min rest' })).toHaveCount(100);
});
