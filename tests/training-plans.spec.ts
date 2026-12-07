import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { startDay, home, finishDay, choosePlan, chooseExercise, workoutList, workoutNames, expandWeekday, goToDays, goToSavedDays, trainingDate } from './day-ui';
import { pull, register, signIn } from './weight-ui';

test('a scheduled day can be customized offline and reused after sync', async ({ browser, page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToDays(page);
  const template = page.getByLabel('Starting template', { exact: true });
  await template.click();
  await expect(page.locator('.plan-option:not([value=""])')).toHaveCount(15);
  await page.getByRole('button', { name: 'Close plans' }).click();
  await choosePlan(page, 'bb-upper-lower');
  await trainingDate(page, '2026-03-26');
  await startDay(page);
  const original = await (await workoutNames(page)).allTextContents();
  expect(original).toHaveLength(5);
  await expect(workoutList(page).getByText('3 × 8–12 reps', { exact: true }).first()).toBeVisible();
  await finishDay(page);
  await goToDays(page);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.context().setOffline(true);
  const thursday = await expandWeekday(page, 3);
  await thursday.getByRole('button', { name: 'Edit day for Thursday' }).click();
  await page.getByLabel('Training day name').fill('My Thursday');
  await page.getByLabel('Sets for ' + original[0]).fill('4');
  await page.getByLabel('Reps for ' + original[0]).fill('6-10');
  await page.getByRole('button', { name: 'Remove ' + original[4], exact: true }).click();
  const moveExercise = page.getByRole('button', { name: 'Move ' + original[1], exact: true });
  await moveExercise.press('Enter');
  await page.getByRole('dialog', { name: 'Move ' + original[1] + ' to' }).getByRole('button', { name: '1 · ' + original[0] }).press('Enter');
  await expect(moveExercise).toBeFocused();
  await page.getByRole('button', { name: /Add exercise/ }).click();
  await page.getByRole('searchbox').fill('ring row');
  await page.getByRole('button', { name: 'Ring Row', exact: true }).click();
  await page.getByLabel('Reps for Ring Row').fill('14');
  await page.getByRole('button', { name: 'Save day' }).click();
  const expected = [original[1], original[0], original[2], original[3], 'Ring Row'];
  await expect(thursday.locator('tbody td:first-child')).toHaveText(expected);
  await expect(thursday.locator('tbody tr').nth(1)).toContainText('4 × 6–10');
  await page.reload();
  await signIn(page, account);
  await goToDays(page);
  await trainingDate(page, '2026-03-26');
  await startDay(page);
  await expect(await workoutNames(page)).toHaveText(expected);
  await chooseExercise(page, 'Ring Row');
  await expect(page.getByRole('region', { name: 'Ring Row', exact: true })).toContainText('3 × 14 reps');
  await finishDay(page);
  await goToDays(page);
  await trainingDate(page, '2026-03-25');
  await home(page);
  await expect(page.locator('.rest-context')).toContainText('My Thursday');
  await page.context().setOffline(false);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();

  const peer = await browser.newContext();
  try {
    const other = await peer.newPage();
    await signIn(other, account);
    await goToDays(other);
    await expect(other.getByLabel('Starting template')).toHaveAttribute('value', 'bb-upper-lower');
    const remote = await expandWeekday(other, 3);
    await expect(remote.locator('.weekday-title')).toContainText('My Thursday');
    await expect(remote.locator('tbody td:first-child')).toHaveText(expected);
    await remote.getByRole('button', { name: 'Move Thursday' }).click();
    await other.getByRole('dialog', { name: 'Move Thursday to' }).getByRole('button', { name: 'Monday' }).click();
    await expect(other.getByText('Synced', { exact: true })).toBeVisible();
    await page.reload();
    await signIn(page, account);
    await goToDays(page);
    await expect(page.locator('.weekday-title strong').first()).toHaveText('My Thursday');
  } finally { await peer.close(); }
});

test('a concurrent template replacement keeps both schedules available for conflict resolution', async ({ page, browser }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  const peer = await browser.newContext();
  try {
    const other = await peer.newPage();
    await signIn(other, account);
    await goToDays(other);
    await expect(other.locator('.weekday-title strong').first()).toHaveText('Back');
    await peer.setOffline(true);
    await (await expandWeekday(other, 6)).getByRole('button', { name: 'Move Sunday' }).click();
    await other.getByRole('dialog', { name: 'Move Sunday to' }).getByRole('button', { name: 'Friday' }).click();
    await expect(other.locator('.weekday-title strong').last()).toHaveText('Arms');
    await choosePlan(page, 'bb-upper-lower');
    await expect(page.getByText('Synced', { exact: true })).toBeVisible();
    await peer.setOffline(false);
    const conflict = other.getByRole('region', { name: 'Weekly plan conflict' });
    await expect(conflict).toContainText('Upper / Lower Split');
    await expect(conflict).toContainText('Five-Day Body Part Split');
    await conflict.getByRole('button', { name: 'Keep local version' }).click();
    await expect(other.getByText('Synced', { exact: true })).toBeVisible();
    await pull(page);
    await expect(page.locator('.weekday-title strong')).toHaveText(['Back', 'Chest', 'Legs and Calves', 'Rest day', 'Rest day', 'Shoulders', 'Arms']);
    await expect((await expandWeekday(page, 5)).locator('tbody tr').first()).toContainText('Shoulder Press');
  } finally { await peer.close(); }
});

test('a full training day with targets on all 100 exercises fits encrypted sync', async ({ page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await goToSavedDays(page);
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
  }
  const upload = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/training-days/changes'));
  await page.getByRole('button', { name: 'Save training day' }).click();
  expect((await upload).postDataJSON().cipher.length).toBeGreaterThan(8192);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
  await page.reload();
  await signIn(page, account);
  await goToSavedDays(page);
  await expect(page.locator('.plan-targets li').filter({ hasText: '30 × 900–1000 reps' })).toHaveCount(100);
});
