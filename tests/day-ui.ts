import { expect, type Page } from '@playwright/test';

export const completedExercises = (page: Page) => page.locator('details.day-history');
export const dayHistory = (page: Page, exercise: string) => page.getByRole('region', { name: 'History for ' + exercise });
export const dayExercisePicker = (page: Page) => page.getByLabel('Select exercise', { exact: true });

export async function openAddExercise(page: Page) {
  await dayExercisePicker(page).click();
  await page.getByRole('dialog', { name: 'Select exercise' }).getByRole('button', { name: 'Add exercise' }).click();
  return page.getByRole('dialog', { name: 'Add exercise' });
}

export async function goToDays(page: Page) {
  await page.getByRole('button', { name: 'Plans & exercises', exact: true }).click();
  await showPlan(page);
}

export async function home(page: Page) {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training', exact: true }).click();
}

export async function startDay(page: Page) {
  await home(page);
  const start = page.getByRole('button', { name: /Start workout/ });
  await expect(start.or(page.getByRole('button', { name: 'Finish', exact: true }))).toBeVisible();
  if (await start.isVisible()) await start.click();
  await expect(page.locator('.day-workout')).toBeVisible();
}

export async function finishDay(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.locator('.day-workout')).toHaveCount(0);
}

export async function showPlan(page: Page) {
  const toggle = page.locator('button[aria-controls="plan-details"][aria-expanded="false"]');
  if (await toggle.isVisible()) await toggle.click();
}

export async function choosePlan(page: Page, id: string) {
  await page.getByLabel('Training plan', { exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Training plans' });
  await picker.locator('button[value="' + id + '"]').click();
  await page.getByRole('button', { name: /^(Choose this plan|Choose this workout|Use my training days)$/ }).click();
  await expect(picker).toBeHidden();
}

export async function editDay(page: Page) {
  await showPlan(page);
  await page.getByRole('button', { name: 'Edit day' }).click();
}

export async function showHistory(page: Page) {
  const closed = page.locator('details.day-history:not([open]) > summary');
  if (await closed.isVisible()) await closed.click();
}

export async function newWorkout(page: Page) {
  await finishDay(page);
  await startDay(page);
}

export async function createDay(page: Page, name: string, exercises: string[]) {
  await showPlan(page);
  await page.getByRole('button', { name: 'New training day' }).click();
  await page.getByLabel('Training day name').fill(name);
  for (const exercise of exercises) await page.getByRole('checkbox', { name: exercise, exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  await expect(page.getByLabel('Select training day').locator('option:checked')).toHaveText(name);
}

export async function enterSets(page: Page, exercise: string, sets: [string, string][]) {
  if (!await page.locator('.day-workout').isVisible()) await startDay(page);
  const picker = dayExercisePicker(page);
  const editor = page.getByRole('region', { name: exercise, exact: true });
  await expect(editor.or(picker).first()).toBeVisible({ timeout: 15_000 });
  if (!await editor.isVisible()) await picker.selectOption({ label: exercise });
  for (const [index, [weight, reps]] of sets.entries()) {
    const number = index + 1;
    const set = editor.getByRole('group', { name: 'Set ' + number, exact: true });
    const edit = editor.getByRole('button', { name: 'Edit set ' + number, exact: true });
    await expect(set.or(edit).first()).toBeVisible();
    if (!await set.isVisible()) await edit.click();
    await set.getByLabel('Weight in kg').fill(weight);
    await set.getByLabel('Reps').fill(reps);
    if (reps) await set.getByLabel('Reps').press('Enter');
  }
}
