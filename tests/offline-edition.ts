import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { _android, expect, test, type Page } from '@playwright/test';
import { deleteWeight, row, save } from './weight-ui';
import { addExercise, addTraining, goToTraining, history } from './training-ui';
import { createDay, editDay, enterSets, goToDays, showPlan } from './day-ui';

const packageName = 'org.openfit.offline';
const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const apk = process.env.OPENFIT_TEST_OFFLINE_APK ??
  'android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk';
const run = promisify(execFile);

async function expectTracking(page: Page) {
  await expect(page.getByRole('heading', { name: 'Body weight' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /sign in|create account|sync now|change password/i })).toHaveCount(0);
}

async function recordEntries(page: Page) {
  await expectTracking(page);
  await save(page, '72.156');
  await expect(row(page, '72.156 kg')).toBeVisible();
  await expect(row(page, '72.156 kg').getByText(/pending|up to date/i)).toHaveCount(0);

  await goToTraining(page);
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('pushup');
  await expect(page.getByRole('button', { name: 'Push-Up', exact: true }).locator('mark')).toHaveText('Push-Up');
  await addExercise(page, 'Front squat');
  await goToDays(page);
  await createDay(page, 'Lower body', ['Front squat']);
  await enterSets(page, 'Front squat', [['60', '8']]);
  await expect(page.getByText('1 set saved on this device')).toBeVisible();

  await page.getByRole('button', { name: 'Settings' }).click();
  const theme = page.getByRole('button', { name: 'Dark mode' });
  await expect(theme).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Change password' })).toHaveCount(0);
  const nextTheme = await theme.getAttribute('aria-pressed') === 'true' ? 'false' : 'true';
  await theme.click();
  await expect(theme).toHaveAttribute('aria-pressed', nextTheme);
  await expect(theme).toBeEnabled();
  return nextTheme;
}

async function expectEntries(page: Page, theme: string) {
  await expectTracking(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Dark mode' })).toHaveAttribute('aria-pressed', theme);
  await page.getByRole('button', { name: 'Weight', exact: true }).click();
  await expect(row(page, '72.156 kg')).toBeVisible();
  await goToTraining(page);
  await page.getByLabel('Select exercise').selectOption({ label: 'Front squat' });
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/]);
  await expect(history(page).getByText(/pending|up to date/i)).toHaveCount(0);
  await goToDays(page);
  await expect(page.getByLabel('Select training day').locator('option:checked')).toHaveText('Lower body');
}

test('offline bundle keeps a custom exercise separate from a catalog exercise with the same name', async ({ page }) => {
  await page.goto('/');
  await goToTraining(page);
  const search = page.getByRole('searchbox', { name: 'Search exercises' });
  const selected = page.getByLabel('Select exercise', { exact: true });
  await search.fill('pushup');
  await page.getByRole('button', { name: /^Push-Up\b/ }).click();
  const catalogId = await selected.inputValue();
  await addTraining(page, '2026-03-19T10:00', [['0', '10']]);

  await page.getByRole('button', { name: 'New exercise' }).click();
  await page.getByLabel('Exercise name').fill('Push-Up');
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(selected.locator('option:checked')).toHaveText('Push-Up · Custom');
  const customId = await selected.inputValue();
  expect(customId).not.toBe(catalogId);
  await expect(history(page).getByRole('article')).toHaveCount(0);
  await goToDays(page);
  await createDay(page, 'Push-up variations', ['Push-Up · Custom']);
  await editDay(page);
  await search.fill('pushup');
  await page.getByRole('checkbox', { name: 'Push-Up', exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  await expect(selected.locator('option')).toHaveText(['Push-Up · Custom', 'Push-Up']);
  await expect(selected).toHaveValue(customId);
  await selected.selectOption(catalogId);
  await goToTraining(page);
  await selected.selectOption(catalogId);
  await expect(history(page).getByText('10 reps', { exact: true })).toBeVisible();
});

test('a personal day without targets can gain, validate and clear individual targets', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await goToTraining(page);
  for (const name of ['Bench demo', 'Row demo']) await addExercise(page, name);
  await goToDays(page);
  await createDay(page, 'My day', ['Bench demo', 'Row demo']);
  await editDay(page);
  const editor = page.getByRole('group', { name: 'Exercise targets' });
  const exercise = editor.getByLabel('Targets for');
  const sets = editor.getByLabel('Sets', { exact: true });
  const reps = editor.getByLabel('Reps', { exact: true });
  const rest = editor.getByLabel('Rest (s)');
  const save = page.getByRole('button', { name: 'Save training day' });
  await expect(sets).toBeEmpty();
  await sets.fill('0');
  await exercise.selectOption({ label: 'Row demo' });
  await rest.fill('30');
  await save.click();
  await expect(exercise.locator('option:checked')).toHaveText('Bench demo');
  await expect(page.getByRole('alert')).toContainText('1 to 30 sets');
  await sets.fill('4');
  await reps.fill('12-8');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('low to high');
  await reps.fill('8');
  await rest.fill('-1');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('whole seconds');
  await rest.fill('90');
  await editor.screenshot({ path: testInfo.outputPath('mobile-exercise-targets.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await save.click();
  await page.reload();
  await goToDays(page);
  const lines = page.locator('.plan-targets li');
  await expect(lines.first()).toContainText('4 × 8 reps · 90 s rest');
  await expect(lines.last()).toContainText('30 s rest');
  await editDay(page);
  await sets.fill('9');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(lines.first()).toContainText('4 × 8 reps · 90 s rest');
  await editDay(page);
  await sets.fill('');
  await reps.fill('');
  await rest.fill('');
  await page.getByRole('checkbox', { name: 'Row demo' }).uncheck();
  await save.click();
  await expect(page.locator('.plan-targets')).toHaveCount(0);
  await editDay(page);
  await page.getByRole('checkbox', { name: 'Row demo' }).check();
  await exercise.selectOption({ label: 'Row demo' });
  await expect(rest).toBeEmpty();
});

test('edited plan targets preserve round, time and distance prescriptions', async ({ page }) => {
  await page.goto('/');
  await goToDays(page);
  const plan = page.getByLabel('Training plan', { exact: true });
  const editor = page.getByRole('group', { name: 'Exercise targets' });
  const change = page.getByRole('button', { name: 'Customize day' });
  const save = page.getByRole('button', { name: 'Save training day' });
  const lines = page.locator('.plan-targets li');
  await plan.selectOption('fran');
  await change.click();
  const reps = editor.getByLabel('Reps', { exact: true });
  await expect(reps).toHaveValue('21 / 15 / 9');
  await reps.fill('18 / 12 / 6');
  await editor.getByLabel('Rest (s)').fill('45');
  await save.click();
  await expect(lines.first()).toContainText('18 / 12 / 6 reps · 45 s rest · Women 65 lb');
  await expect(lines.last()).toContainText('21 / 15 / 9 reps');
  await editDay(page);
  await reps.fill('');
  await save.click();
  await expect(lines.first()).toContainText('21 / 15 / 9 reps · 45 s rest');
  await showPlan(page);
  await plan.selectOption('helen');
  await change.click();
  await reps.fill('4');
  await save.click();
  await expect(lines.first()).toContainText('4 reps · 400 m');
  await showPlan(page);
  await plan.selectOption('cf-foundations');
  await page.getByLabel('Select training day').selectOption('cf-start-emom');
  await change.click();
  await editor.getByLabel('Rest (s)').fill('15');
  await save.click();
  const rowing = lines.filter({ hasText: 'Rowing Ergometer' });
  await expect(rowing).toHaveCount(2);
  await expect(rowing.first()).toContainText('5 min · 15 s rest');
  await expect(rowing.last()).toContainText('30 s · 15 s rest');
});

test('settings and training days share the active plan and remember its start date', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date('2026-03-30T12:00:00'));
  await page.goto('/');
  const settings = page.getByRole('button', { name: 'Settings' });
  const plan = page.getByLabel('Training plan', { exact: true });
  const start = page.getByLabel('Week 1 (week of)');
  await goToDays(page);
  await plan.selectOption('bb-upper-lower');
  await expect(plan).toHaveValue('bb-upper-lower');
  await settings.click();
  await expect(plan).toHaveValue('bb-upper-lower');
  await plan.selectOption('bb-full-body');
  await start.fill('2026-03-23');
  await expect(start).toHaveValue('2026-03-23');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await goToDays(page);
  await showPlan(page);
  await expect(page.getByLabel('Select training day')).toHaveValue('gym-full-b');
  await page.reload();
  await settings.click();
  await expect(plan).toHaveValue('bb-full-body');
  await expect(start).toHaveValue('2026-03-23');
  await plan.selectOption('');
  await expect(start).toHaveCount(0);
  await goToDays(page);
  await expect(plan).toHaveValue('');
  await expect(page.getByRole('button', { name: 'New training day' })).toBeVisible();
});

test('offline plan selection follows alternating weeks, rolling rest days and benchmark variants', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-03-26T12:00:00Z'));
  await page.goto('/');
  await goToDays(page);
  const plan = page.getByLabel('Training plan', { exact: true });
  const day = page.getByLabel('Select training day', { exact: true });
  const date = page.getByLabel('Training date', { exact: true });
  await plan.selectOption('bb-upper-lower');
  await expect(day).toHaveValue('gym-upper-b');
  await page.screenshot({ path: testInfo.outputPath('upper-lower-plan.png'), fullPage: true });
  await plan.selectOption('bb-full-body');
  await page.getByLabel('Week 1 (week of)').fill('2026-03-24');
  await date.fill('2026-03-23');
  await expect(day).toHaveValue('gym-full-a');
  await date.fill('2026-03-30');
  await expect(day).toHaveValue('gym-full-b');
  await plan.selectOption('cf-three-on-one-off');
  await page.getByLabel('Cycle start date').fill('2026-03-26');
  await date.fill('2026-03-25');
  await expect(day.locator('option:checked')).toHaveText('Before plan start');
  await date.fill('2026-03-29');
  await expect(day.locator('option:checked')).toHaveText('Rest day');
  await page.locator('.rest-preview summary').filter({ hasText: 'Bodyweight Strength and Core Control' }).click();
  await expect(date).toHaveValue('2026-03-29');
  await page.getByRole('button', { name: /Go to Mon/ }).click();
  await showPlan(page);
  await expect(date).toHaveValue('2026-03-30');
  await expect(day).toHaveValue('cf-gymnastics');
  await date.fill('2026-04-03');
  await expect(day).toHaveValue('cf-row-base');
  await expect(page.locator('.plan-targets').getByText('20 min', { exact: true })).toBeVisible();
  await plan.selectOption('cf-foundations');
  await day.selectOption('cf-start-emom');
  await expect(page.getByLabel('Select exercise', { exact: true }).locator('option')).toHaveText(['Rowing Ergometer', 'Bodyweight Squat']);
  await expect(page.locator('.plan-targets li').filter({ hasText: 'Rowing Ergometer' })).toHaveCount(2);
  await plan.selectOption('helen');
  const variant = page.getByLabel('Benchmark version');
  await expect(variant).toHaveValue('helen-rx');
  await expect(page.locator('.plan-targets').getByText('400 m', { exact: true })).toBeVisible();
  await variant.selectOption('helen-beginner');
  await expect(page.locator('.plan-targets').getByText('200 m', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Select exercise', { exact: true }).locator('option')).toHaveText(['Running', 'Overhead Kettlebell Swing', 'Jumping Pull-Up']);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('helen-mobile.png'), fullPage: true });
  await plan.selectOption('cf-three-on-one-off');
  await expect(page.getByLabel('Cycle start date')).toHaveValue('2026-03-26');
  await page.reload();
  await goToDays(page);
  await expect(plan).toHaveValue('cf-three-on-one-off');
  await expect(page.getByLabel('Cycle start date')).toHaveValue('2026-03-26');
});

test('a planned break allows training, logging and resuming without moving the schedule', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-03-25T12:00:00'));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await goToDays(page);
  await page.getByLabel('Training plan', { exact: true }).selectOption('bb-upper-lower');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = page.locator('.day-context h1');
  const date = page.getByLabel('Training date');
  const next = page.locator('.rest-preview summary');
  const back = page.getByRole('button', { name: /Back to day overview/ });
  await button('Done').click();
  await expect(heading).toHaveText('Planned rest day');
  await expect(next).toContainText('Tomorrow');
  await expect(next).toContainText('Upper Body B');
  await page.screenshot({ path: testInfo.outputPath('planned-rest.png'), fullPage: true });
  await next.press('Enter');
  await expect(page.locator('.rest-preview li')).toHaveCount(5);
  await expect(date).toHaveValue('2026-03-25');
  await page.getByRole('button', { name: /Go to Thu/ }).click();
  await expect(date).toHaveValue('2026-03-26');
  await page.getByRole('button', { name: /Back to Wed/ }).click();
  await button('Train today').click();
  await button('Upper Body B').click();
  const picker = page.getByLabel('Select exercise', { exact: true });
  const names = await picker.locator('option').allTextContents();
  await enterSets(page, names[0], [['20', '8']]);
  await expect(heading).toHaveText('Trained today · 1 set');
  await back.click();
  await expect(next).toContainText('Upper Body B');
  await button('Continue workout').click();
  await expect(picker.locator('option')).toHaveCount(5);
  await enterSets(page, names[1], [['30', '9']]);
  await back.click();
  await expect(heading).toHaveText('Trained today · 2 sets');
  await page.reload();
  await goToDays(page);
  await expect(heading).toHaveText('Trained today · 2 sets');
  await button('Continue workout').click();
  await picker.selectOption({ label: names[0] });
  await expect(page.getByRole('button', { name: 'Edit set 1' })).toBeVisible();
  await page.getByLabel('Weight in kg').fill('21');
  await page.getByLabel('Reps', { exact: true }).fill('7');
  await back.click();
  await expect(heading).toHaveText('Trained today · 3 sets');
  await page.clock.setFixedTime(new Date('2026-03-25T14:30:00'));
  await button('Log workout').click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('ring row');
  await button('Ring Row').click();
  await enterSets(page, 'Ring Row', [['0', '12']]);
  await back.click();
  await expect(heading).toHaveText('Trained today · 4 sets');
  await expect(next).toContainText('Tomorrow');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('rest-trained.png'), fullPage: true });
  await showPlan(page);
  await date.fill('2026-03-28');
  await expect(heading).toHaveText('Planned rest day');
  await expect(next).toContainText('Mon');
  await expect(next).not.toContainText('Tomorrow');
  await expect(button('Continue workout')).toHaveCount(0);
  await showPlan(page);
  await date.fill('2026-03-22');
  await button('Log workout').click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('ring row');
  await button('Ring Row').click();
  await back.click();
  await expect(heading).toHaveText('Planned rest day');
  await button('Choose workout').click();
  await button('Upper Body B').click();
  await enterSets(page, names[0], [['15', '10']]);
  await back.click();
  await expect(heading).toHaveText('Training logged · 1 set');
  await showPlan(page);
  await date.fill('2026-03-25');
  await expect(heading).toHaveText('Trained today · 4 sets');
});

test('offline bundle records and reopens entries without an API', async ({ context, page, baseURL }) => {
  const pageOrigin = new URL(baseURL!).origin;
  const unexpectedRequests: string[] = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== pageOrigin || url.pathname.startsWith('/api/') ||
        ['fetch', 'xhr'].includes(request.resourceType())) {
      unexpectedRequests.push(request.url());
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto('/');
  const theme = await recordEntries(page);
  await page.reload();
  await expectEntries(page, theme);

  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Weight' }).click();
  await row(page, '72.156 kg').getByRole('button', { name: 'Edit', exact: true }).click();
  await save(page, '72.2');
  await page.reload();
  await expect(row(page, '72.2 kg')).toBeVisible();
  await expect(row(page, '72.156 kg')).toHaveCount(0);
  await deleteWeight(page, '72.2 kg');
  await expect(page.getByRole('heading', { name: 'Log your first measurement' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Log your first measurement' })).toBeVisible();
  expect(unexpectedRequests).toEqual([]);
});

test('exports the selected weight and training statistics as PNG files offline', async ({ context, page }) => {
  await page.goto('/');
  await expectTracking(page);
  const exportButton = page.getByRole('button', { name: 'Export PNG' });
  await expect(exportButton).toHaveCount(0);
  await context.setOffline(true);
  await save(page, '85', '2026-01-03T10:00');
  await save(page, '72', '2026-03-19T10:00');
  await save(page, '76', '2026-03-20T10:00');
  await save(page, '71', '2026-03-22T10:00');
  await page.getByRole('button', { name: '30 days' }).click();
  await page.getByRole('button', { name: '7-day average' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await page.getByRole('button', { name: 'Weight', exact: true }).click();
  await page.getByLabel(/7-day average over time/).press('ArrowLeft');
  await expect(page.getByText('73 kg', { exact: true })).toBeVisible();

  async function downloadPng(name: string) {
    const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
    expect(download.suggestedFilename()).toBe(name);
    const png = await readFile((await download.path())!);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    return png;
  }
  const weight = await downloadPng('openfit-body-weight-7-day-average-30-days.png');
  const pixels = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    let left = { x: image.width, y: 0 }, right = { x: -1, y: 0 };
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] !== 118 || data[i + 1] !== 170 || data[i + 2] !== 255) continue;
      const x = (i / 4) % image.width, y = Math.floor(i / 4 / image.width);
      if (x < left.x) left = { x, y };
      if (x > right.x) right = { x, y };
    }
    return { background: Array.from(data.slice(0, 4)), firstPoint: left.x / image.width, rises: right.y < left.y };
  }, weight.toString('base64'));
  expect(pixels.background).toEqual([47, 47, 47, 255]);
  // The three March readings lie at the right of the 30-day axis. Their average rises from 72 to 73 kg.
  expect(pixels.firstPoint).toBeGreaterThan(0.75);
  expect(pixels.firstPoint).toBeLessThan(0.95);
  expect(pixels.rises).toBe(true);

  await goToTraining(page);
  await addExercise(page, 'Front squat / paused');
  await addTraining(page, '2026-03-22T12:00', [['60', '8']]);
  await page.getByRole('button', { name: 'Volume', exact: true }).click();
  await downloadPng('openfit-front-squat-paused-training-volume-all-time.png');
});

test('offline APK works on first launch in airplane mode and keeps entries after restart', async () => {
  test.skip(!serial, 'Set OPENFIT_EMULATOR_SERIAL to run against an Android emulator.');
  expect(serial).toMatch(/^emulator-\d+$/);
  const adb = async (...args: string[]) => (await run(
    process.env.OPENFIT_TEST_ADB || 'adb', ['-s', serial!, ...args], { timeout: 20_000 },
  )).stdout;
  const devices = await _android.devices();
  const device = devices.find(candidate => candidate.serial() === serial);
  await Promise.all(devices.filter(candidate => candidate !== device).map(candidate => candidate.close()));
  if (!device) throw new Error('The selected emulator is not connected to ADB.');
  const shell = async (command: string) => (await device.shell(command)).toString().trim();
  const launch = async () => {
    await shell('am force-stop ' + packageName);
    const resolved = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief',
      '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-p', packageName);
    const activity = resolved.trim().split(/\r?\n/).at(-1)?.trim();
    if (!activity?.startsWith(packageName + '/')) throw new Error('Cannot resolve OpenFit launcher: ' + resolved);
    const result = await adb('shell', 'am', 'start', '-W', '-n', activity);
    expect(result).toContain('Status: ok');
    return (await device.webView({ pkg: packageName }, { timeout: 20_000 })).page();
  };

  let installed = false;
  let enabledAirplaneMode = false;
  try {
    expect(await shell('pm path ' + packageName), 'Use a test emulator without OpenFit Offline installed.').toBe('');
    if (await shell('cmd connectivity airplane-mode') === 'disabled') {
      await shell('cmd connectivity airplane-mode enable');
      enabledAirplaneMode = true;
    }
    await expect.poll(() => shell('dumpsys connectivity')).toContain('Active default network: none');
    await device.installApk(apk);
    installed = true;
    expect(await shell('dumpsys package ' + packageName)).not.toContain('android.permission.INTERNET');

    const page = await launch();
    expect(await page.evaluate(() => isSecureContext && 'HybridWebView' in window)).toBe(true);
    const theme = await recordEntries(page);
    await goToTraining(page);
    await page.getByRole('button', { name: 'Volume', exact: true }).click();
    const exportButton = page.getByRole('button', { name: 'Export PNG' });
    await exportButton.click();
    await expect.poll(() => shell('dumpsys activity activities')).toMatch(/(?:topResumedActivity|mResumedActivity)[^\n]*documentsui/i);
    await shell('input keyevent KEYCODE_BACK');
    await expect(exportButton).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expectEntries(await launch(), theme);
  } finally {
    try {
      if (enabledAirplaneMode) await shell('cmd connectivity airplane-mode disable');
      if (installed) await adb('uninstall', packageName);
    } finally { await device.close(); }
  }
});
