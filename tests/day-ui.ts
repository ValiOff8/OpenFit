import { expect, type Page } from '@playwright/test';

export const completedExercises = (page: Page) => page.getByRole('region', { name: 'Completed exercises' });
export const dayHistory = (page: Page, exercise: string) => page.getByRole('region', { name: 'History for ' + exercise });
export const dayExercisePicker = (page: Page) => page.getByLabel('Select exercise', { exact: true });

export async function goToDays(page: Page) {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training days' }).click();
}

export async function createDay(page: Page, name: string, exercises: string[]) {
  await page.getByRole('button', { name: 'New training day' }).click();
  await page.getByLabel('Training day name').fill(name);
  for (const exercise of exercises) await page.getByRole('checkbox', { name: exercise, exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  await expect(page.getByLabel('Select training day').locator('option:checked')).toHaveText(name);
}

export async function enterSets(page: Page, exercise: string, sets: [string, string][]) {
  await dayExercisePicker(page).selectOption({ label: exercise });
  const editor = page.getByRole('region', { name: exercise, exact: true });
  for (const [index, [weight, reps]] of sets.entries()) {
    if (index) await editor.getByRole('button', { name: 'Add set' }).click();
    const set = editor.getByRole('group', { name: 'Set ' + (index + 1), exact: true });
    await set.getByLabel('Weight in kg').fill(weight);
    await set.getByLabel('Reps').fill(reps);
  }
}
