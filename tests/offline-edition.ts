import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { _android, expect, test, type Page } from '@playwright/test';
import { webViewOrigin } from './android-ui';
import { goToWeight, deleteWeight, row, save } from './weight-ui';
import { addExercise, addTraining, goToTraining, progress, history } from './training-ui';
import { chooseExercise, workoutNames, overview, settled, workoutList, startDay, home, finishDay, choosePlan, createDay, editDay, enterSets, expandWeekday, goToDays, goToSavedDays, trainingDate, openAddExercise } from './day-ui';

const packageName = 'org.openfit.offline';
const serial = process.env.OPENFIT_EMULATOR_SERIAL;
const apk = process.env.OPENFIT_TEST_OFFLINE_APK ??
  'android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk';
const run = promisify(execFile);

async function expectTracking(page: Page) {
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: /sign in|create account|sync now|change password/i })).toHaveCount(0);
}

async function checkBackNavigation(page: Page, back: () => Promise<unknown>) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expectTracking(page);
  await button('Plans & exercises').click();
  await button('Exercises').click();
  await button('Settings').click();
  await button('Settings').click();
  await page.getByLabel('Training plan', { exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Training plans' });
  await picker.locator('[value="bb-full-body"]').click();
  await expect(page.getByRole('dialog', { name: 'Full Body A/B' })).toBeVisible();
  await back();
  await expect(picker).toBeVisible();
  await back();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button('Settings')).toHaveAttribute('aria-pressed', 'true');
  await back();
  await expect(button('Exercises')).toHaveAttribute('aria-pressed', 'true');
  await button('Progress').click();
  await expect(button('Bodyweight')).toHaveAttribute('aria-pressed', 'true');
  await button('Calories').click();
  await expect(page.getByRole('region', { name: 'Calories', exact: true }).getByLabel('Calories eaten')).toBeVisible();
  await button('New group').click();
  await expect(page.getByLabel('Group name')).toBeVisible();
  await back();
  await expect(page.getByLabel('Group name')).toHaveCount(0);
  await button('Settings').click();
  await expect(page.getByLabel('Daily calorie limit')).toBeVisible();
  await back();
  await expect(button('Calories')).toHaveAttribute('aria-pressed', 'true');
  await home(page);
  await back();
  await expect(button('Calories')).toHaveAttribute('aria-pressed', 'true');
  await back();
  await expect(button('Bodyweight')).toHaveAttribute('aria-pressed', 'true');
  await back();
  await expect(button('Exercises')).toHaveAttribute('aria-pressed', 'true');
  await back();
  await expect(button('Plans')).toHaveAttribute('aria-pressed', 'true');
  await back();
  await button('Train without a plan').click();
  await page.getByRole('button', { name: /^Chest \d/ }).click();
  await back();
  await expect(page.getByRole('button', { name: /^Chest \d/ })).toBeVisible();
  await back();
  await expect(button('Train without a plan')).toBeVisible();
}

async function checkWorkoutMenuBack(page: Page, back: () => Promise<unknown>) {
  const exercise = page.locator('.day-exercise h2');
  const current = await exercise.innerText();
  await overview(page);
  await expect(workoutList(page)).toBeVisible();
  await back();
  await expect(exercise).toHaveText(current);
}

async function checkExitPrompt(page: Page, back: () => Promise<unknown>) {
  const prompt = page.getByRole('dialog', { name: 'Leave OpenFit?' });
  const cancel = prompt.getByRole('button', { name: 'Cancel' });
  await back();
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(prompt).toBeHidden();
  await back();
  await expect(prompt).toBeVisible();
  await back();
  await expect(prompt).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Training', exact: true })).toBeVisible();
}

async function mockAndroidBack(page: Page) {
  await page.addInitScript(() => {
    window.HybridWebView = { SendRawMessage(message: string) {
      if (message.startsWith('openfit:back:')) document.documentElement.dataset.back = message.split(':')[2];
      if (message === 'openfit:leave') document.documentElement.dataset.left = 'true';
      if (!message.startsWith('{')) return;
      const { id, path } = JSON.parse(message);
      const content = path === '/app/version' ? '1.2.3' : 'null';
      window.dispatchEvent(new CustomEvent('HybridWebViewMessageReceived', {
        detail: { message: JSON.stringify({ id, status: 200, content }) },
      }));
    } };
  });
  await page.goto('/');
  return async () => {
    await expect(page.locator('html')).toHaveAttribute('data-back', 'enabled');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('HybridWebViewMessageReceived', {
      detail: { message: 'openfit:back' },
    })));
  };
}

test('Android Back steps through setup without reopening it on the next launch', async ({ page }) => {
  const back = await mockAndroidBack(page);
  const tour = page.getByRole('region', { name: 'OpenFit tutorial' });
  await tour.getByRole('button', { name: '3 days a week' }).click();
  await tour.getByRole('button', { name: 'Gym' }).click();
  await expect(tour).toContainText('Suggested for you');
  await back();
  await expect(tour).toContainText('Where do you usually train?');
  await back();
  await expect(tour.getByRole('heading', { name: 'Welcome to OpenFit' })).toBeVisible();
  await back();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Start training' })).toBeVisible();
  await expect(tour).toHaveCount(0);
  await checkExitPrompt(page, back);
});

test('the installed app version appears only in Settings', async ({ page }) => {
  await mockAndroidBack(page);
  const version = page.getByText('Version 1.2.3', { exact: true });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(version).toBeVisible();
  await page.getByRole('button', { name: 'Personal data', exact: true }).click();
  await expect(version).toBeVisible();

  const sections = page.getByRole('navigation', { name: 'Sections' });
  for (const name of ['Training', 'Plans & exercises', 'Progress']) {
    await sections.getByRole('button', { name, exact: true }).click();
    await expect(version).toHaveCount(0);
  }
});

test('the Android footer uses the space already reserved for system navigation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const cdp = await page.context().newCDPSession(page);
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 48 } });
  await page.goto('/');
  await expect(nav).toHaveCSS('padding-bottom', '56px');
  await mockAndroidBack(page);
  for (const bottom of [48, 24, 0]) {
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } });
    await expect(nav).toHaveCSS('padding-bottom', '8px');
    await expect(nav.getByRole('button', { name: 'Training', exact: true })).toBeInViewport();
  }
});

test('Android Back closes one dialog or view at a time and asks before leaving at the root', async ({ page }) => {
  const back = await mockAndroidBack(page);
  await checkBackNavigation(page, back);
  const root = page.locator('html');
  await page.getByRole('button', { name: /Log body weight/ }).click();
  await back();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await checkExitPrompt(page, back);
  await back();
  await expect(root).not.toHaveAttribute('data-left');
  await page.getByRole('button', { name: 'Leave app' }).click();
  await expect(root).toHaveAttribute('data-left', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Android Back returns from an exercise to the search results', async ({ page }) => {
  const back = await mockAndroidBack(page);
  await goToTraining(page);
  const search = page.getByRole('searchbox');
  const choice = page.getByRole('button', { name: 'Push-Up', exact: true });
  await search.fill('pushup');
  await choice.click();
  await back();
  await expect(search).toHaveValue('pushup');
  await back();
  await expect(search).toHaveValue('');
  await back();
  await expect(page.getByRole('button', { name: 'Plans', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await back();
  await page.getByRole('button', { name: /Train without a plan/ }).click();
  await search.fill('pushup');
  await choice.click();
  await expect(page.locator('.day-workout')).toBeVisible();
  await back();
  await expect(search).toHaveValue('pushup');
  await page.getByRole('button', { name: 'Return to workout' }).click();
  await finishDay(page);
  await expect(search).toHaveCount(0);
  await back();
  await expect(page.getByRole('dialog', { name: 'Leave OpenFit?' })).toBeVisible();
});

test('a free workout supports adding custom exercises, cancelling and going back on Android', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const back = await mockAndroidBack(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const start = async () => {
    await button('Train without a plan').click();
    await page.getByRole('searchbox').fill('pushup');
    await button('Push-Up').click();
  };
  await button('Skip for now').click();
  await start();
  await expect(button('Add exercise')).toHaveCount(0);
  const picker = await openAddExercise(page);
  await expect(picker).toContainText('This workout only');
  await expect(button('Add to plan')).toHaveCount(0);
  await back();
  await expect(picker).toBeHidden();
  await expect(workoutList(page)).toContainText('Push-Up');
  await openAddExercise(page);
  await button('New exercise').click();
  await page.getByLabel('Exercise name').fill('My row');
  await button('Save exercise').click();
  await expect(page.getByRole('heading', { name: 'My row' })).toBeVisible();
  await expect(page.locator('.day-exercise')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await checkWorkoutMenuBack(page, back);
  await back();
  await expect(workoutList(page).locator('strong')).toHaveText(['Push-Up', 'My row']);
  await finishDay(page);
  await start();
  await overview(page);
  await openAddExercise(page);
  await button('My exercises').click();
  await picker.getByRole('button', { name: 'My row' }).click();
  await expect(page.locator('.day-exercise')).toBeVisible();
  await back();
  await expect(workoutList(page)).toBeVisible();
  await expect(workoutList(page).locator('li')).toHaveCount(2);
});

test('Android Back preserves the current set and cannot reopen a finished workout', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-03T12:00:00'));
  const back = await mockAndroidBack(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Settings').click();
  await choosePlan(page, 'bb-upper-lower');
  await back();
  await startDay(page);
  const weight = page.getByRole('group', { name: 'Set 1', exact: true }).getByLabel('Weight in kg');
  await weight.fill('42,');
  await chooseExercise(page, 1);
  await overview(page);
  await button('Settings').click();
  await back();
  await expect(workoutList(page)).toBeVisible();
  await back();
  await expect(page.locator('.day-exercise h2')).toHaveText('Overhand Lat Pulldown');
  await back();
  await expect(workoutList(page)).toBeVisible();
  await back();
  await expect(weight).toHaveValue('42,');
  await back();
  await back();
  await button('Return to workout').click();
  await chooseExercise(page, 0);
  await expect(weight).toHaveValue('42,');
  await weight.fill('42.5');
  await page.getByLabel('Reps', { exact: true }).fill('8');
  await button('Log set').click();
  await finishDay(page);
  await back();
  await expect(page.getByRole('dialog', { name: 'Leave OpenFit?' })).toBeVisible();
});

async function recordEntries(page: Page) {
  await expectTracking(page);
  await save(page, '72.156');
  await expect(row(page, '72.156 kg')).toBeVisible();
  await expect(row(page, '72.156 kg').getByText(/pending|up to date/i)).toHaveCount(0);

  await goToTraining(page);
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('pushup');
  await expect(page.getByRole('button', { name: 'Push-Up', exact: true }).locator('mark')).toHaveText('Push-Up');
  await addExercise(page, 'Front squat');
  await addExercise(page, 'Calf raise');
  await goToDays(page);
  await createDay(page, 'Lower body', ['Calf raise', 'Front squat']);
  await enterSets(page, 'Front squat', [['60', '8']]);
  await settled(page);

  await expect(page.getByRole('banner').getByRole('button')).toHaveText(['Settings']);
  const theme = page.getByRole('button', { name: 'Dark mode' });
  await expect(theme).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings' }).click();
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
  await goToWeight(page);
  await expect(row(page, '72.156 kg')).toBeVisible();
  await progress(page);
  await page.getByLabel('Select exercise').selectOption({ label: 'Front squat' });
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/]);
  await expect(history(page).getByText(/pending|up to date/i)).toHaveCount(0);
  await goToSavedDays(page);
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

  await goToTraining(page);
  await page.getByRole('button', { name: 'New exercise' }).click();
  await page.getByLabel('Exercise name').fill('Push-Up');
  await page.getByRole('button', { name: 'Save exercise' }).click();
  await expect(selected.locator('option:checked')).toHaveText('Push-Up · Custom');
  const customId = await selected.inputValue();
  expect(customId).not.toBe(catalogId);
  await progress(page);
  await expect(history(page).getByRole('article')).toHaveCount(0);
  await goToDays(page);
  await createDay(page, 'Push-up variations', ['Push-Up · Custom']);
  await editDay(page);
  await search.fill('pushup');
  await page.getByRole('checkbox', { name: 'Push-Up', exact: true }).check();
  await page.getByRole('button', { name: 'Save training day' }).click();
  await startDay(page);
  await expect(page.locator('.day-exercise h2')).toHaveText('Push-Up · Custom');
  await expect(await workoutNames(page)).toHaveText(['Push-Up · Custom', 'Push-Up']);
  await chooseExercise(page, 'Push-Up');
  await progress(page);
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
  await expect(editor.getByLabel('Rest (s)')).toHaveCount(0);
  const save = page.getByRole('button', { name: 'Save training day' });
  await expect(sets).toBeEmpty();
  await sets.fill('0');
  await exercise.click();
  await page.getByRole('dialog').getByRole('option', { name: 'Row demo' }).click();
  await reps.fill('10');
  await save.click();
  await expect(exercise.locator('option:checked')).toHaveText('Bench demo');
  await expect(page.getByRole('alert')).toContainText('1 to 30 sets');
  await sets.fill('4');
  await reps.fill('12-8');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('low to high');
  await reps.fill('8');
  await editor.screenshot({ path: testInfo.outputPath('mobile-exercise-targets.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await save.click();
  await page.reload();
  await goToSavedDays(page);
  const lines = page.locator('.plan-targets li');
  await expect(lines.first()).toContainText('4 × 8 reps');
  await expect(lines.last()).toContainText('10 reps');
  await editDay(page);
  await sets.fill('9');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(lines.first()).toContainText('4 × 8 reps');
  await editDay(page);
  await sets.fill('');
  await reps.fill('');
  await page.getByRole('checkbox', { name: 'Row demo' }).uncheck();
  await save.click();
  await expect(page.locator('.plan-targets')).toHaveCount(0);
  await editDay(page);
  await page.getByRole('checkbox', { name: 'Row demo' }).check();
  await exercise.selectOption({ label: 'Row demo' });
  await expect(reps).toBeEmpty();
});

test('edited plan targets preserve round, time and distance prescriptions', async ({ page }) => {
  await page.goto('/');
  await goToDays(page);
  const editor = page.getByRole('group', { name: 'Exercise targets' });
  const change = page.getByRole('button', { name: 'Customize day' });
  const save = page.getByRole('button', { name: 'Save training day' });
  const lines = page.locator('.plan-targets li');
  await choosePlan(page, 'fran');
  await change.click();
  const reps = editor.getByLabel('Reps', { exact: true });
  await expect(reps).toHaveValue('21 / 15 / 9');
  await reps.fill('18 / 12 / 6');
  await save.click();
  await expect(lines.first()).toContainText('18 / 12 / 6 reps · Women 65 lb');
  await expect(lines.last()).toContainText('21 / 15 / 9 reps');
  await editDay(page);
  await reps.fill('');
  await save.click();
  await expect(lines.first()).toContainText('21 / 15 / 9 reps');
  await choosePlan(page, 'helen');
  await change.click();
  await reps.fill('4');
  await save.click();
  await expect(lines.first()).toContainText('4 reps · 400 m');
  await choosePlan(page, 'cf-foundations');
  const wednesday = await expandWeekday(page, 2);
  await wednesday.getByRole('button', { name: 'Edit day for Wednesday' }).click();
  await page.getByLabel('Training day name').fill('Row intervals');
  await page.getByRole('button', { name: 'Save day' }).click();
  const rowing = wednesday.locator('tbody tr').filter({ hasText: 'Rowing Ergometer' });
  await expect(rowing).toContainText('5 min');
  await expect(rowing).toContainText('30 s');
});

test('settings and training days share the active plan and remember its start date', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date('2026-03-30T12:00:00'));
  await page.goto('/');
  const settings = page.getByRole('button', { name: 'Settings' });
  const plan = page.getByLabel(/^(Training plan|Starting template)$/);
  const start = page.getByLabel('Week 1 (week of)');
  await goToDays(page);
  await choosePlan(page, 'bb-upper-lower');
  await expect(plan).toHaveAttribute('value', 'bb-upper-lower');
  await settings.click();
  await expect(plan).toHaveAttribute('value', 'bb-upper-lower');
  await choosePlan(page, 'bb-full-body');
  await start.fill('2026-03-23');
  await expect(start).toHaveValue('2026-03-23');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await goToDays(page);
  await expect(page.locator('.weekday-title strong').first()).toHaveText('Full Body B');
  await page.reload();
  await settings.click();
  await expect(plan).toHaveAttribute('value', 'bb-full-body');
  await expect(start).toHaveValue('2026-03-23');
  await choosePlan(page, '');
  await expect(start).toHaveCount(0);
  await goToDays(page);
  await expect(plan).toHaveAttribute('value', '');
  await expect(page.locator('.weekday-title strong')).toHaveText(Array(7).fill('Rest day'));
});

test('offline plan selection follows alternating weeks, rolling rest days and benchmark variants', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-03-26T12:00:00Z'));
  await page.goto('/');
  await goToDays(page);
  const plan = page.getByLabel(/^(Training plan|Starting template)$/);
  const titles = page.locator('.weekday-title strong');
  const date = page.getByLabel('Training date', { exact: true });
  await choosePlan(page, 'bb-upper-lower');
  await expect(titles.nth(3)).toHaveText('Upper Body B');
  await page.screenshot({ path: testInfo.outputPath('upper-lower-plan.png'), fullPage: true });
  await choosePlan(page, 'bb-full-body');
  await page.getByLabel('Week 1 (week of)').fill('2026-03-24');
  await trainingDate(page, '2026-03-23');
  await expect(titles.nth(0)).toHaveText('Full Body A');
  await trainingDate(page, '2026-03-30');
  await expect(titles.nth(0)).toHaveText('Full Body B');
  await choosePlan(page, 'cf-three-on-one-off');
  await page.getByLabel('Cycle start date').fill('2026-03-26');
  await trainingDate(page, '2026-03-25');
  await expect(titles.nth(2)).toHaveText('Before plan start');
  await trainingDate(page, '2026-03-29');
  await expect(titles.nth(6)).toHaveText('Rest day');
  await home(page);
  await expect(page.locator('.rest-context')).toContainText('Bodyweight Strength and Core Control');
  await goToDays(page);
  await trainingDate(page, '2026-03-30');
  await expect(date).toHaveValue('2026-03-30');
  await expect(titles.nth(0)).toHaveText('Bodyweight Strength and Core Control');
  await trainingDate(page, '2026-04-03');
  const friday = await expandWeekday(page, 4);
  await expect(friday.getByText('20 min', { exact: true })).toBeVisible();
  await choosePlan(page, 'cf-foundations');
  await trainingDate(page, '2026-04-01');
  await startDay(page);
  await expect(await workoutNames(page)).toHaveText(['Rowing Ergometer', 'Bodyweight Squat']);
  await finishDay(page);
  await goToDays(page);
  const rowing = (await expandWeekday(page, 2)).locator('tbody tr').filter({ hasText: 'Rowing Ergometer' });
  await expect(rowing).toContainText('5 min');
  await expect(rowing).toContainText('30 s');
  await choosePlan(page, 'helen');
  const variant = page.getByLabel('Benchmark version');
  await expect(variant).toHaveValue('helen-rx');
  await expect(page.locator('.plan-targets').getByText('400 m', { exact: true })).toBeVisible();
  await variant.click();
  await page.getByRole('dialog').getByRole('option', { name: 'Helen · Beginner' }).click();
  await expect(page.locator('.plan-targets').getByText('200 m', { exact: true })).toBeVisible();
  await startDay(page);
  await expect(await workoutNames(page)).toHaveText(['Running', 'Overhead Kettlebell Swing', 'Jumping Pull-Up']);
  await finishDay(page);
  await goToDays(page);
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('helen-mobile.png'), fullPage: true });
  await choosePlan(page, 'cf-three-on-one-off');
  await expect(page.getByLabel('Cycle start date')).toHaveValue('2026-03-26');
  await page.reload();
  await goToDays(page);
  await expect(plan).toHaveAttribute('value', 'cf-three-on-one-off');
  await expect(page.getByLabel('Cycle start date')).toHaveValue('2026-03-26');
});

test('a planned break allows training, logging and resuming without moving the schedule', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-03-25T12:00:00'));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-upper-lower');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const next = page.locator('.rest-context');
  const recorded = page.getByRole('region', { name: 'Workout history' });
  const count = (n: number) => recorded.getByRole('button', { name: new RegExp(n + ' sets? View sets') });
  await home(page);
  await expect(next).toContainText('Rest day');
  await expect(next).toContainText('Thu');
  await expect(next).toContainText('Upper Body B');
  await page.screenshot({ path: testInfo.outputPath('planned-rest.png'), fullPage: true });
  await page.getByRole('button', { name: /^Upper Body B/ }).click();
  const names = await (await workoutNames(page)).allTextContents();
  await enterSets(page, names[0], [['20', '8']]);
  await enterSets(page, names[1], [['30', '9']]);
  await settled(page);
  await page.reload();
  await expect(page.locator('.day-exercise h2')).toHaveText(names[1]);
  await expect(await workoutNames(page)).toHaveCount(5);
  await finishDay(page);
  await count(2).click();
  await button('Add or edit sets').click();
  await chooseExercise(page, names[0]);
  await button('Reopen exercise').click();
  await expect(button('Edit set 1')).toBeVisible();
  await page.locator('.day-workout').getByLabel('Weight in kg').fill('21');
  await page.getByLabel('Reps', { exact: true }).fill('7');
  await button('Log set').click();
  await finishDay(page);
  await expect(count(3)).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-03-25T14:30:00'));
  await page.getByRole('button', { name: /Train without a plan/ }).click();
  await page.getByRole('searchbox', { name: 'Search exercises' }).fill('ring row');
  await button('Ring Row').click();
  await enterSets(page, 'Ring Row', [['0', '12']]);
  await finishDay(page);
  await expect(count(3)).toBeVisible();
  await expect(count(1)).toBeVisible();
  await expect(next).toContainText('Thu');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('rest-trained.png'), fullPage: true });
  await goToDays(page);
  await trainingDate(page, '2026-03-28');
  await home(page);
  await expect(next).toContainText('Mon');
  await expect(next).not.toContainText('Tomorrow');
  await expect(recorded).toHaveCount(0);
  await goToDays(page);
  await trainingDate(page, '2026-03-22');
  await home(page);
  await page.getByRole('button', { name: /^Upper Body B/ }).click();
  await enterSets(page, names[0], [['15', '10']]);
  await finishDay(page);
  await goToDays(page);
  await trainingDate(page, '2026-03-25');
  await home(page);
  await expect(count(3)).toBeVisible();
  await expect(count(1)).toBeVisible();
});

test('offline bundle records and reopens entries without an API', async ({ context, page, baseURL }) => {
  const pageOrigin = new URL(baseURL!).origin;
  const asset = /^\/(?:assets\/[\w.-]+\.(?:js|css)|icon(?:-dark)?\.svg|_framework\/hybridwebview\.js)?$/;
  const unexpectedRequests: string[] = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET' || url.origin !== pageOrigin || !asset.test(url.pathname) ||
        ['fetch', 'xhr'].includes(request.resourceType())) {
      unexpectedRequests.push(request.url());
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto('/');
  const theme = await recordEntries(page);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /connect-src 'self'(?:;|$)/);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  await page.reload();
  await expectEntries(page, theme);

  await goToWeight(page);
  await row(page, '72.156 kg').getByRole('button', { name: 'Edit', exact: true }).click();
  await save(page, '72.2');
  await page.reload();
  await goToWeight(page);
  await expect(row(page, '72.2 kg')).toBeVisible();
  await expect(row(page, '72.156 kg')).toHaveCount(0);
  await deleteWeight(page, '72.2 kg');
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveCount(0);
  await page.reload();
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveCount(0);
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
  await goToWeight(page);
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
  test.setTimeout(180_000);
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
  const bringToFront = async () => {
    const resolved = await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief',
      '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-p', packageName);
    const activity = resolved.trim().split(/\r?\n/).at(-1)?.trim();
    if (!activity?.startsWith(packageName + '/')) throw new Error('Cannot resolve OpenFit launcher: ' + resolved);
    // Use the launcher's NEW_TASK and RESET_TASK_IF_NEEDED flags to resume the same activity.
    const result = await adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.MAIN',
      '-c', 'android.intent.category.LAUNCHER', '-f', '0x10200000', '-n', activity);
    expect(result).toContain('Status: ok');
  };
  const launch = async () => {
    await shell('am force-stop ' + packageName);
    await bringToFront();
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
    const packageInfo = await shell('dumpsys package ' + packageName);
    expect(packageInfo).not.toContain('android.permission.INTERNET');
    const version = packageInfo.match(/^\s*versionName=(\S+)/m)?.[1];
    expect(version).toBeTruthy();

    let page = await launch();
    expect(await page.evaluate(() => isSecureContext && 'HybridWebView' in window)).toBe(true);
    const keyboardOpen = async () => (await shell('dumpsys input_method | grep mInputShown')).includes('mInputShown=true');
    const back = async () => {
      // Android consumes Back while the soft keyboard is open. Test the app's own Back action after it closes.
      if (await keyboardOpen()) {
        await shell('input keyevent KEYCODE_BACK');
        await expect.poll(keyboardOpen).toBe(false);
      }
      await shell('input keyevent KEYCODE_BACK');
    };
    await test.step('practise two exercises in airplane mode, then start with an empty history', async () => {
      const tour = page.getByRole('region', { name: 'OpenFit tutorial' });
      const tap = (name: string) => tour.getByRole('button', { name, exact: true }).click();
      await tap('4 days a week');
      await tap('Gym');
      await back();
      await expect(tour).toContainText('Where do you usually train?');
      await tap('Gym');
      await tap('Upper / Lower Split');
      await tap('Looks good');
      await tap('Start practice');
      await tap('Log set');
      await tap('Log set');
      await tap('Finish exercise');
      await tap('Seated Cable Row');
      await tap('Log set');
      await tap('Log set');
      await tap('Finish exercise');
      await tap('Finish workout');
      await expect(tour.locator('.set-history li')).toHaveCount(4);
      await tap('Try changing days');
      await tour.getByRole('button', { name: /Lower Body A/ }).click();
      await tap('Next');
      await tap('Review my plan');
      await tap('Continue without a plan');
      await expect(tour).toHaveCount(0);
      await expect(page.getByRole('searchbox', { name: 'Search exercises' })).toBeVisible();
      await back();
      await expect(page.getByRole('region', { name: 'Workout history' })).toHaveCount(0);
    });
    await checkBackNavigation(page, back);
    await checkExitPrompt(page, back);
    const foreground = /(?:topResumedActivity|mResumedActivity)[^\n]*org\.openfit\.offline/;
    expect(await shell('dumpsys activity activities')).toMatch(foreground);
    const footer = page.getByRole('navigation', { name: 'Sections' });
    const footerBottom = async () => {
      const { top } = await webViewOrigin(adb);
      return top + await footer.evaluate(nav => Math.round(nav.getBoundingClientRect().bottom * devicePixelRatio));
    };
    const initialBottom = await footerBottom();
    await back();
    await page.getByRole('button', { name: 'Leave app' }).click();
    await expect.poll(() => shell('dumpsys activity activities')).not.toMatch(foreground);
    await test.step('the footer returns to its original position when the background window grows', async () => {
      const size = (await shell('wm size')).match(/(Physical|Override) size: (\d+)x(\d+)$/);
      if (!size) throw new Error('Cannot read the emulator display size.');
      const [, kind, width, height] = size;
      const smaller = [width, height].map(px => Math.round(Number(px) * 0.8)).join('x');
      try {
        await shell('wm size ' + smaller);
        await bringToFront();
        await expect.poll(footerBottom).toBeLessThan(initialBottom);
        await shell('input keyevent KEYCODE_HOME');
        await expect.poll(() => shell('dumpsys activity activities')).not.toMatch(foreground);
      } finally {
        await shell('wm size ' + (kind === 'Override' ? width + 'x' + height : 'reset'));
      }
      await bringToFront();
      await expect.poll(footerBottom).toBe(initialBottom);
    });
    page = await launch();
    const theme = await recordEntries(page);
    await expect(page.getByText('Version ' + version, { exact: true })).toBeVisible();
    await back();
    await expect(page.locator('.day-exercise')).toBeVisible();
    await checkWorkoutMenuBack(page, back);
    await openAddExercise(page);
    await back();
    await back();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settled(page);
    await progress(page);
    await page.getByRole('button', { name: 'Volume', exact: true }).click();
    const exportButton = page.getByRole('button', { name: 'Export PNG' });
    await exportButton.click();
    await expect.poll(() => shell('dumpsys activity activities')).toMatch(/(?:topResumedActivity|mResumedActivity)[^\n]*documentsui/i);
    await shell('input keyevent KEYCODE_BACK');
    await progress(page);
    await expect(exportButton).toBeEnabled();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await home(page);
    const draft = (screen: Page) => screen.getByRole('group', { name: 'Set 2', exact: true }).getByLabel('Weight in kg');
    await draft(page).fill('62,');
    await settled(page);
    const resumed = await launch();
    await expect(resumed.getByRole('heading', { name: 'Front squat', exact: true })).toBeVisible();
    await expect(draft(resumed)).toHaveValue('62,');
    await expectEntries(resumed, theme);
    await home(resumed);
    const picker = await openAddExercise(resumed);
    await expect(picker.getByRole('button', { name: 'Add to plan' })).toHaveCount(0);
    await picker.getByRole('searchbox').fill('ring row');
    await picker.getByRole('button', { name: 'Ring Row', exact: true }).click();
    await expect(resumed.getByText(/Added for this workout/)).toBeVisible();
    await settled(resumed);
    const updated = await launch();
    await expect(updated.locator('.day-exercise h2')).toHaveText('Ring Row');
    await chooseExercise(updated, 'Front squat');
    await updated.getByRole('button', { name: 'Finish exercise' }).click();
    await updated.getByRole('button', { name: /Discard draft/ }).click();
    await finishDay(updated);
    await startDay(updated);
    await expect(await workoutNames(updated)).toHaveText(['Calf raise', 'Front squat']);
  } finally {
    try {
      if (enabledAirplaneMode) await shell('cmd connectivity airplane-mode disable');
      if (installed) await adb('uninstall', packageName);
    } finally { await device.close(); }
  }
});
