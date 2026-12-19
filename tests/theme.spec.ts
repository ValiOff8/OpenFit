import { expect, test } from '@playwright/test';
import { goToWeight, save } from './weight-ui';

test('remembers both theme choices after reopening the app', async ({ page }) => {
  await page.goto('/');
  const root = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  const card = page.locator('.card.settings');
  const logo = page.locator('.brand img');
  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.click();
  const lightSurface = await card.evaluate(element => getComputedStyle(element).backgroundColor);
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(root).toHaveCSS('background-color', 'rgb(244, 247, 252)');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  await toggle.click();
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(root).toHaveCSS('background-color', 'rgb(33, 33, 33)');
  await expect(toggle).toBeEnabled();
  await page.reload();
  await settings.click();
  await expect(card).toHaveCSS('background-color', 'rgb(47, 47, 47)');
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(logo).toHaveAttribute('src', './icon-dark.svg');
  await expect.poll(() => logo.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await settings.click();
  await expect(card).toHaveCSS('background-color', lightSurface);
  await expect(logo).toHaveAttribute('src', './icon.svg');
});

test('repaints an existing chart when the theme changes', async ({ page }) => {
  await page.goto('/');
  await save(page, '72.5');
  const canvas = page.getByRole('region', { name: 'Weight trend' }).locator('canvas');
  const plotColor = () => canvas.evaluate(element => (element as HTMLCanvasElement).getContext('2d')?.strokeStyle);
  await expect.poll(plotColor).toBe('#24487d');

  const toggle = page.getByRole('button', { name: 'Dark mode' });
  const settings = page.getByRole('button', { name: 'Settings' });

  await settings.click();
  await toggle.click();
  await goToWeight(page);
  await expect.poll(plotColor).toBe('#76aaff');
  await settings.click();
  await toggle.click();
  await goToWeight(page);
  await expect.poll(plotColor).toBe('#24487d');
});
