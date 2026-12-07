import { expect, type Page } from '@playwright/test';
import { backdate } from './entry-date-ui';

export async function goToTraining(page: Page) {
  await page.getByRole('button', { name: 'Plans & exercises', exact: true }).click();
  await page.getByRole('button', { name: 'Exercises', exact: true }).click();
}

export async function progress(page: Page) {
  const views = page.getByRole('group', { name: 'Progress', exact: true });
  if (!await views.isVisible()) await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await views.getByRole('button', { name: 'Training', exact: true }).click();
  await page.getByRole('button', { name: 'By exercise', exact: true }).click();
}

export async function logPast(page: Page) {
  await progress(page);
  const log = page.getByRole('button', { name: 'Log past workout' });
  if (await log.isVisible()) await log.click();
}

export async function addExercise(page: Page, name: string) {
  if (!await page.getByRole('button', { name: 'New exercise' }).isVisible()) await goToTraining(page);
  await page.getByRole('button', { name: 'New exercise' }).click();
  await page.getByLabel('Exercise name').fill(name);
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(page.getByLabel('Exercise name')).toHaveCount(0);
  await expect(page.getByLabel('Select exercise').locator('option:checked')).toHaveText(name);
}

export async function renameExercise(page: Page, name: string) {
  await goToTraining(page);
  await page.getByRole('button', { name: 'Rename exercise' }).click();
  await page.getByLabel('Exercise name').fill(name);
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByLabel('Exercise name')).toHaveCount(0);
}

export const setFields = (page: Page, index: number) => page.getByRole('group', { name: 'Set ' + index, exact: true });
export const history = (page: Page) => page.getByRole('region', { name: 'Set history' });
export const trainingChart = (page: Page) => page.getByRole('region', { name: 'Heaviest set' });

export async function addTraining(page: Page, date: string, sets: [string, string][]) {
  await logPast(page);
  await backdate(page, date);
  for (const [index, [weight, reps]] of sets.entries()) {
    const fields = setFields(page, index + 1);
    await fields.getByLabel('Weight in kg').fill(weight);
    await fields.getByLabel('Reps').fill(reps);
  }
  await saveTraining(page);
}

export async function saveTraining(page: Page, label = 'Save workout') {
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect.poll(() => setFields(page, 1).getByLabel('Weight in kg')
    .evaluateAll(inputs => inputs.every(input => !(input as HTMLInputElement).value))).toBe(true);
}
