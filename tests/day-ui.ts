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
  await showPlan(page);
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
  const list = await overview(page);
  const empty = button(page, 'Change day').or(button(page, 'Back to training'));
  if (await empty.isVisible()) {
    await empty.click();
  } else {
    const active = list.getByRole('button').filter({ hasText: /In progress|Target reached|Draft/ });
    while (await active.count()) {
      await active.first().click();
      await button(page, 'Finish exercise').click();
      await expect(list).toBeVisible();
    }
    const finish = button(page, 'Finish workout');
    if (!await finish.isVisible()) {
      const skip = button(page, 'Skip unstarted exercises');
      if (!await skip.isVisible()) await button(page, 'Workout options').click();
      await skip.click();
    }
    await finish.click();
    await button(page, 'Back to training').click();
  }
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
