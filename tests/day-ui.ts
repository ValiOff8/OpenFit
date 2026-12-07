import { expect, type Page } from '@playwright/test';

export const completedExercises = (page: Page) => page.locator('details.day-history');
export const dayHistory = (page: Page, exercise: string) => page.getByRole('region', { name: 'History for ' + exercise });
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const settled = (page: Page) => expect(page.locator('.day-workout')).toHaveAttribute('aria-busy', 'false');
export const workoutList = (page: Page) => page.getByRole('list', { name: 'Workout exercises' });

export async function overview(page: Page) {
  const list = workoutList(page);
  const back = button(page, 'Switch exercise');
  await expect(list.or(back)).toBeVisible();
  if (await back.isVisible()) await back.click();
  return list;
}

export async function chooseExercise(page: Page, exercise: string | number) {
  const list = await overview(page);
  if (typeof exercise === 'string') await list.getByText(exercise, { exact: true }).click();
  else await list.getByRole('button').nth(exercise).click();
  await expect(page.locator('.day-exercise')).toBeVisible();
}

export async function workoutNames(page: Page) {
  return (await overview(page)).locator('strong');
}

export async function openAddExercise(page: Page) {
  await overview(page);
  await button(page, 'Add exercise').click();
  return page.getByRole('dialog', { name: 'Add exercise' });
}

export async function goToDays(page: Page) {
  await page.getByRole('button', { name: 'Plans & exercises', exact: true }).click();
}

export async function home(page: Page) {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training', exact: true }).click();
}

export async function startDay(page: Page) {
  await home(page);
  const days = page.getByRole('list', { name: 'Training days', exact: true });
  const workout = page.locator('.day-workout');
  await expect(days.or(workout)).toBeVisible();
  if (await days.isVisible()) {
    const preferred = days.locator('[aria-current=true]');
    await (await preferred.count() ? preferred : days.getByRole('button').first()).click();
    await chooseExercise(page, 0);
  }
  await expect(workout).toBeVisible();
}

export async function finishDay(page: Page) {
  await overview(page);
  await button(page, 'Finish workout').click();
  const prompt = page.getByRole('dialog', { name: 'Finish workout?' });
  if (await prompt.isVisible()) await prompt.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.locator('.day-workout')).toHaveCount(0);
  const summary = page.getByRole('region', { name: 'Workout summary' });
  if (await summary.isVisible()) await summary.getByRole('button', { name: 'Back to training' }).click();
}

export async function choosePlan(page: Page, id: string) {
  const back = page.getByRole('button', { name: '← Your week', exact: true });
  if (await back.isVisible()) await back.click();
  await page.getByLabel(/^(Training plan|Starting template)$/).click();
  const picker = page.getByRole('dialog', { name: 'Training plans' });
  await picker.locator('button[value="' + id + '"]').click();
  await page.getByRole('button', { name: /^(Use template|Choose this plan|Choose this workout|Use my training days)$/ }).click();
  await expect(picker).toBeHidden();
}

export async function savedDays(page: Page) {
  const link = page.getByRole('button', { name: /Saved training days/ });
  if (await link.isVisible()) await link.click();
}
export async function goToSavedDays(page: Page) {
  await goToDays(page);
  await savedDays(page);
}

export async function expandWeekday(page: Page, index: number) {
  const day = page.locator('.weekday').nth(index);
  const toggle = day.locator('.weekday-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  return day;
}

export async function trainingDate(page: Page, value: string) {
  const options = page.locator('.week-date-options');
  if (!await options.locator('input').isVisible()) await options.locator('summary').click();
  await page.getByLabel('Training date', { exact: true }).fill(value);
}

export async function editDay(page: Page) {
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
  await savedDays(page);
  await page.getByRole('button', { name: 'New training day' }).click();
  await page.getByLabel('Training day name').fill(name);
  for (const exercise of exercises) await page.getByRole('checkbox', { name: exercise, exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  await expect(page.getByLabel('Select training day').locator('option:checked')).toHaveText(name);
}

export async function enterSets(page: Page, exercise: string, sets: [string, string][]) {
  if (!await page.locator('.day-workout').isVisible()) await startDay(page);
  const editor = page.getByRole('region', { name: exercise, exact: true });
  if (!await editor.isVisible()) await chooseExercise(page, exercise);
  if (await button(page, 'Reopen exercise').isVisible()) await button(page, 'Reopen exercise').click();
  for (const [index, [weight, reps]] of sets.entries()) {
    const number = index + 1;
    const set = editor.getByRole('group', { name: 'Set ' + number, exact: true });
    const edit = editor.getByRole('button', { name: 'Edit set ' + number, exact: true });
    if (!await set.isVisible() && !await edit.isVisible()) {
      const extra = button(page, 'Add extra set');
      if (await extra.isVisible()) await extra.click();
      else await editor.getByRole('button', { name: /earlier sets/ }).click();
    }
    await expect(set.or(edit).first()).toBeVisible();
    if (!await set.isVisible()) await edit.click();
    await set.getByLabel('Weight in kg').fill(weight);
    await set.getByLabel('Reps').fill(reps);
    if (reps) await set.getByLabel('Reps').press('Enter');
  }
}
