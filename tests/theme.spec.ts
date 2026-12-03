import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { goToWeight, password, register, save, signIn as unlock } from './weight-ui';

test('remembers both theme choices through offline reloads', async ({ context, page }) => {
  await page.goto('/');
  const root = page.locator('html');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  const card = page.locator('.auth');
  const logo = page.locator('.brand img');
  const signIn = card.getByRole('button', { name: 'Sign in', exact: true });
  const lightSurface = await card.evaluate(element => getComputedStyle(element).backgroundColor);
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(root).toHaveCSS('background-color', 'rgb(244, 247, 252)');
  await expect(signIn).toHaveCSS('background-color', 'rgb(36, 72, 125)');
  await expect(toggle).toHaveCount(0);
  const account = 'fit-' + randomUUID().slice(0, 12);
  await register(page, account, false);
  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  await toggle.click();
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(root).toHaveCSS('background-color', 'rgb(33, 33, 33)');
  await expect(toggle).toBeEnabled();
  await expect.poll(() => page.evaluate(async () => Boolean(navigator.serviceWorker.controller && await caches.match('./icon-dark.svg')))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(card).toHaveCSS('background-color', 'rgb(47, 47, 47)');
  await expect(toggle).toHaveCount(0);
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await expect(logo).toHaveAttribute('src', './icon-dark.svg');
  await expect.poll(() => logo.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await unlock(page, account, password, false);
  await settings.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await expect(card).toHaveCSS('background-color', lightSurface);
  await expect(signIn).toHaveCSS('background-color', 'rgb(36, 72, 125)');
  await expect(logo).toHaveAttribute('src', './icon.svg');
});

test('repaints an existing chart when the theme changes', async ({ page }) => {
  await register(page, 'fit-' + randomUUID().slice(0, 12));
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
