import { randomUUID } from 'node:crypto';
import { expect, test, type Locator } from '@playwright/test';
import { createDay, dayHistory, goToDays, showHistory } from './day-ui';
import { progress, addExercise, addTraining, goToTraining, history } from './training-ui';
import { register, save } from './weight-ui';

const date = (day: number) => `2026-03-${String(day).padStart(2, '0')}T12:15`;

async function checkHistory(region: Locator, label: string, oldestWeight: string) {
  const scrollArea = region.getByRole('group', { name: label, exact: true });
  const entries = scrollArea.locator('time');
  const oldest = scrollArea.getByText(oldestWeight, { exact: true });
  const showMore = region.getByRole('button', { name: 'Show more', exact: true });
  const showLess = region.getByRole('button', { name: 'Show less', exact: true });

  await expect(entries).toHaveCount(8);
  await expect(oldest).toHaveCount(0);
  await expect(showMore).toHaveAttribute('aria-expanded', 'false');
  const initialHeight = await scrollArea.evaluate(area => area.clientHeight);

  await showMore.click();
  await expect(entries).toHaveCount(9);
  await expect(oldest).toBeAttached();
  await expect(showLess).toHaveAttribute('aria-expanded', 'true');
  await expect(scrollArea).toHaveCSS('overflow-y', 'auto');
  expect(await scrollArea.evaluate(area => area.clientHeight)).toBe(initialHeight);
  expect(await scrollArea.evaluate(area => area.scrollHeight)).toBeGreaterThan(initialHeight);

  await scrollArea.press('End');
  await expect.poll(() => scrollArea.evaluate(area => area.scrollTop)).toBeGreaterThan(0);
  await showLess.click();
  await expect(entries).toHaveCount(8);
  await expect(oldest).toHaveCount(0);
  await expect.poll(() => scrollArea.evaluate(area => area.scrollTop)).toBe(0);
}

test('weight history reveals older measurements inside a scrollable list', async ({ page }) => {
  await register(page, 'fit-' + randomUUID().slice(0, 12));
  const region = page.getByRole('region', { name: 'History', exact: true });

  for (let day = 2; day <= 9; day++) await save(page, String(69 + day), date(day));
  await expect(region.getByRole('listitem')).toHaveCount(8);
  await expect(region.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  await save(page, '70', date(1));
  await checkHistory(region, 'Weight measurements', '70 kg');
});

test('training and training day histories reveal older workouts on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await register(page, 'fit-' + randomUUID().slice(0, 12));
  await goToTraining(page);
  await addExercise(page, 'Squat');
  for (let day = 1; day <= 9; day++) await addTraining(page, date(day), [[String(59 + day), '8']]);
  await checkHistory(history(page), 'Workouts', '60 kg');

  await history(page).getByRole('button', { name: 'Show more' }).click();
  await addExercise(page, 'Lunge');
  await progress(page);
  await page.getByLabel('Select exercise').selectOption({ label: 'Squat' });
  await expect(history(page).getByRole('article')).toHaveCount(8);

  await goToDays(page);
  await createDay(page, 'Legday', ['Squat']);
  await showHistory(page);
  await page.getByRole('button', { name: 'History for Squat' }).click();
  await checkHistory(dayHistory(page, 'Squat'), 'Workouts', '60 kg');
});
