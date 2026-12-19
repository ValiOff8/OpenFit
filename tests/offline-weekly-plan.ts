import { expect, test, type Page } from '@playwright/test';
import { button, choosePlan, expandWeekday, goToDays, home, startDay, workoutNames } from './day-ui';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('a workout from an older template week follows its own day when a repeated session moves', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-push-pull-legs');
  // Older profiles stored the selected template without individual weekly day records.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('openfit-v1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('days', 'readwrite');
    transaction.objectStore('days').clear();
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  });
  await page.reload();
  await startDay(page);
  const names = await workoutNames(page);
  const original = await names.allTextContents();
  await goToDays(page);
  await (await expandWeekday(page, 4)).getByRole('button', { name: 'Move Friday' }).click();
  await page.getByRole('dialog', { name: 'Move Friday to' }).getByRole('button', { name: 'Monday' }).click();
  await expect(page.locator('.weekday-title strong').nth(1)).toContainText('Push');
  await page.reload();

  for (const [index, weekday] of ['Monday', 'Tuesday'].entries()) {
    await goToDays(page);
    const day = await expandWeekday(page, index);
    await day.getByRole('button', { name: 'Edit day for ' + weekday }).click();
    await button(page, 'Remove ' + original[0]).click();
    await button(page, 'Save day').click();
    await expect(day.locator('tbody td:first-child')).toHaveText(original.slice(1));
    await home(page);
    await expect(names).toHaveText(index === 0 ? original : original.slice(1));
  }
});

async function dragExercise(page: Page, from: number, to: number) {
  const list = page.getByRole('list', { name: 'Exercise order' });
  const cards = list.getByRole('listitem');
  await list.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 100));
  const name = cards.nth(from).locator('strong');
  const label = await name.innerText();
  const start = (await name.boundingBox())!;
  const x = Math.round(start.x + start.width / 2);
  const y = Math.round(start.y + start.height / 2);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await expect(cards.nth(from)).toHaveClass(/lifted/);
    const target = (await cards.nth(to).boundingBox())!;
    const endY = Math.round(target.y + target.height * (to < from ? 0.25 : 0.75));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: endY }] });
    const edge = to < from ? to : to + 1;
    if (edge === await cards.count()) await expect(cards.last()).toHaveClass(/insert-after/);
    else await expect(cards.nth(edge)).toHaveClass(/insert-before/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(cards.nth(to).locator('strong')).toHaveText(label);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally { await cdp.detach(); }
}

test('a held Sunday inserts before Friday, carrying its icon and saved exercises through restart', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-11T12:00:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  const titles = page.locator('.weekday-title strong');
  await expect(titles).toHaveText(['Back', 'Chest', 'Legs and Calves', 'Rest day', 'Shoulders', 'Arms', 'Rest day']);
  await (await expandWeekday(page, 6)).getByRole('button', { name: 'Edit day for Sunday' }).tap();
  await page.getByRole('button', { name: 'Make training day' }).tap();
  await page.getByLabel('Training day name').fill('Recovery rows');
  await page.getByRole('button', { name: /Add exercise/ }).tap();
  await page.getByRole('searchbox').fill('ring row');
  await page.getByRole('button', { name: 'Ring Row', exact: true }).tap();
  await page.getByLabel('Reps for Ring Row').fill('7');
  await page.getByLabel('Day icon', { exact: true }).click();
  const icons = page.getByRole('dialog', { name: 'Choose day icon' });
  await expect(icons.locator('section').first().getByRole('button')).toHaveText(['Dumbbell', 'Kettlebell', 'Stopwatch']);
  await expect(icons.locator('section').last().getByRole('button')).toHaveCount(15);
  await page.screenshot({ path: info.outputPath('day-icons.png') });
  await icons.getByRole('button', { name: 'Kettlebell' }).tap();
  await page.getByRole('button', { name: 'Make rest day', exact: true }).tap();
  await page.getByRole('dialog', { name: 'Make Sunday a rest day?' }).getByRole('button', { name: 'Make rest day' }).tap();
  await page.getByRole('button', { name: 'Save day' }).tap();
  const toggles = page.locator('.weekday-toggle');
  await toggles.nth(6).tap();
  await toggles.nth(6).scrollIntoViewIfNeeded();
  const sunday = (await toggles.nth(6).boundingBox())!;
  const friday = (await toggles.nth(4).boundingBox())!;
  const x = Math.round(sunday.x + sunday.width / 2);
  const y = Math.round(sunday.y + sunday.height / 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await expect(page.locator('.weekday.lifted')).toContainText('Sunday');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(friday.y + 3) }] });
  await expect(page.locator('.weekday.insert-before')).toContainText('Friday');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(titles).toHaveText(['Back', 'Chest', 'Legs and Calves', 'Rest day', 'Rest day', 'Shoulders', 'Arms']);
  await expect(toggles.nth(4).locator('.day-icon')).toHaveAttribute('data-icon', 'kettlebell');
  await home(page);
  await expect(page.locator('.rest-context')).toContainText('Shoulders');
  await page.reload();
  await goToDays(page);
  await expect(toggles.nth(4).locator('.day-icon')).toHaveAttribute('data-icon', 'kettlebell');
  await page.setViewportSize({ width: 390, height: 1180 });
  await page.screenshot({ path: info.outputPath('friday-rest-day.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await (await expandWeekday(page, 4)).getByRole('button', { name: 'Edit day for Friday' }).tap();
  await page.getByRole('button', { name: 'Make training day' }).tap();
  await expect(page.getByLabel('Training day name')).toHaveValue('Recovery rows');
  await expect(page.getByLabel('Reps for Ring Row')).toHaveValue('7');
  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await (await expandWeekday(page, 4)).getByRole('button', { name: 'Move Friday' }).click();
  await page.getByRole('dialog', { name: 'Move Friday to' }).getByRole('button', { name: 'Sunday' }).click();
  await expect(titles).toHaveText(['Back', 'Chest', 'Legs and Calves', 'Rest day', 'Shoulders', 'Arms', 'Rest day']);
});

test('an interrupted reorder preserves the entire schedule and can be retried', async ({ page }) => {
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  const titles = page.locator('.weekday-title strong');
  const original = await titles.allTextContents();
  async function moveSunday() {
    await (await expandWeekday(page, 6)).getByRole('button', { name: 'Move Sunday' }).click();
    await page.getByRole('dialog', { name: 'Move Sunday to' }).getByRole('button', { name: 'Friday' }).click();
  }
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      IDBObjectStore.prototype.put = put;
      const request = put.apply(this, args);
      this.transaction.abort();
      return request;
    };
  });
  await moveSunday();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(titles).toHaveText(original);
  await page.reload();
  await goToDays(page);
  await expect(titles).toHaveText(original);
  await moveSunday();
  await expect(titles.nth(4)).toHaveText('Rest day');
  await expect(titles.nth(5)).toHaveText('Shoulders');
});

test('the editor keeps each occurrence independent and preserves a confirmed rest day’s exercises', async ({ page }, info) => {
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-push-pull-legs');
  const friday = page.locator('.weekday').nth(4);
  const day = await expandWeekday(page, 0);
  await day.getByRole('button', { name: 'Edit day for Monday' }).click();
  await page.getByLabel('Training day name').fill('Heavy push');
  await page.getByLabel('Day icon', { exact: true }).click();
  await page.getByRole('dialog', { name: 'Choose day icon' }).getByRole('button', { name: 'Triceps', exact: true }).click();
  await page.getByLabel('Reps for Flat Barbell Bench Press').fill('5-7');
  await page.getByLabel('Sets for Flat Barbell Bench Press').fill('4');
  await dragExercise(page, 0, 1);
  await page.getByRole('button', { name: 'Remove Standing Cable Chest Fly' }).click();
  await page.getByRole('button', { name: /Add exercise/ }).click();
  const picker = page.getByRole('dialog', { name: 'Add exercise' });
  await picker.getByRole('searchbox').fill('ring row');
  await picker.getByRole('button', { name: 'Ring Row', exact: true }).click();
  await expect(page.getByLabel('Rest (s)')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('day-editor.png'), fullPage: true });
  await page.getByRole('button', { name: 'Make rest day', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Make Monday a rest day?' });
  await confirm.getByRole('button', { name: 'Keep training day' }).click();
  await expect(page.getByLabel('Training day name')).toHaveValue('Heavy push');
  await page.getByRole('button', { name: 'Make rest day', exact: true }).click();
  await confirm.getByRole('button', { name: 'Make rest day' }).click();
  await page.getByRole('button', { name: 'Save day' }).click();
  await expect(day.locator('.weekday-title strong')).toHaveText('Rest day');
  await expect(friday.locator('.weekday-title strong')).toContainText('Push · Chest');
  await day.getByRole('button', { name: 'Edit day for Monday' }).click();
  await page.getByRole('button', { name: 'Make training day' }).click();
  await expect(page.getByLabel('Training day name')).toHaveValue('Heavy push');
  await page.getByRole('button', { name: 'Save day' }).click();
  await expect(day.locator('tbody tr').nth(1)).toContainText('Flat Barbell Bench Press');
  await expect(day.locator('tbody tr').nth(1)).toContainText('4 × 5–7');
  await expect(day.locator('tbody tr').last()).toContainText('Ring Row');
  await expect(day.locator('.day-icon')).toHaveAttribute('data-icon', 'triceps');
  await choosePlan(page, 'bb-body-part');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(day.locator('.weekday-title strong')).toHaveText('Heavy push');
  await page.screenshot({ path: info.outputPath('weekly-plan.png'), fullPage: true });
});

test('exercise cards move across the list and keep their targets through cancel, save and restart', async ({ page }) => {
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  const monday = await expandWeekday(page, 0);
  const edit = monday.getByRole('button', { name: 'Edit day for Monday' });
  const original = await monday.locator('tbody td:first-child').allTextContents();
  expect(original).toHaveLength(3);
  const cards = page.getByRole('list', { name: 'Exercise order' }).getByRole('listitem');
  await edit.tap();
  await dragExercise(page, 0, 2);
  await expect(cards.locator('strong')).toHaveText([original[1], original[2], original[0]]);
  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
  await expect(monday.locator('tbody td:first-child')).toHaveText(original);

  await edit.tap();
  await page.getByLabel('Sets for ' + original[2]).fill('5');
  await page.getByLabel('Reps for ' + original[2]).fill('6-8');
  await dragExercise(page, 2, 0);
  await expect(cards.first().getByLabel('Sets for ' + original[2])).toHaveValue('5');
  await expect(cards.first().getByLabel('Reps for ' + original[2])).toHaveValue('6-8');
  await page.getByRole('button', { name: 'Save day' }).tap();
  await expect(monday.locator('tbody tr').first()).toContainText('5 × 6–8');
  await page.reload();
  await goToDays(page);
  await expect(monday.locator('tbody td:first-child')).toHaveText([original[2], original[0], original[1]]);
  await expect(monday.locator('tbody tr').first()).toContainText('5 × 6–8');
});

test('a stationary hold at the edge keeps the exercise in place and a quick swipe scrolls', async ({ page }) => {
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  await (await expandWeekday(page, 0)).getByRole('button', { name: 'Edit day for Monday' }).tap();
  const cards = page.getByRole('list', { name: 'Exercise order' }).getByRole('listitem');
  const names = await cards.locator('strong').allTextContents();
  const grip = cards.last().getByRole('button', { name: 'Move ' + names[2], exact: true });
  await grip.evaluate(el => {
    const box = el.getBoundingClientRect();
    const bottom = document.querySelector('.sections')!.getBoundingClientRect().top;
    window.scrollBy(0, box.top + box.height / 2 - (bottom - 24));
  });
  const box = (await grip.boundingBox())!;
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  const startScroll = await page.evaluate(() => scrollY);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await expect(cards.last()).toHaveClass(/lifted/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await page.evaluate(() => scrollY)).toBe(startScroll);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 25 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 120 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(startScroll);
    await expect(cards.locator('strong')).toHaveText(names);
  } finally { await cdp.detach(); }
});
