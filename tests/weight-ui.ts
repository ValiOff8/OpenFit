import { expect, type Page } from '@playwright/test';
import { backdate } from './entry-date-ui';

export async function goToWeight(page: Page) {
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bodyweight', exact: true })).toHaveAttribute('aria-pressed', 'true');
}

export async function save(page: Page, kg: string, measuredAt = '2026-03-22T12:15') {
  const dialog = page.getByRole('dialog', { name: /Edit measurement|Body weight/ });
  const inDialog = await dialog.isVisible();
  if (!inDialog) await goToWeight(page);
  const form = inDialog ? dialog : page.getByRole('region', { name: 'Log body weight' });
  await form.getByLabel('Weight in kg').fill(kg);
  await backdate(form, measuredAt, 'Date and time');
  await form.getByRole('button', { name: /^(Log body weight|Save measurement)$/ }).click();
  if (inDialog) await expect(dialog).toBeHidden();
  else await expect(form.getByLabel('Weight in kg')).toBeEmpty();
}

export function row(page: Page, weight: string) {
  return page.getByRole('listitem').filter({ has: page.getByText(weight, { exact: true }) });
}

export async function deleteWeight(page: Page, weight: string) {
  await row(page, weight).getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Delete measurement' }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
}
