import { expect, type Page } from '@playwright/test';

export const password = 'start-example-98271';
export const nextPassword = 'second-example-98271';
export const resetPassword = 'recovered-example-98271';

export async function register(page: Page, name: string, navigate = true) {
  if (navigate) await page.goto('/');
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await page.getByLabel('Benutzername').fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Konto erstellen', exact: true }).click();
  const code = await page.getByTestId('recovery-code').textContent();
  expect(code).toMatch(/^[a-zA-Z0-9_-]{43}$/);
  await page.getByRole('button', { name: 'Code gesichert' }).click();
  await expect(page.getByRole('heading', { name: 'Körpergewicht' })).toBeVisible();
  return code!;
}

export async function signIn(page: Page, name: string, pass = password, navigate = true) {
  if (navigate) await page.goto('/');
  await page.getByLabel('Benutzername').fill(name);
  await page.getByLabel('Passwort', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
}

export async function save(page: Page, kg: string, measuredAt = '2026-03-22T12:15') {
  await page.getByLabel('Gewicht in kg').fill(kg);
  await page.getByLabel('Datum und Uhrzeit').fill(measuredAt);
  await page.getByRole('button', { name: 'Eintrag speichern', exact: true }).click();
  await expect(page.getByLabel('Gewicht in kg')).toBeEmpty();
}

export async function pull(page: Page) {
  await page.getByRole('button', { name: 'Jetzt synchronisieren' }).click();
  await expect(page.getByText('Synchronisiert', { exact: true })).toBeVisible();
}

export function row(page: Page, weight: string) {
  return page.getByRole('listitem').filter({ has: page.getByText(weight, { exact: true }) });
}
