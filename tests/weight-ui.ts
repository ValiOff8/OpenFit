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
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
  await goToWeight(page);
  return code!;
}

export async function goToWeight(page: Page) {
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bodyweight', exact: true })).toHaveAttribute('aria-pressed', 'true');
}

export async function signIn(page: Page, name: string, pass = password, navigate = true) {
  if (navigate) await page.goto('/');
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

export async function save(page: Page, kg: string, measuredAt = '2026-03-22T12:15') {
  const dialog = page.getByRole('dialog', { name: /Edit measurement|Resolve conflict|Body weight/ });
  const inDialog = await dialog.isVisible();
  if (!inDialog) await goToWeight(page);
  const form = inDialog ? dialog : page.getByRole('region', { name: 'Log body weight' });
  await form.getByLabel('Weight in kg').fill(kg);
  await backdate(form, measuredAt, 'Date and time');
  await form.getByRole('button', { name: /^(Log body weight|Save measurement|Save as new version)$/ }).click();
  if (inDialog) await expect(dialog).toBeHidden();
  else await expect(form.getByLabel('Weight in kg')).toBeEmpty();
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
