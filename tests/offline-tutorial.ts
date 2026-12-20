import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { button, choosePlan, goToDays, home, settled, startDay } from './day-ui';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const tour = (page: Page) => page.getByRole('region', { name: 'OpenFit tutorial' });
const tap = (page: Page, name: string) => button(page, name).click({ timeout: 5000 });
const day = (page: Page, name: string) => tour(page).locator('.row').filter({ hasText: name }).first();

async function selectSplit(page: Page) {
  await tap(page, '4 days a week');
  await tap(page, 'Gym');
  await tap(page, 'Upper / Lower Split');
}

async function startPractice(page: Page) {
  await selectSplit(page);
  await tap(page, 'Looks good');
  await tap(page, 'Start practice');
}

async function finishPractice(page: Page) {
  await tap(page, 'Finish exercise');
  await tour(page).locator('.routine button').click();
  await tap(page, 'Log set');
  await tap(page, 'Log set');
  await tap(page, 'Finish exercise');
  await tap(page, 'Finish workout');
  await expect(tour(page)).toContainText('2 exercises · 4 sets');
}

async function backup(page: Page) {
  const downloaded = page.waitForEvent('download');
  await tap(page, 'Export JSON');
  return JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
}

test('a first run can practise four sets offline, switch once and save the edited schedule only', async ({ context, page }, info) => {
  await page.goto('/');
  await expect(tour(page)).toContainText('No account needed.');
  await context.setOffline(true);
  await page.screenshot({ path: info.outputPath('welcome.png'), animations: 'disabled' });
  await tap(page, '4 days a week');
  await tap(page, 'Gym');
  await expect(tour(page).locator('button.option')).toHaveCount(3);
  await page.screenshot({ path: info.outputPath('plans.png'), animations: 'disabled' });
  await tap(page, 'Upper / Lower Split');
  await day(page, 'Monday').getByRole('button').click();
  await page.screenshot({ path: info.outputPath('draft.png'), animations: 'disabled' });
  await tap(page, 'Edit day');
  await page.getByLabel('Training day name').fill('Upper A · Chest');
  await page.getByLabel('Sets for Flat Barbell Bench Press').fill('5');
  await tap(page, 'Save day');
  await tap(page, 'Looks good');
  await tap(page, 'Start practice');
  const weight = page.getByLabel('Weight in kg');
  const reps = page.getByLabel('Reps', { exact: true });
  await expect(weight).toHaveValue('60');
  await page.screenshot({ path: info.outputPath('practice.png'), animations: 'disabled' });
  await weight.fill('52,5');
  await reps.fill('0');
  await tap(page, 'Log set');
  await expect(tour(page).getByRole('alert')).toBeVisible();
  await reps.fill('10');
  await reps.press('Enter');
  await expect(tour(page).getByRole('timer')).toBeVisible();
  await expect(weight).toHaveValue('52.5');
  await reps.fill('6');
  await tap(page, 'Log set');
  await finishPractice(page);
  await expect(tour(page).getByRole('list', { name: 'Practice sets for Flat Barbell Bench Press' }).getByRole('listitem'))
    .toHaveText([/52.5 kg.*10 reps/, /52.5 kg.*6 reps/]);
  await page.screenshot({ path: info.outputPath('summary.png'), animations: 'disabled' });
  await tap(page, 'Try changing days');
  await tour(page).getByRole('button', { name: /Lower Body A/ }).click();
  await expect(tour(page)).toContainText('order of your plan is unchanged');
  await tap(page, 'Next');
  await expect(day(page, 'Monday')).toContainText('Upper A · Chest');
  await tap(page, 'Move day');
  await tap(page, 'Wednesday · Rest day');
  await expect(day(page, 'Wednesday')).toContainText('Upper A · Chest');
  await page.screenshot({ path: info.outputPath('move.png'), animations: 'disabled' });
  await tap(page, 'Undo');
  await tap(page, 'Review my plan');
  await expect(day(page, 'Monday')).toContainText('Upper A · Chest');
  await page.screenshot({ path: info.outputPath('ready.png'), animations: 'disabled' });
  await tap(page, 'Save my plan');
  await expect(tour(page)).toHaveCount(0);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Training days' })).toContainText('Upper A · Chest');
  await expect(page.getByRole('region', { name: 'Workout history' })).toHaveCount(0);
  await tap(page, 'Settings');
  const file = await backup(page);
  expect(file.trainingPlans.preferences.activeId).toBe('bb-upper-lower');
  expect(file.trainingEntries).toEqual([]);
  expect(file.workouts).toEqual([]);
  expect(JSON.stringify(file)).not.toContain('tutorialCipher');
  await goToDays(page);
  await expect(page.locator('.weekday').first()).toContainText('Upper A · Chest');
  await expect(page.locator('.weekday').first().locator('tbody tr').first()).toContainText('5 ×');
});

test('one-day custom plan survives pause, a partial edit and a failed final save', async ({ page }, info) => {
  await page.goto('/');
  await tap(page, '1 day a week');
  await tap(page, 'Home');
  await expect(tour(page)).toContainText('No template has exactly 1 day');
  await tap(page, 'Create my own plan');
  await expect(button(page, 'Looks good')).toBeDisabled();
  await day(page, 'Thursday').getByRole('button').click();
  await page.getByLabel('Training day name').fill('Thursday strength');
  await tap(page, '＋ Add exercise');
  await tap(page, 'New exercise');
  await page.getByLabel('Exercise name').fill('Resistance band press');
  await tap(page, 'Save exercise');
  await page.getByLabel('Reps for Resistance band press').fill('8–12');
  await tap(page, 'Pause');
  await expect(button(page, 'Resume tutorial')).toBeVisible();
  await tap(page, 'Settings');
  const file = await backup(page);
  expect(file.trainingPlans.schedule).toBeNull();
  expect(JSON.stringify(file)).not.toContain('Resistance band press');
  await page.reload();
  await tap(page, 'Resume tutorial');
  await expect(page.getByLabel('Reps for Resistance band press')).toHaveValue('8–12');
  await page.screenshot({ path: info.outputPath('custom.png'), animations: 'disabled' });
  await tap(page, 'Save day');
  await day(page, 'Thursday').getByRole('button').click();
  await tap(page, 'Duplicate day');
  await tap(page, 'Saturday · Rest day');
  await expect(day(page, 'Saturday')).toContainText('Thursday strength');
  await tap(page, 'Undo');
  await tap(page, 'Looks good');
  await expect(tour(page)).toContainText('Resistance band press');
  await expect(tour(page)).toContainText('Sample exercise');
  await tap(page, 'Skip practice');
  await expect(tour(page)).not.toContainText('practice workout wasn’t saved');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const result = put.apply(this, args);
      if (this.name === 'days') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return result;
    };
  });
  await tap(page, 'Save my plan');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Save my plan')).toBeVisible();
  await tap(page, 'Save my plan');
  await expect(tour(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Training days' }).getByRole('button')).toHaveCount(1);
  await startDay(page);
  await expect(page.getByRole('heading', { name: 'Resistance band press' })).toBeVisible();
});

test('edit on review, browse all plans, replace the draft or continue without one', async ({ page }) => {
  await page.goto('/');
  await tap(page, '7 days a week');
  await tap(page, 'Both');
  await tap(page, 'View all plans');
  await expect(tour(page).locator('button.option')).toHaveCount(12);
  await tap(page, 'Full Body A/B');
  await expect(tour(page).locator('.row')).toHaveCount(14);
  await tap(page, 'Looks good');
  await tap(page, 'Skip practice');
  await tap(page, 'Edit my plan');
  await day(page, 'Week 2 · Monday').getByRole('button').click();
  await tap(page, 'Edit day');
  await tour(page).getByRole('button', { name: /^Replace / }).first().click();
  await page.getByRole('searchbox').fill('ring row');
  await tap(page, 'Ring Row');
  await tap(page, 'Save day');
  await tap(page, 'Looks good');
  await tap(page, 'Choose another plan');
  await tap(page, 'Create my own plan');
  await tap(page, 'Keep draft');
  await tap(page, 'Continue with Full Body A/B');
  await day(page, 'Week 2 · Monday').getByRole('button').click();
  await expect(tour(page)).toContainText('Ring Row');
  await tap(page, 'Choose another plan');
  await tap(page, 'View all plans');
  await tap(page, 'Three Days On, One Day Off');
  await tap(page, 'Start new draft');
  await expect(tour(page).locator('.row')).toHaveCount(8);
  await tap(page, 'Looks good');
  await tap(page, 'Skip practice');
  await tap(page, 'Continue without a plan');
  await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toBeVisible();
  await page.reload();
  await expect(button(page, 'Train without a plan')).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
});

test('each scheduled template can start practice and resume with the original cycle intact', async ({ page }) => {
  await page.goto('/');
  await tap(page, "I'm not sure yet");
  await tap(page, 'Both');
  await tap(page, 'View all plans');
  const plans = await tour(page).locator('button.option strong').allTextContents();
  expect(plans).toHaveLength(12);
  for (const [i, name] of plans.entries()) {
    if (i) {
      await tap(page, 'Choose another plan');
      await tap(page, 'View all plans');
    }
    await tap(page, name);
    if (i) await tap(page, 'Start new draft');
    const cycle = await tour(page).locator('.row').allTextContents();
    await tap(page, 'Looks good');
    await expect(tour(page).locator('.routine strong')).toHaveCount(2);
    await tap(page, 'Start practice');
    await tap(page, 'Log set');
    await expect(tour(page)).toContainText('Between sets');
    await page.reload();
    await expect(tour(page)).toContainText('Between sets');
    await tap(page, 'Skip practice');
    await expect(tour(page).getByRole('heading', { name, exact: true })).toBeVisible();
    await tap(page, 'Edit my plan');
    await expect(tour(page).locator('.row')).toHaveText(cycle);
  }
});

test('restore only sample inputs, keep imperial units and protect an existing plan on replay', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await tap(page, 'Skip for now');
  await goToDays(page);
  await choosePlan(page, 'bb-full-body');
  await tap(page, 'Settings');
  await tap(page, 'Dark mode');
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await tap(page, 'Replay tutorial');
  await startPractice(page);
  await expect(page.getByLabel('Weight in lb')).toHaveValue('135');
  await page.getByLabel('Weight in lb').fill('126.25');
  await tap(page, 'Log set');
  await expect(tour(page)).toContainText('Between sets');
  await page.reload();
  await expect(page.getByLabel('Weight in lb')).toHaveValue('135');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('small-dark.png'), animations: 'disabled' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await tap(page, 'Skip practice');
  await tap(page, 'Save my plan');
  await tap(page, 'Cancel');
  await tap(page, 'Skip tour');
  await tap(page, 'Discard draft');
  await page.reload();
  await goToDays(page);
  await expect(page.getByLabel('Starting template')).toHaveText('Full Body A/B');
});

test('replay with an active workout preserves its real set and unfinished input', async ({ page }) => {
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
  await startPractice(page);
  await tap(page, 'Log set');
  await tap(page, 'Skip practice');
  await expect(button(page, 'Save my plan')).toHaveCount(0);
  await tap(page, 'Return to workout');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ring Row' })).toBeVisible();
  await expect(page.getByLabel('Weight in kg')).toHaveValue('12,');
  await expect(page.getByRole('list', { name: 'Logged sets' })).toContainText('12 kg × 15');
  await expect(tour(page)).toHaveCount(0);
});

test('a previous installation can use the free practice route and skip the tour', async ({ page }) => {
  await page.goto('/');
  await expect(tour(page)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
  await expect(tour(page)).toHaveCount(0);
  await tap(page, 'Settings');
  await tap(page, 'Replay tutorial');
  await tap(page, "I'm not sure yet");
  await tap(page, 'Home');
  await expect(tour(page).locator('button.option').first()).toHaveAccessibleName('Full Body Strength at Home');
  await tap(page, 'Train without a plan');
  await tap(page, 'Start practice');
  await expect(page.getByLabel('Weight in kg')).toHaveValue('0');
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
  await expect(tip).toContainText('Log your weight');
  await tap(page, 'Dismiss tip');
  await page.locator('.subnav').getByRole('button', { name: 'Training' }).click();
  await expect(tip).toContainText('Overall');
  await tap(page, 'Dismiss tip');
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
