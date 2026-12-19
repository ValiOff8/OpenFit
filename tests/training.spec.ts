import { expect, test } from '@playwright/test';
import { logPast, addExercise, addTraining, goToTraining, history, progress, renameExercise, saveTraining, setFields } from './training-ui';

test('logging and editing workouts adds a blank row after each complete set', async ({ page }) => {
  await page.goto('/');
  await goToTraining(page);
  await addExercise(page, 'Squat');
  await logPast(page);

  const first = setFields(page, 1);
  const second = setFields(page, 2);
  const reps = first.getByLabel('Reps');
  await first.getByLabel('Weight in kg').fill('60');
  await reps.fill('0');
  await expect(second).toHaveCount(0);
  await reps.fill('8');
  await expect(second.getByLabel('Weight in kg')).toBeEmpty();
  await expect(reps).toBeFocused();

  await second.getByLabel('Weight in kg').fill('65');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert')).toContainText('1 to 1,000 reps per set.');
  await expect(history(page).getByRole('article')).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove set 2' }).click();
  await expect(second.getByLabel('Weight in kg')).toBeEmpty();
  await saveTraining(page);
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/]);

  await history(page).getByRole('button', { name: 'Edit workout' }).click();
  await second.getByLabel('Weight in kg').fill('65');
  await second.getByLabel('Reps').fill('5');
  await expect(setFields(page, 3).getByLabel('Reps')).toBeEmpty();
  await saveTraining(page);
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/, /65 kg.*5 reps/]);
});

test('renaming a local exercise preserves its saved sets after a restart', async ({ page }) => {
  await page.goto('/');
  await addExercise(page, 'Dumbbell row');
  await addTraining(page, '2026-03-19T10:00', [['18', '12'], ['24', '8']]);
  await renameExercise(page, 'Single-arm row');
  await page.reload();
  await progress(page);
  await expect(page.getByLabel('Select exercise').locator('option:checked')).toHaveText('Single-arm row');
  await expect(history(page).getByRole('listitem')).toHaveText([/18 kg.*12 reps/, /24 kg.*8 reps/]);
});
