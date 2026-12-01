import { expect, type Page } from '@playwright/test';
import { password } from './weight-ui';

// Previous builds can use a different language. Use the existing form IDs and sync state before the update.
async function submitCredentials(page: Page, account: string) {
  await page.locator('#username').fill(account);
  await page.locator('#password').fill(password);
  await page.locator('.auth form button').click();
}

export async function registerBaseline(page: Page, account: string) {
  await page.locator('.auth-links button').first().click();
  await submitCredentials(page, account);
  await expect(page.getByTestId('recovery-code')).toHaveText(/^[a-zA-Z0-9_-]{43}$/);
  await page.locator('section[aria-labelledby="recovery-heading"] > button').first().click();
  await expect(page.locator('#weight')).toBeVisible();
}

export async function addBaselineExercise(page: Page, name: string) {
  await page.locator('.sections button').last().click();
  await page.locator('.exercise-toolbar button').last().click();
  await page.locator('#exercise-name').fill(name);
  await page.locator('.exercise-form button:not([type])').click();
  await expect(page.locator('#active-exercise option:checked')).toHaveText(name);
  await expect(page.locator('.exercise-pending')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.sync-state')).toHaveAttribute('data-phase', 'synced', { timeout: 15_000 });
}

export async function queueBaselineChanges(page: Page, account: string, kg: string) {
  await submitCredentials(page, account);
  await expect(page.locator('.sync-state')).toHaveAttribute('data-phase', 'offline');
  await page.locator('#weight').fill(kg);
  await page.locator('#date').fill('2026-03-22T12:15');
  await page.locator('.editor form button:not([type])').click();
  await expect(page.locator('.entries .entry-status.pending')).toHaveCount(1);

  await page.locator('.sections button').last().click();
  const form = page.locator('.training-dashboard .editor form');
  await form.locator('#training-date').fill('2026-03-19T10:00');
  await form.locator(':scope > button[type="button"]').first().click();
  const sets = form.locator('fieldset');
  await sets.nth(0).locator('[id^="set-kg-"]').fill('18');
  await sets.nth(0).locator('[id^="set-reps-"]').fill('12');
  await sets.nth(1).locator('[id^="set-kg-"]').fill('25');
  await sets.nth(1).locator('[id^="set-reps-"]').fill('8');
  await form.locator('button:not([type])').click();
  await expect(page.locator('.training-history-entry .entry-status.pending')).toHaveCount(1);
  await expect(page.locator('.sync-counts span').nth(1)).toHaveText(/^2\b/);
}
