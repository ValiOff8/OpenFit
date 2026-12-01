import { expect, type Page } from '@playwright/test';

export async function goToTraining(page: Page) {
  await page.getByRole('navigation', { name: 'Bereiche' }).getByRole('button', { name: 'Training', exact: true }).click();
}

export async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Neue Übung' }).click();
  await page.getByLabel('Übungsname').fill(name);
  await page.getByRole('button', { name: 'Übung speichern' }).click();
  await expect(page.getByLabel('Übungsname')).toHaveCount(0);
  await expect(page.getByLabel('Übung auswählen').locator('option:checked')).toHaveText(name);
}

export async function renameExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Übung umbenennen' }).click();
  await page.getByLabel('Übungsname').fill(name);
  await page.getByRole('button', { name: 'Namen speichern' }).click();
  await expect(page.getByLabel('Übungsname')).toHaveCount(0);
}

export const setFields = (page: Page, index: number) => page.getByRole('group', { name: 'Satz ' + index, exact: true });
export const history = (page: Page) => page.getByRole('region', { name: 'Satzhistorie' });
export const trainingChart = (page: Page) => page.getByRole('region', { name: 'Höchstes Satzgewicht' });

export async function addTraining(page: Page, date: string, sets: [string, string][]) {
  await page.getByLabel('Trainingszeitpunkt').fill(date);
  for (const [index, [weight, reps]] of sets.entries()) {
    if (index) await page.getByRole('button', { name: 'Satz hinzufügen' }).click();
    const fields = setFields(page, index + 1);
    await fields.getByLabel('Gewicht in kg').fill(weight);
    await fields.getByLabel('Wiederholungen').fill(reps);
  }
  await saveTraining(page);
}

export async function saveTraining(page: Page, label = 'Training speichern') {
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(setFields(page, 1).getByLabel('Gewicht in kg')).toBeEmpty();
}
