import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { startDay, home, createDay, dayHistory, goToDays, showHistory } from './day-ui';
import { backdate } from './entry-date-ui';
import { progress, logPast, addExercise, addTraining, goToTraining, history, setFields, trainingChart } from './training-ui';
import { goToWeight, register, row, save, signIn } from './weight-ui';

const section = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const units = (page: Page, name: 'Metric' | 'Imperial') => page.getByRole('radio', { name, exact: true });

test('unit settings convert existing measurements, charts, and workout drafts', async ({ page }) => {
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account);
  await save(page, '80.001');
  await page.getByRole('button', { name: 'Log body weight', exact: true }).click();
  await page.getByLabel('Weight in kg', { exact: true }).fill('75.125');
  await page.keyboard.press('Escape');

  await goToTraining(page);
  await addExercise(page, 'Squat');
  await addTraining(page, '2026-03-22T13:00', [['60', '10']]);
  await goToDays(page);
  await createDay(page, 'Lower body', ['Squat']);

  await section(page, 'Settings').click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(units(page, 'Metric')).toBeChecked();
  await units(page, 'Imperial').check();

  await goToWeight(page);
  await page.getByRole('button', { name: 'Log body weight', exact: true }).click();
  const pounds = page.getByLabel('Weight in lb', { exact: true });
  await expect(pounds).toHaveValue('165.622');
  await page.keyboard.press('Escape');
  await expect(row(page, '176.372 lb')).toBeVisible();
  const chart = page.getByRole('region', { name: 'Weight trend' });
  await chart.getByLabel(/Measurements over time \(lb\)/).press('ArrowRight');
  await expect(chart.getByText('176.372 lb', { exact: true })).toBeVisible();
  await chart.getByRole('button', { name: '7-day average' }).click();
  await chart.getByLabel(/7-day average over time \(lb\)/).press('ArrowRight');
  await expect(chart.getByText('176.372 lb', { exact: true })).toBeVisible();

  await row(page, '176.372 lb').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(pounds).toHaveValue('176.372');
  await page.getByRole('button', { name: 'Save measurement', exact: true }).click();
  await page.getByRole('button', { name: 'Log body weight', exact: true }).click();
  await expect(pounds).toBeEmpty();
  await pounds.fill('220.462');
  await backdate(page, '2026-03-23T12:15', 'Date and time');
  await page.getByRole('button', { name: 'Save measurement', exact: true }).click();
  await expect(row(page, '220.462 lb')).toBeVisible();

  await progress(page);
  await expect(history(page).getByText('132.277 lb', { exact: true })).toBeVisible();
  await trainingChart(page).getByLabel(/Heaviest set over time \(lb\)/).press('ArrowRight');
  await expect(trainingChart(page).getByText('132.277 lb', { exact: true })).toBeVisible();
  await trainingChart(page).getByRole('button', { name: 'Volume', exact: true }).click();
  const volume = page.getByRole('region', { name: 'Training volume' });
  await volume.getByLabel(/Training volume over time \(lb\)/).press('ArrowRight');
  await expect(volume.getByText('1,322.774 lb', { exact: true })).toBeVisible();

  await startDay(page);
  const set = page.getByRole('region', { name: 'Squat', exact: true }).getByRole('group', { name: 'Set 1', exact: true });
  await backdate(page, '2026-03-23T13:00');
  await set.getByLabel('Weight in lb').fill('110.231');
  await set.getByLabel('Reps').fill('8');
  await section(page, 'Settings').click();
  await units(page, 'Metric').check();
  await home(page);

  await expect(set.getByLabel('Weight in kg')).toHaveValue('50');
  await set.getByRole('button', { name: 'Log set' }).click();
  await showHistory(page);
  await page.getByRole('button', { name: 'History for Squat' }).click();
  await expect(dayHistory(page, 'Squat').getByRole('listitem')).toHaveText([/50 kg.*8 reps/, /60 kg.*10 reps/]);

  await goToWeight(page);
  await expect(row(page, '80.001 kg')).toBeVisible();
  await expect(row(page, '100 kg')).toBeVisible();

  await logPast(page);
  const trainingSet = setFields(page, 1);
  await trainingSet.getByLabel('Weight in kg').fill('40.125');
  await section(page, 'Settings').click();
  await units(page, 'Imperial').check();
  await progress(page);
  await expect(trainingSet.getByLabel('Weight in lb')).toHaveValue('88.46');

  await page.reload();
  await signIn(page, account, undefined, false);
  await goToWeight(page);
  await expect(row(page, '176.372 lb')).toBeVisible();
  await expect(row(page, '220.462 lb')).toBeVisible();
  await section(page, 'Settings').click();
  await expect(units(page, 'Imperial')).toBeChecked();
});
