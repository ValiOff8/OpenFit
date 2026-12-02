import type { Page } from '@playwright/test';

export async function backdate(page: Page, date: string, label = 'Workout date and time') {
  const toggle = page.getByRole('button', { name: 'Log past entry', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByLabel(label, { exact: true }).fill(date);
}
