import type { Locator, Page } from '@playwright/test';

export async function backdate(page: Page | Locator, date: string, label = 'Workout date and time') {
  const options = page.getByRole('button', { name: 'Workout options', expanded: false });
  if (await options.isVisible()) await options.click();
  const toggle = page.getByRole('button', { name: 'Log past entry', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByLabel(label, { exact: true }).fill(date);
}
