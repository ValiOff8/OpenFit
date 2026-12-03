import { expect, type Page } from '@playwright/test';
import { backdate } from './entry-date-ui';

export const password = 'start-example-98271';
export const nextPassword = 'second-example-98271';
export const resetPassword = 'recovered-example-98271';

export async function register(page: Page, name: string, navigate = true) {
  if (navigate) await page.goto('/');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const code = await page.getByTestId('recovery-code').textContent();
  expect(code).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  await page.getByRole('button', { name: 'Continue after saving the code' }).click();
  await expect(page.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
  await goToWeight(page);
  return code!;
}

export async function goToWeight(page: Page) {
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await page.getByRole('button', { name: 'Body weight', exact: true }).click();
}

export async function signIn(page: Page, name: string, pass = password, navigate = true) {
  if (navigate) await page.goto('/');
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function save(page: Page, kg: string, measuredAt = '2026-03-22T12:15') {
  if (!await page.locator('#weight').isVisible()) {
    await goToWeight(page);
    await page.getByRole('button', { name: 'Log body weight', exact: true }).click();
  }
  await page.getByLabel('Weight in kg').fill(kg);
  await backdate(page, measuredAt, 'Date and time');
  await page.getByRole('button', { name: 'Save measurement', exact: true }).click();
  await expect(page.getByLabel('Weight in kg')).toBeEmpty();
}

export async function pull(page: Page) {
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
}

export function row(page: Page, weight: string) {
  return page.getByRole('listitem').filter({ has: page.getByText(weight, { exact: true }) });
}

export async function deleteWeight(page: Page, weight: string) {
  await row(page, weight).getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Delete measurement' }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
}
