import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { register, save } from './weight-ui';

test('remembers both theme choices through offline reloads', async ({ context, page }) => {
  await page.goto('/');
  const root = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  const card = page.locator('.auth');
  const lightSurface = await card.evaluate(element => getComputedStyle(element).backgroundColor);
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  await toggle.click();
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(card).not.toHaveCSS('background-color', lightSurface);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveCSS('color-scheme', 'dark');

  await toggle.click();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(card).toHaveCSS('background-color', lightSurface);
});

test('repaints an existing chart when the theme changes', async ({ page }) => {
  await register(page, 'fit-' + randomUUID().slice(0, 12));
  await save(page, '72.5');
  const canvas = page.getByRole('region', { name: 'Weight chart' }).locator('canvas');
  const plotColor = () => canvas.evaluate(element => (element as HTMLCanvasElement).getContext('2d')?.strokeStyle);
  await expect.poll(plotColor).toBe('#28704e');

  const toggle = page.getByRole('button', { name: 'Dark mode' });
  await toggle.click();
  await expect.poll(plotColor).toBe('#83d2a2');
  await toggle.click();
  await expect.poll(plotColor).toBe('#28704e');
});
