import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { _android, expect, test, type Page } from '@playwright/test';
import type { makeExport } from '../client/src/storage/backup';
import { button, choosePlan, finishDay, settled, startDay } from './day-ui';
import { addExercise, setFields } from './training-ui';
import { save } from './weight-ui';

type Export = ReturnType<typeof makeExport>;
const settings = (page: Page) => button(page, 'Settings').click();
const prompt = (page: Page) => page.getByRole('dialog', { name: 'Replace your OpenFit data?' });

async function download(page: Page): Promise<Export> {
  const event = page.waitForEvent('download');
  await button(page, 'Export JSON').click();
  const file = await event;
  expect(file.suggestedFilename()).toBe('openfit-export.json');
  return JSON.parse(await readFile((await file.path())!, 'utf8'));
}

async function chooseFile(page: Page, data: Export | string) {
  const event = page.waitForEvent('filechooser');
  await button(page, 'Import JSON').click();
  await (await event).setFiles({ name: 'openfit-export.json', mimeType: 'application/json',
    buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });
}

async function restore(page: Page, file: Export | string) {
  await chooseFile(page, file);
  await prompt(page).getByRole('button', { name: 'Replace and import' }).click();
  await expect(page.getByText('Data imported.', { exact: true })).toBeVisible({ timeout: 90_000 });
}

test('calorie entries, custom groups and settings round-trip and older exports still restore', async ({ page }) => {
  await page.goto('/');
  await settings(page);
  await page.getByLabel('Daily calorie limit').fill('2150');
  await page.getByLabel('Start hour').selectOption('5');
  await page.getByLabel('Start minute').selectOption('15');
  await button(page, 'Save settings').click();
  await button(page, 'Progress').click();
  await button(page, 'Calories').click();
  await button(page, 'New group').click();
  await page.getByLabel('Group name').fill('Late lunch');
  await button(page, 'Create').click();
  await page.getByLabel('Calories eaten').fill('650');
  await page.getByLabel('Comment').fill('Vegetable curry');
  await button(page, 'Log entry').click();
  await expect(page.getByText('650 kcal logged in Late lunch.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Training', exact: true }).click();
  await settings(page);
  const original = await download(page);
  expect(original.schemaVersion).toBe(2);
  expect(original.calories).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: 'settings', dailyLimit: 2150, dayStartMinutes: 315 }),
    expect.objectContaining({ kind: 'group', name: 'Late lunch' }),
    expect.objectContaining({ kind: 'entry', kcal: 650, group: 'Late lunch', comment: 'Vegetable curry' }),
  ]));
  const { calories, ...older } = original;
  await chooseFile(page, JSON.stringify(older));
  await expect(page.getByText('The OpenFit file contains missing or invalid data.')).toBeVisible();
  await restore(page, JSON.stringify({ ...older, schemaVersion: 1 }));
  expect((await download(page)).calories).toEqual([]);
  await restore(page, original);
  await page.reload();
  await settings(page);
  expect((await download(page)).calories).toEqual(calories);
  await expect(page.getByLabel('Start minute')).toHaveValue('15');
  await chooseFile(page, JSON.stringify({ ...original, calories: [{ id: randomUUID(), kind: 'entry', kcal: -1 }] }));
  await expect(page.getByText('The OpenFit file contains missing or invalid data.')).toBeVisible();
  expect((await download(page)).calories).toEqual(calories);
});

test('one JSON restores a different device, including draft inputs, preferences and stable record IDs', async ({ page, browser, baseURL }) => {
  await page.clock.setFixedTime(new Date('2026-03-30T12:00:00'));
  await page.goto('/');
  await save(page, '78.4');
  await addExercise(page, 'Custom carry');
  await settings(page);
  await button(page, 'Personal data').click();
  await page.getByLabel('Height in cm').fill('178');
  await button(page, 'Save height').click();
  await button(page, 'General').click();
  await choosePlan(page, 'bb-upper-lower');
  await startDay(page);
  await setFields(page, 1).getByLabel('Weight in kg').fill('40');
  await setFields(page, 1).getByLabel('Reps', { exact: true }).fill('8');
  await button(page, 'Log set').click();
  await button(page, 'Use for this workout').click();
  await setFields(page, 2).getByLabel('Reps', { exact: true }).fill('7');
  await settled(page);
  await settings(page);
  await button(page, 'Dark mode').click();
  await page.getByRole('radio', { name: 'Imperial' }).check();
  const original = await download(page);
  expect(original).toMatchObject({ format: 'OpenFit', schemaVersion: 1, profile: { heightCm: 178 },
    settings: { theme: 'dark', units: 'imperial' }, bodyWeight: [{ weightGrams: 78400 }],
    trainingPlans: { preferences: { activeId: 'bb-upper-lower' } } });
  expect(original.exercises.some(e => e.name === 'Custom carry' && e.source === 'custom')).toBe(true);
  expect(original.activeWorkout!.entries[0].suggestion?.estimate).toMatchObject({
    source: { origin: 'first', grams: 40000, reps: 8 }, left: 0, bar: 20, stepSystem: 'metric',
  });
  const invalidReserve = structuredClone(original);
  invalidReserve.activeWorkout!.entries[0].suggestion!.estimate!.left = 4;
  await chooseFile(page, invalidReserve);
  await expect(page.getByText('The OpenFit file contains missing or invalid data.')).toBeVisible();
  expect(JSON.stringify(original)).not.toMatch(/"(stamp|cipher|deviceKey|accountId|wrap|token)":/);
  expect(JSON.stringify(original.trainingPlans.catalogue)).not.toMatch(/"nameDe"|"moderat"|"locker"/);

  const target = await browser.newContext({ baseURL });
  try {
    const restored = await target.newPage();
    await restored.goto('/');
    await save(restored, '91');
    await settings(restored);
    await chooseFile(restored, original);
    await expect(prompt(restored)).toContainText('workout in progress');
    await prompt(restored).getByRole('button', { name: 'Cancel' }).click();
    expect((await download(restored)).bodyWeight.map(w => w.weightGrams)).toEqual([91000]);
    await restore(restored, original);
    await expect(restored.getByRole('radio', { name: 'Imperial' })).toBeChecked();
    await expect(button(restored, 'Dark mode')).toHaveAttribute('aria-pressed', 'true');
    expect({ ...await download(restored), exportedAt: '' }).toEqual({ ...original, exportedAt: '' });
    await restore(restored, original);
    await restored.reload();
    await expect(setFields(restored, 2).getByLabel('Reps', { exact: true })).toHaveValue('7');
    await restored.getByRole('button', { name: /^Estimate ·/ }).click();
    await expect(restored.locator('.working-weight')).toContainText('Est. 1RM');
    await expect(restored.getByRole('combobox', { name: 'Reserve' })).toHaveValue('0');
    await setFields(restored, 2).getByLabel('Weight in lb').fill('100');
    await button(restored, 'Log set').click();
    await finishDay(restored);
    await settings(restored);
    const finished = await download(restored);
    expect(finished.activeWorkout).toBeNull();
    expect(finished.trainingPlans.preferences.weightProfiles).toEqual(original.trainingPlans.preferences.weightProfiles);
    expect(finished.workouts).toHaveLength(1);
    expect(finished.trainingEntries[0].sets.map(s => s.reps)).toEqual([8, 7]);
    expect(finished.bodyWeight).toEqual(original.bodyWeight);
    // A draft's older copy must not overwrite independently edited history on restore.
    original.trainingEntries[0].sets[0].reps = 9;
    await restore(restored, original);
    const amended = await download(restored);
    expect(amended.trainingEntries[0].sets[0].reps).toBe(9);
    expect(Object.values(amended.activeWorkout!.saved)[0].changed).toBe(true);
  } finally { await target.close(); }
});

test('invalid, newer and interrupted imports preserve existing data', async ({ page }) => {
  await page.goto('/');
  await save(page, '72');
  await settings(page);
  const original = await download(page);
  for (const [invalid, message] of [
    ['broken JSON', 'Choose a valid OpenFit JSON file.'],
    [JSON.stringify({ ...original, schemaVersion: 99 }), 'This OpenFit export version is not supported.'],
    [JSON.stringify({ ...original, bodyWeight: [...original.bodyWeight, ...original.bodyWeight] }), 'The OpenFit file contains missing or invalid data.'],
  ]) {
    await chooseFile(page, invalid);
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(prompt(page)).toHaveCount(0);
  }
  await chooseFile(page, { ...original, bodyWeight: [] });
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'vaults') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return put.apply(this, args);
    };
  });
  await prompt(page).getByRole('button', { name: 'Replace and import' }).click();
  await expect(prompt(page).getByRole('alert')).toBeVisible();
  await page.reload();
  await settings(page);
  expect((await download(page)).bodyWeight).toEqual(original.bodyWeight);
});

test('preserves weekly and archived days, legacy targets, weight profiles and ungrouped training', async ({ page }) => {
  await page.goto('/');
  await settings(page);
  const file = await download(page);
  const exerciseId = file.exercises[0].id;
  const dayId = randomUUID();
  const restId = randomUUID();
  file.trainingPlans.preferences = { activeId: 'bb-upper-lower', startDates: { 'bb-upper-lower': '2020-06-08' },
    weightProfiles: { [exerciseId]: { maxGrams: 90000, testedOn: '2021-06-08', reserve: 2,
      reps: 8, rangeKey: '8-10', step: 5, stepSystem: 'imperial' } } };
  file.trainingPlans.days.push({ id: dayId, name: 'Custom training day', weekly: true, exerciseIds: [exerciseId],
    targets: [{ sets: 3, repRange: [8, 10], restSeconds: 90 }] },
    { id: restId, name: 'Rest day', weekly: true, rest: true, exerciseIds: [] });
  file.trainingPlans.schedule = { planId: 'bb-upper-lower', startDate: '2020-06-08', slots: [dayId],
    inactiveSlots: { 'bb-full-body': [restId] } };
  file.trainingEntries.push({ id: randomUUID(), exerciseId, measuredAt: '2020-06-08T17:00:00Z', workoutId: null,
    workoutName: undefined, position: undefined, added: undefined, plannedSets: undefined,
    sets: [{ type: 'warmup', loadGrams: 20000, reps: 12 }, { type: 'working', loadGrams: 42500, reps: 8 }] });
  await restore(page, file);
  await page.reload();
  await settings(page);
  const restored = await download(page);
  expect(restored.trainingPlans).toEqual(file.trainingPlans);
  expect(restored.trainingEntries).toEqual(file.trainingEntries);
});

function tenYearHistory(file: Export) {
  file.bodyWeight = [];
  file.workouts = [];
  file.trainingEntries = [];
  const day = new Date('2016-01-01T10:00:00Z');
  while (day.getUTCFullYear() < 2026) {
    const measuredAt = day.toISOString();
    file.bodyWeight.push({ id: randomUUID(), measuredAt, weightGrams: 75000 });
    const id = randomUUID();
    file.workouts.push({ id, name: 'Daily training' });
    for (let position = 0; position < 5; position++) {
      file.trainingEntries.push({ id: randomUUID(), exerciseId: file.exercises[position].id, measuredAt, workoutId: id,
        workoutName: undefined, position, plannedSets: 3, added: undefined,
        sets: Array.from({ length: 4 }, (_, n) => ({ type: n ? 'working' : 'warmup', reps: 8, loadGrams: n ? 50000 : 20000 })) });
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return file;
}

test('ten years of daily training fit in a single JSON round trip', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await settings(page);
  const file = tenYearHistory(await download(page));
  await restore(page, file);
  const restored = await download(page);
  expect(restored.bodyWeight).toHaveLength(3653);
  expect(restored.workouts).toHaveLength(3653);
  expect(restored.trainingEntries.reduce((n, e) => n + e.sets.length, 0)).toBe(73060);
  const last = file.trainingEntries.at(-1)!;
  expect(restored.trainingEntries.find(e => e.id === last.id)).toMatchObject({ position: 4, sets: last.sets });
});

test('Android saves and restores a JSON file through the system document picker', async () => {
  test.setTimeout(240_000);
  const serial = process.env.OPENFIT_TRANSFER_EMULATOR_SERIAL;
  test.skip(!serial, 'Set OPENFIT_TRANSFER_EMULATOR_SERIAL to a clean test emulator.');
  expect(serial).toMatch(/^emulator-\d+$/);
  const devices = await _android.devices();
  const device = devices.find(item => item.serial() === serial);
  await Promise.all(devices.filter(item => item !== device).map(item => item.close()));
  if (!device) throw new Error('The transfer test emulator is not connected.');
  device.setDefaultTimeout(15_000);
  const app = 'org.openfit.offline';
  const file = 'openfit-test-' + Date.now() + '.json';
  async function tapPickerNode(find: (node: string) => boolean) {
    let bounds: RegExpMatchArray | null = null;
    await expect.poll(async () => {
      const path = '/data/local/tmp/openfit-transfer-picker.xml';
      await device!.shell('uiautomator dump ' + path);
      const xml = (await device!.shell('cat ' + path)).toString();
      const node = xml.match(/<node\b[^>]+>/g)?.find(find);
      bounds = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/) ?? null;
      return !!bounds;
    }, { timeout: 20_000 }).toBe(true);
    const [, x, y, right, bottom] = bounds!;
    await device!.shell('input tap ' + Math.floor((+x + +right) / 2) + ' ' + Math.floor((+y + +bottom) / 2));
  }
  async function saveDocument(page: Page, name: string) {
    await button(page, 'Export JSON').click();
    await tapPickerNode(node => node.includes('class="android.widget.EditText"') && node.includes('documentsui'));
    await device!.shell('input keycombination KEYCODE_CTRL_LEFT KEYCODE_A');
    await device!.shell('input text ' + name);
    await tapPickerNode(node => /text="save"/i.test(node) && node.includes('documentsui'));
    await expect(page.getByText('Data exported.', { exact: true })).toBeVisible({ timeout: 90_000 });
    const path = (await device!.shell('find /storage/emulated/0 -name ' + name + ' -type f 2>/dev/null')).toString().trim();
    expect(path).toMatch(/^\/storage\/emulated\/0\/[\w/.-]+\.json$/);
    return path;
  }
  let installed = false;
  try {
    expect((await device.shell('pm path ' + app)).toString().trim()).toBe('');
    await device.installApk(process.env.OPENFIT_TEST_OFFLINE_APK ?? 'android/bin/Offline/Debug/net10.0-android/org.openfit.offline-Signed.apk');
    installed = true;
    await device.shell('monkey -p ' + app + ' -c android.intent.category.LAUNCHER 1');
    const page = await (await device.webView({ pkg: app }, { timeout: 30_000 })).page();
    await save(page, '71.5');
    await settings(page);
    const path = await saveDocument(page, file);
    const seed = JSON.parse((await device.shell('cat ' + path)).toString()) as Export;
    expect(seed.bodyWeight[0].weightGrams).toBe(71500);
    const history = tenYearHistory(seed);
    await device.push(Buffer.from(JSON.stringify(history)), path);
    await button(page, 'Import JSON').click();
    await tapPickerNode(node => node.includes('text="' + file + '"'));
    await expect(prompt(page)).toContainText('73,060 recorded training sets', { timeout: 90_000 });
    await prompt(page).getByRole('button', { name: 'Replace and import' }).click();
    await expect(page.getByText('Data imported.', { exact: true })).toBeVisible({ timeout: 90_000 });
    const result = await saveDocument(page, 'restored-' + file);
    const restored = JSON.parse((await device.shell('cat ' + result)).toString()) as Export;
    expect(restored.bodyWeight).toHaveLength(3653);
    expect(restored.workouts).toHaveLength(3653);
    expect(restored.trainingEntries.reduce((n, e) => n + e.sets.length, 0)).toBe(73060);
    expect(restored.trainingEntries.at(-1)).toEqual(history.trainingEntries.at(-1));
  } finally {
    if (installed) await device.shell('pm uninstall ' + app);
    await device.close();
  }
});
