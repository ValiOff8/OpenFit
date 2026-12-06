import { expect, test, type Page } from '@playwright/test';
import { openTraining, sealTraining } from '../client/src/crypto';
import { isTrainingRecord, type TrainingEntry } from '../client/src/training';
import { choosePlan, finishDay, goToDays, home, startDay } from './day-ui';

test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'Europe/Berlin' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const history = (page: Page) => page.getByRole('region', { name: 'Workout history' });
const records = (page: Page) => history(page).getByRole('button', { name: /View sets/ });
const detail = (page: Page) => page.getByRole('dialog', { name: 'Recorded workout' });
const warmup = (page: Page) => button(page, 'Warm-up');
async function startMonday(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-30T17:30:00+01:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-upper-lower');
  await startDay(page);
}
async function set(page: Page, kg: number, reps: number) {
  const editor = page.locator('.current-set');
  await editor.getByLabel('Weight in kg').fill(String(kg));
  await editor.getByLabel('Reps', { exact: true }).fill(String(reps));
  await expect(page.getByText(/saved on this device/)).toBeVisible();
}

test('old encrypted sets stay working sets and the largest marked entry fits the sync limit', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const id = crypto.randomUUID();
  const old: TrainingEntry = { kind: 'session', exerciseId: id, measuredAt: new Date().toISOString(),
    sets: [{ grams: 500000, reps: 1000 }] };
  const full: TrainingEntry = { ...old, workout: { id, name: '\u0001'.repeat(64), position: 99 },
    sets: Array.from({ length: 30 }, () => ({ ...old.sets[0], warmup: true })) };
  for (const entry of [old, full]) {
    const cipher = await sealTraining(key, 'device', id, entry);
    expect(cipher.split('.')[2].length).toBeLessThanOrEqual(2048);
    expect(await openTraining(key, 'device', id, cipher)).toEqual(entry);
  }
  expect(isTrainingRecord({ ...full, sets: [{ ...full.sets[0], warmup: 'true' }] })).toBe(false);
});

test('completion stays on its date after navigation and restart, even with two identical timestamps', async ({ page }, info) => {
  await startMonday(page);
  await set(page, 70, 8);
  await button(page, 'Next exercise').click();
  await set(page, 50, 12);
  await finishDay(page);
  const workouts = records(page);
  await expect(workouts).toHaveText(/Workout complete.*17:30.*Upper Body A.*2 sets/);
  await goToDays(page);
  await page.getByLabel('Training date').fill('2026-12-01');
  await home(page);
  await expect(page.getByRole('heading', { name: 'Lower Body A' })).toBeVisible();
  await expect(history(page)).toHaveCount(0);
  await page.reload();
  await expect(workouts).toHaveCount(1);
  await startDay(page);
  await set(page, 80, 5);
  await finishDay(page);
  await page.reload();
  await expect(workouts).toHaveCount(2);
  await page.screenshot({ path: info.outputPath('completed.png') });
  await workouts.filter({ hasText: '2 sets' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/70 kg.*8 reps/, /50 kg.*12 reps/]);
  await button(page, 'Add or edit sets').click();
  await button(page, 'Workout options').click();
  await button(page, 'Log past entry').click();
  await page.getByLabel('Workout date and time').fill('2026-11-29T09:00');
  await expect(page.locator('.workout-name time')).toContainText('29 Nov 2026, 09:00');
  await finishDay(page);
  await expect(workouts).toHaveText(/09:00.*2 sets/);
  await page.reload();
  await expect(workouts).toHaveText(/17:30.*1 set/);
  await button(page, 'Progress').click();
  await button(page, 'Overall').click();
  await expect(workouts).toHaveCount(2);
  await workouts.filter({ hasText: '1 set' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/80 kg.*5 reps/]);
});

test('warm-ups survive restart and edits without meeting targets or influencing progress and suggestions', async ({ page }, info) => {
  await startMonday(page);
  await warmup(page).click();
  await page.locator('.current-set').getByLabel('Weight in kg').fill('20');
  await expect(page.getByText('Complete sets save automatically.')).toBeVisible();
  await page.reload();
  await expect(warmup(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.current-set').getByLabel('Weight in kg')).toHaveValue('20');
  await set(page, 20, 10);
  await page.screenshot({ path: info.outputPath('warmup.png') });
  await expect(page.locator('.exercise-meter .recorded')).toHaveCount(0);
  for (const i of [1, 2, 3]) {
    await button(page, 'Next set').click();
    await expect(warmup(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.result-heading')).toContainText('Set ' + i + ' of 3');
    await set(page, 70, 5);
  }
  await expect(button(page, 'Add another set')).toBeVisible();
  await finishDay(page);
  await records(page).click();
  await expect(detail(page)).toContainText('3 working sets · 1 warm-up');
  await expect(detail(page).getByRole('listitem').first()).toContainText('Warm-up 1');
  await page.screenshot({ path: info.outputPath('details.png') });
  await detail(page).getByRole('button', { name: 'Close' }).click();
  await page.clock.setFixedTime(new Date('2026-12-07T17:00:00+01:00'));
  await page.reload();
  await expect(page.locator('.workout-list li').first()).toContainText('Manual');
  await button(page, 'Progress').click();
  await button(page, 'Overall').click();
  const chart = page.getByRole('region', { name: 'All exercises' });
  await expect(chart.locator('.chart-totals strong')).toHaveText(['1,050 kg', '15', '3']);
  await expect(chart).toContainText('1 warm-up excluded');
  await button(page, 'By exercise').click();
  await button(page, 'Edit workout').click();
  await expect(page.getByRole('checkbox', { name: 'Warm-up' }).first()).toBeChecked();
  await page.getByRole('checkbox', { name: 'Warm-up' }).nth(1).check();
  await page.getByLabel('Reps', { exact: true }).nth(3).fill('8');
  await button(page, 'Save workout').click();
  await button(page, 'Overall').click();
  await expect(records(page)).toHaveText(/Upper Body A.*2 working sets · 2 warm-ups/);
  await expect(chart.locator('.chart-totals strong')).toHaveText(['910 kg', '13', '2']);
  await startDay(page);
  await warmup(page).click();
  await set(page, 25, 10);
  await button(page, 'Next set').click();
  await expect(button(page, 'Use 70 kg · Last match')).toBeVisible();
  await expect(page.getByRole('button', { name: /Previous set/ })).toHaveCount(0);
});

test('failed finish keeps the draft, and only warm-ups never count as a working day', async ({ page }) => {
  await startMonday(page);
  await warmup(page).click();
  await set(page, 30, 10);
  await button(page, 'Finish').click();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      IDBObjectStore.prototype.put = put;
      const result = put.apply(this, args);
      this.transaction.abort();
      return result;
    };
  });
  await button(page, 'Finish workout').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(warmup(page)).toHaveAttribute('aria-pressed', 'true');
  await finishDay(page);
  await expect(records(page)).toHaveText(/0 working sets · 1 warm-up/);
  await button(page, 'Progress').click();
  await button(page, 'Overall').click();
  await expect(page.getByText('Log a working set to see your progress.')).toBeVisible();
  await expect(page.getByText(/1 warm-up excluded/)).toBeVisible();
});
