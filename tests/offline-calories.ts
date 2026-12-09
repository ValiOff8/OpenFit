import { expect, test, type Page } from '@playwright/test';
import { button } from './day-ui';

test.use({ locale: 'en-GB', timezoneId: 'Europe/Berlin', viewport: { width: 360, height: 800 } });

async function tracker(page: Page) {
  await button(page, 'Progress').click();
  await button(page, 'Calories').click();
}

async function log(page: Page, amount: string, group: string, comment = '') {
  await page.getByLabel('Calories eaten').fill(amount);
  await page.getByLabel('Comment').fill(comment);
  await page.locator('.calorie-groups label').filter({ hasText: group }).click();
  await button(page, 'Log entry').click();
  await expect(page.getByLabel('Calories eaten')).toBeEmpty();
}

test('logs calories offline, reuses groups and keeps the daily limit across a restart', async ({ context, page }, info) => {
  await page.goto('/');
  await tracker(page);
  await expect(button(page, 'Set limit')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(7);
  await context.setOffline(true);
  await log(page, '180', 'Snack');
  await page.getByLabel('Calories eaten').fill('350');
  await page.getByLabel('Comment').fill('Yoghurt with berries');
  await button(page, 'Set limit').click();
  await expect(page.getByLabel('Start hour')).toHaveValue('0');
  await expect(page.getByLabel('Start minute')).toHaveValue('0');
  await page.getByLabel('Daily calorie limit').fill('2200');
  await page.screenshot({ path: info.outputPath('calorie-settings.png'), fullPage: true });
  await button(page, 'Save settings').click();
  const balance = page.getByRole('region', { name: 'Daily calorie balance' });
  await expect(balance).toContainText('2,020 kcal');
  await expect(page.getByLabel('Calories eaten')).toHaveValue('350');
  await button(page, 'New group').click();
  await page.getByLabel('Group name').fill('Post-workout');
  await button(page, 'Create').click();
  await expect(page.getByRole('radio', { name: 'Post-workout' })).toBeChecked();
  await button(page, 'Log entry').click();
  await expect(balance).toContainText('1,670 kcal');
  await button(page, 'New group').click();
  await page.getByLabel('Group name').fill('  post-WORKOUT  ');
  await page.getByLabel('Group name').press('Enter');
  await expect(page.getByRole('radio')).toHaveCount(8);
  await expect(page.getByRole('radio', { name: 'Post-workout' })).toBeChecked();
  await context.setOffline(false);
  await page.reload();
  await tracker(page);
  await expect(balance).toContainText('2,200 kcal');
  await expect(balance).toContainText('530 kcal logged');
  await expect(page.getByRole('radio', { name: 'Post-workout' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('calorie-tracker.png'), fullPage: true });
  await page.getByText('Logged entries (2)').click();
  await expect(page.locator('.calorie-history li').first()).toContainText('Yoghurt with berries');
  await expect(page.locator('.calorie-history li').first()).toContainText('350 kcal');
  await log(page, '1800', 'Dinner');
  await expect(balance.getByRole('definition').last()).toHaveText('0 kcal');
  await expect(balance).toContainText('130 kcal over limit');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('reassigns entries when the cutoff changes and starts a fresh total exactly at 05:00', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-09T22:29:00+01:00') });
  await page.clock.pauseAt(new Date('2026-12-09T22:30:00+01:00'));
  await page.goto('/');
  await tracker(page);
  await log(page, '700', 'Dinner');
  await page.clock.fastForward((6 * 60 + 29) * 60_000);
  const balance = page.getByRole('region', { name: 'Daily calorie balance' });
  const logged = balance.locator('.calorie-caption strong');
  await expect(logged).toHaveText('0');
  await log(page, '180', 'Snack');
  await button(page, 'Settings').click();
  await page.getByLabel('Start hour').selectOption('5');
  await expect(page.locator('.calorie-window')).toContainText(/Wed.*9 Dec, 05:00/);
  await expect(page.locator('.calorie-window')).toContainText(/Thu.*10 Dec, 04:59/);
  await button(page, 'Save settings').click();
  await expect(page.locator('.calorie-heading')).toContainText(/Wed.*9 Dec/);
  await expect(logged).toHaveText('880');
  await page.getByText('Logged entries (2)').click();
  await expect(page.locator('.calorie-history li').first()).toContainText(/Thu.*10 Dec, 04:59/);
  await page.clock.fastForward(59_999);
  await expect(logged).toHaveText('880');
  await page.clock.fastForward(1);
  await expect(page.locator('.calorie-heading')).toContainText(/Thu.*10 Dec/);
  await expect(logged).toHaveText('0');
  await log(page, '450', 'Breakfast');
  await button(page, 'Settings').click();
  await page.getByLabel('Start minute').selectOption('1');
  await button(page, 'Back to calories').click();
  await expect(balance).toContainText('05:00–04:59');
  await expect(balance).toContainText('450 kcal logged');
});

for (const [season, start, hours] of [
  ['spring', '2026-03-28T05:00:00+01:00', 23],
  ['autumn', '2026-10-24T05:00:00+02:00', 25],
] as const) {
  test('keeps the local cutoff across the ' + season + ' clock change', async ({ page }) => {
    const at = new Date(start);
    await page.clock.install({ time: new Date(at.getTime() - 60_000) });
    await page.clock.pauseAt(at);
    await page.goto('/');
    await button(page, 'Settings').click();
    await page.getByLabel('Start hour').selectOption('5');
    await button(page, 'Save settings').click();
    await expect(page.getByText('Calorie settings saved.')).toBeVisible();
    await tracker(page);
    await log(page, '100', 'Breakfast');
    const logged = page.locator('.calorie-caption strong');
    await page.clock.fastForward(hours * 3_600_000 - 1);
    await expect(logged).toHaveText('100');
    await page.clock.fastForward(1);
    await expect(logged).toHaveText('0');
  });
}
