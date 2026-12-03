import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createDay, dayHistory, enterSets, goToDays, newWorkout, showHistory } from './day-ui';
import { backdate } from './entry-date-ui';
import { logPast, addExercise, goToTraining, history, saveTraining, setFields } from './training-ui';
import { register, row } from './weight-ui';

test('new entries use the current time and a training day keeps its time across exercises', async ({ page }) => {
  const initialTime = '2026-12-01T10:00:00.000Z';
  const weightTime = '2026-12-01T10:43:09.123Z';
  const trainingTime = '2026-12-01T11:15:35.456Z';
  const dayTime = '2026-12-01T12:30:24.789Z';
  await page.clock.setFixedTime(new Date(initialTime));
  await register(page, 'fit-' + randomUUID().slice(0, 12));
  await page.getByRole('button', { name: 'Log body weight', exact: true }).click();

  const measurementDate = page.getByLabel('Date and time', { exact: true });
  await expect(measurementDate).toBeHidden();
  await backdate(page, '2026-11-29T08:30', 'Date and time');
  await page.getByRole('button', { name: 'Use current time' }).click();
  await expect(measurementDate).toBeHidden();
  await page.clock.setFixedTime(new Date(weightTime));
  await page.getByLabel('Weight in kg').fill('75');
  await page.getByRole('button', { name: 'Save measurement' }).click();
  await expect(row(page, '75 kg').locator('time')).toHaveAttribute('datetime', weightTime);
  await row(page, '75 kg').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(measurementDate).toBeVisible();
  await page.getByLabel('Weight in kg').fill('74.5');
  await page.getByRole('button', { name: 'Save measurement' }).click();
  await expect(row(page, '74.5 kg').locator('time')).toHaveAttribute('datetime', weightTime);

  await goToTraining(page);
  await addExercise(page, 'Squat');
  await logPast(page);
  const workoutDate = page.getByLabel('Workout date and time');
  await expect(workoutDate).toBeHidden();
  await page.clock.setFixedTime(new Date(trainingTime));
  await setFields(page, 1).getByLabel('Weight in kg').fill('50');
  await setFields(page, 1).getByLabel('Reps').fill('8');
  await saveTraining(page);
  await expect(history(page).locator('time')).toHaveAttribute('datetime', trainingTime);

  await addExercise(page, 'Lunge');
  await goToDays(page);
  await createDay(page, 'Legday', ['Squat', 'Lunge']);
  await expect(workoutDate).toBeHidden();
  await page.clock.setFixedTime(new Date(dayTime));
  await enterSets(page, 'Squat', [['60', '8']]);
  await expect(page.getByText('1 set saved on this device')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-01T12:45:00.000Z'));
  await enterSets(page, 'Lunge', [['20', '10']]);
  await expect(page.getByText('1 set saved on this device')).toBeVisible();
  await showHistory(page);
  for (const exercise of ['Squat', 'Lunge']) {
    await page.getByRole('button', { name: 'History for ' + exercise }).click();
    await expect(dayHistory(page, exercise).locator('time').first()).toHaveAttribute('datetime', dayTime);
  }

  const pastDate = '2026-11-29T09:30';
  const pastTime = await page.evaluate(date => new Date(date).toISOString(), pastDate);
  await backdate(page, pastDate);
  await expect(dayHistory(page, 'Lunge').locator('time')).toHaveAttribute('datetime', pastTime);
  await page.getByRole('button', { name: 'History for Squat' }).click();
  const squatWorkout = dayHistory(page, 'Squat').getByRole('article').filter({ hasText: '60 kg' });
  await expect(squatWorkout.locator('time')).toHaveAttribute('datetime', pastTime);
  await newWorkout(page);
  await expect(workoutDate).toBeHidden();
});
