import { expect, test, type Page } from '@playwright/test';
import { button, choosePlan, goToDays, home, settled, startDay } from './day-ui';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const tour = (page: Page) => page.getByRole('region', { name: 'OpenFit tutorial' });
const step = (page: Page, number: number) => expect(tour(page)).toContainText('Step ' + number + ' of 7');
const tap = (page: Page, name: string) => button(page, name).click({ timeout: 5000 });

async function practise(page: Page) {
  await tap(page, 'Take a quick tour');
  await step(page, 1);
  await tap(page, 'Train without a plan');
  await step(page, 2);
  await tap(page, 'Chest');
  await step(page, 3);
  await tap(page, 'Flat Barbell Bench Press');
  await step(page, 4);
}

async function finish(page: Page) {
  await tap(page, 'Finish exercise');
  await step(page, 6);
  await tap(page, 'Finish workout');
  await step(page, 7);
  await tap(page, 'Finish tour');
  await expect(tour(page)).toContainText('You’re ready to train!');
}

test('a first run can complete all seven steps offline without writing to the vault', async ({ context, page }, info) => {
  await page.goto('/');
  await expect(tour(page)).toContainText('No account needed.');
  await context.setOffline(true);
  await page.screenshot({ path: info.outputPath('welcome.png'), animations: 'disabled' });
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'vaults') document.documentElement.dataset.saved = 'true';
      return put.apply(this, args);
    };
  });
  await practise(page);
  const weight = page.getByLabel('Weight in kg');
  const reps = page.getByLabel('Reps', { exact: true });
  await expect(weight).toHaveValue('60');
  await expect(reps).toHaveValue('8');
  await page.screenshot({ path: info.outputPath('practice.png'), animations: 'disabled' });
  await weight.fill('52,5');
  await reps.fill('0');
  await tap(page, 'Log set');
  await expect(tour(page).getByRole('alert')).toBeVisible();
  await reps.fill('10');
  await reps.press('Enter');
  await step(page, 5);
  await expect(tour(page).getByRole('listitem')).toHaveText(/52.5 kg.*10 reps/);
  await reps.fill('6');
  await tap(page, 'Log set');
  await expect(button(page, 'Log set')).toHaveCount(0);
  await tap(page, 'Finish exercise');
  await step(page, 6);
  await tap(page, 'Finish workout');
  await step(page, 7);
  await expect(tour(page).getByRole('listitem')).toHaveText([/52.5 kg.*10 reps/, /52.5 kg.*6 reps/]);
  await tap(page, 'Finish tour');
  await expect(tour(page)).toContainText('Your practice workout wasn’t saved.');
  await page.screenshot({ path: info.outputPath('ready.png'), animations: 'disabled' });
  await tap(page, 'Train without a plan');
  await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-saved');
  await context.setOffline(false);
  await page.reload();
  await expect(button(page, 'Train without a plan')).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Workout history' })).toHaveCount(0);
});

test('can skip, replay, go back and resume a sample plan without applying it', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await tap(page, 'Skip for now');
  await page.reload();
  await expect(button(page, 'Train without a plan')).toBeVisible();
  await tap(page, 'Settings');
  await tap(page, 'Dark mode');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await tap(page, 'Replay tutorial');
  await tap(page, 'Take a quick tour');
  await tap(page, 'Choose a plan');
  await tap(page, 'Lower Body A');
  await tap(page, 'Back');
  await tap(page, 'Upper Body A');
  await tap(page, 'Flat Barbell Bench Press');
  await expect(page.getByLabel('Weight in lb')).toHaveValue('135');
  await page.getByLabel('Weight in lb').fill('126.25');
  await page.reload();
  await step(page, 4);
  await expect(page.getByLabel('Weight in lb')).toHaveValue('135');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('small-dark.png'), animations: 'disabled' });
  await tap(page, 'Log set');
  await step(page, 5);
  await page.screenshot({ path: info.outputPath('second-set.png'), animations: 'disabled' });
  const tip = await tour(page).getByRole('complementary').boundingBox();
  const nav = await page.getByRole('navigation').boundingBox();
  expect(tip!.y + tip!.height).toBeLessThan(nav!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await finish(page);
  await tap(page, 'Choose a plan');
  await expect(page.getByRole('dialog', { name: 'Training plans' })).toBeVisible();
  await tap(page, 'Close plans');
  await expect(page.getByLabel('Starting template')).toHaveText('My training days');
  await home(page);
  await expect(button(page, 'Train without a plan')).toBeVisible();
});

test('replay and skip preserve a real workout, its set and unfinished input', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Skip for now');
  await tap(page, 'Train without a plan');
  await page.getByRole('searchbox').fill('ring row');
  await tap(page, 'Ring Row');
  await page.getByLabel('Weight in kg').fill('12');
  await page.getByLabel('Reps', { exact: true }).fill('15');
  await tap(page, 'Log set');
  await page.getByLabel('Weight in kg').fill('12,');
  await settled(page);
  await tap(page, 'Settings');
  await tap(page, 'Replay tutorial');
  await practise(page);
  await tap(page, 'Log set');
  await tap(page, 'Skip tour');
  await expect(button(page, 'Replay tutorial')).toBeVisible();
  await tap(page, 'Replay tutorial');
  await practise(page);
  await tap(page, 'Log set');
  await finish(page);
  await tap(page, 'Return to workout');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ring Row' })).toBeVisible();
  await expect(page.getByLabel('Weight in kg')).toHaveValue('12,');
  await expect(page.getByRole('list', { name: 'Logged sets' })).toContainText('12 kg × 15');
  await expect(tour(page)).toHaveCount(0);
});

test('a previous installation with no tutorial preference goes straight to Training', async ({ page }) => {
  await page.goto('/');
  await expect(tour(page)).toBeVisible();
  // The vault exists, but no choice or practice step has been stored.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await tap(page, 'Settings');
  await tap(page, 'Replay tutorial');
  await practise(page);
  await tap(page, 'Skip tour');
  await page.reload();
  await expect(button(page, 'Train without a plan')).toBeVisible();
});

test('first-use tips appear in context and stay dismissed on later visits', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-03-30T12:00:00'));
  await page.goto('/');
  await tap(page, 'Skip for now');
  const tip = page.getByRole('complementary', { name: 'Tip' });
  await tap(page, 'Progress');
  await tap(page, 'Calories');
  await expect(tip).toContainText('Set limit');
  await page.screenshot({ path: info.outputPath('calories-tip.png') });
  await home(page);
  await tap(page, 'Progress');
  await tap(page, 'Calories');
  await expect(tip).toHaveCount(0);
  await home(page);
  await tap(page, 'Settings');
  await expect(tip).toContainText('Export JSON');
  await tap(page, 'Dismiss tip');
  await goToDays(page);
  await choosePlan(page, 'bb-upper-lower');
  await expect(tip).toContainText('Hold and drag');
  await tap(page, 'Dismiss tip');
  await startDay(page);
  await page.getByLabel('Weight in kg').fill('60');
  await page.getByLabel('Reps', { exact: true }).fill('8');
  await tap(page, 'Log set');
  await expect(tip).toContainText('one-rep max');
  await tap(page, 'Dismiss tip');
  await tap(page, 'Use for this workout');
  await expect(tip).toContainText('suggested weight');
  await tap(page, 'Dismiss tip');
  await settled(page);
  await page.reload();
  await tap(page, 'Settings');
  await expect(button(page, 'Export JSON')).toBeVisible();
  await expect(tip).toHaveCount(0);
  await goToDays(page);
  await expect(page.getByRole('heading', { name: 'Your week' })).toBeVisible();
  await expect(tip).toHaveCount(0);
});
