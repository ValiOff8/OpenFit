import { expect, test } from '@playwright/test';
import { trainingSeries } from '../client/src/progress';
import type { TrainingEntry } from '../client/src/training';
import { addExercise, addTraining, history, progress, saveTraining, setFields, trainingChart } from './training-ui';
import { deleteWeight, goToWeight, row, save } from './weight-ui';

test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'Europe/Berlin' });

test('body weight history drives the BMI marker, legend and trend offline', async ({ context, page }, info) => {
  await page.goto('/');
  await goToWeight(page);
  const views = page.getByRole('group', { name: 'Progress', exact: true });
  await expect(views.getByRole('button')).toHaveText(['Bodyweight', 'Training', 'Calories']);
  const log = page.getByRole('region', { name: 'Log body weight' });
  await expect(log.getByLabel('Weight in kg')).toBeVisible();
  await context.setOffline(true);
  await save(page, '100', '2026-11-02T08:00');
  const scale = page.getByRole('region', { name: 'Body mass index' });
  const marker = scale.locator('.bmi-marker');
  const ranges = scale.getByText('Adult BMI ranges');
  await expect(marker).toHaveCount(0);
  await expect(scale.getByText('Normal', { exact: true })).toBeHidden();
  await scale.getByRole('button', { name: /Add height/ }).click();
  const height = page.getByLabel('Height in cm');
  await expect(height).toHaveAccessibleDescription(/stored only on this device and is never uploaded/);
  await height.fill('0');
  await page.getByRole('button', { name: 'Save height' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a height');
  await height.fill('200');
  await page.getByRole('button', { name: 'Save height' }).click();
  await expect(page.getByText('Height saved.')).toBeVisible();
  await goToWeight(page);
  await save(page, '76', '2026-11-01T08:00');
  await expect(scale.getByText('25.0', { exact: false })).toContainText('Overweight');
  await ranges.click();
  await expect(scale.locator('dt')).toHaveText(['Underweight', 'Normal', 'Overweight', 'Obese', 'Extremely obese']);
  const markerBox = (await marker.boundingBox())!;
  const markerX = markerBox.x + markerBox.width / 2;
  expect(Math.abs(markerX - (await scale.locator('.bmi-band').nth(2).boundingBox())!.x)).toBeLessThan(1);
  await ranges.click();

  await page.getByRole('button', { name: 'BMI', exact: true }).click();
  const trend = page.getByRole('region', { name: 'BMI trend' });
  const range = trend.getByLabel('Date range', { exact: true });
  await range.selectOption('30');
  await trend.getByRole('button', { name: '7-day average' }).click();
  await trend.locator('canvas').press('ArrowLeft');
  await expect(trend.getByText('22.0 kg/m²', { exact: true })).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await trend.getByRole('button', { name: 'Export PNG' }).click();
  expect((await downloaded).suggestedFilename()).toBe('openfit-bmi-7-day-average-30-days.png');
  await trend.getByRole('button', { name: 'Weight', exact: true }).click();
  const weights = page.getByRole('region', { name: 'Weight trend' });
  await expect(weights.getByLabel('Date range', { exact: true })).toHaveValue('30');
  await expect(weights.getByText('88 kg', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('bodyweight.png'), fullPage: true });
  await log.getByLabel('Weight in kg').fill('82');
  await row(page, '100 kg').getByRole('button', { name: 'Edit', exact: true }).click();
  await save(page, '120', '2026-11-02T08:00');
  await expect(log.getByLabel('Weight in kg')).toHaveValue('82');
  await expect(scale).toContainText('30.0 · Obese');
  await deleteWeight(page, '120 kg');
  await expect(scale).toContainText('19.0 · Normal');
  await context.setOffline(false);
  await page.reload();
  await goToWeight(page);
  await expect(scale).toContainText('19.0 · Normal');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('height changes recalculate old measurements and clearing height preserves the weights', async ({ page }) => {
  await page.goto('/');
  await save(page, '80');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Settings').click();
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await button('Personal data').click();
  const height = page.getByLabel('Height in inches');
  await height.fill('50');
  await button('Save height').click();
  await expect(page.getByText('Height saved.')).toBeVisible();
  await goToWeight(page);
  const scale = page.getByRole('region', { name: 'Body mass index' });
  await expect(scale).toContainText('49.6 · Extremely obese');
  await button('BMI').click();
  const trend = page.getByRole('region', { name: 'BMI trend' });
  await trend.locator('canvas').press('ArrowLeft');
  await expect(trend.getByText('49.6 kg/m²', { exact: true })).toBeVisible();
  await button('Settings').click();
  await page.getByRole('radio', { name: 'Metric' }).check();
  await button('Personal data').click();
  const centimetres = page.getByLabel('Height in cm');
  await expect(centimetres).toHaveValue('127');
  await centimetres.fill('210');
  await button('Save height').click();
  await expect(page.getByText('Height saved.')).toBeVisible();
  await goToWeight(page);
  await expect(scale).toContainText('18.1 · Underweight');
  await button('Settings').click();
  await button('Personal data').click();
  await button('Remove height').click();
  await expect(centimetres).toBeEmpty();
  await page.reload();
  await goToWeight(page);
  await expect(scale.locator('.bmi-marker')).toHaveCount(0);
  await expect(row(page, '80 kg')).toBeVisible();
  await button('BMI').click();
  await expect(trend).toContainText('Add your height in Personal data');
  await expect(trend.locator('canvas')).toBeHidden();
});

test('daily totals count only local sets and flag a day with unsynced changes', () => {
  const local: TrainingEntry = { kind: 'session', measuredAt: '2026-10-04T10:00:00Z',
    exerciseId: 'squat', sets: [{ grams: 50000, reps: 8 }] };
  const row = { id: 'a', local, remote: local, previous: null, stamp: '1', pending: false, conflict: false };
  const [volume, reps, sets] = trainingSeries([
    row,
    { ...row, id: 'b', conflict: true, local: { ...local, sets: [{ grams: 60000, reps: 5 }] } },
    { ...row, id: 'c', pending: true, local: null, previous: local },
  ], 'day');
  expect(volume.points).toMatchObject([{ value: 700, pending: true }]);
  expect(reps.points).toMatchObject([{ value: 13, pending: true }]);
  expect(sets.points).toMatchObject([{ value: 2, pending: true }]);
});

test('overall progress totals all exercises by local day in the selected range', async ({ page }) => {
  await page.goto('/');
  await addExercise(page, 'Squat');
  await addTraining(page, '2026-10-03T23:45', [['50', '10']]);
  await addTraining(page, '2026-10-04T00:15', [['60', '10'], ['50', '8']]);
  await addTraining(page, '2026-11-02T10:00', [['65', '10'], ['55', '10']]);
  await addExercise(page, 'Row');
  await addTraining(page, '2026-10-04T18:00', [['20', '10']]);
  await addTraining(page, '2026-11-02T10:00', [['25', '12']]);
  await page.getByRole('button', { name: 'Overall' }).click();
  const chart = page.getByRole('region', { name: 'All exercises' });
  const volume = chart.getByRole('button', { name: /Volume/ });
  const reps = chart.getByRole('button', { name: /Reps/ });
  const sets = chart.getByRole('button', { name: /Sets/ });
  const point = chart.locator('.metric-value');
  await expect(chart).toContainText('3 training days');
  await expect(volume).toContainText('3,200 kg');
  await expect(reps).toContainText('70');
  await expect(sets).toContainText('7');
  await expect(point).toContainText('1,500 kg');
  await expect(chart.getByText('+1,000 kg', { exact: true })).toBeVisible();
  await expect(chart.getByText('Not synced yet')).toHaveCount(0);

  // 4 Oct through 2 Nov are 30 local calendar days, including the autumn clock change.
  await chart.getByLabel('Date range', { exact: true }).selectOption('30');
  await expect(chart).toContainText('2 training days');
  await expect(volume).toContainText('2,700 kg');
  await expect(reps).toContainText('60');
  await expect(sets).toContainText('6');
  await chart.locator('canvas').press('ArrowRight');
  await expect(point).toContainText('1,200 kg');
  await expect(point.locator('small')).toHaveText('4 Oct 2026');
  await expect(chart.getByText('+300 kg', { exact: true })).toBeVisible();
  await reps.click();
  await expect(point).toContainText('28 reps');
  await chart.locator('canvas').press('ArrowRight');
  await expect(point).toContainText('32 reps');
  await expect(chart.getByText('+4 reps', { exact: true })).toBeVisible();
  await sets.click();
  await expect(point).toContainText('3 sets');
  const downloaded = page.waitForEvent('download');
  await chart.getByRole('button', { name: 'Export PNG' }).click();
  expect((await downloaded).suggestedFilename()).toBe('openfit-all-exercises-daily-sets-30-days.png');

  await page.getByRole('button', { name: 'By exercise' }).click();
  await expect(page.getByLabel('Select exercise').locator('option:checked')).toHaveText('Row');
  await expect(trainingChart(page)).toContainText('25 kg');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Imperial' }).check();
  await progress(page);
  await page.getByRole('button', { name: 'Overall' }).click();
  await expect(volume).toContainText('7,054.792 lb');
  await expect(point).toContainText('3,306.934 lb');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('overall progress includes zero-weight sets and reflects edits and deletions', async ({ page }) => {
  await page.goto('/');
  const overall = page.getByRole('button', { name: 'Overall' });
  const byExercise = page.getByRole('button', { name: 'By exercise' });
  const chart = page.getByRole('region', { name: 'All exercises' });
  const empty = chart.getByText(/Log your first set/);
  await progress(page);
  await overall.click();
  await expect(empty).toBeVisible();
  await chart.getByRole('button', { name: /Go to training/ }).click();
  await addExercise(page, 'Pull-ups');
  await addTraining(page, '2026-11-05T11:30', [['0', '8']]);
  await overall.click();
  await expect(chart).toContainText('Totals for 1 training day');
  await expect(chart.getByRole('button', { name: /Volume/ })).toContainText('0 kg');
  await expect(chart.locator('.metric-value')).toContainText('8 reps');
  await expect(chart.getByText('First to last day')).toHaveCount(0);

  await byExercise.click();
  await history(page).getByRole('button', { name: 'Edit workout' }).click();
  await setFields(page, 1).getByLabel('Reps').fill('12');
  await saveTraining(page);
  await overall.click();
  await expect(chart.locator('.metric-value')).toContainText('12 reps');
  await byExercise.click();
  await history(page).getByRole('button', { name: 'Delete workout' }).click();
  await history(page).getByRole('button', { name: 'Confirm deletion' }).click();
  await overall.click();
  await expect(empty).toBeVisible();
  await expect(chart.locator('canvas')).toBeHidden();
});
