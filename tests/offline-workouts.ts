import { expect, test, type Page } from '@playwright/test';
import { openTraining, sealTraining } from '../client/src/storage/encryption';
import { blankSet, countSets, editSet, isTrainingRecord, maxDayExercises, type TrainingEntry } from '../client/src/features/training/training';
import { beginWorkout, resumeWorkout, updateWorkoutExercises } from '../client/src/features/workouts/workout';
import { chooseExercise, settled, openAddExercise, overview, workoutList, choosePlan, expandWeekday, finishDay, goToDays, trainingDate, home, startDay } from './day-ui';

test.use({ viewport: { width: 360, height: 800 }, timezoneId: 'Europe/Berlin' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const history = (page: Page) => page.getByRole('region', { name: 'Workout history' });
const records = (page: Page) => history(page).getByRole('button', { name: /View sets/ });
const detail = (page: Page) => page.getByRole('dialog', { name: 'Recorded workout' });

async function startMonday(page: Page) {
  await page.clock.setFixedTime(new Date('2026-11-30T17:30:00+01:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-upper-lower');
  await startDay(page);
}
async function set(page: Page, kg: number, reps: number) {
  const editor = page.locator('.current-set');
  await editor.getByLabel('Weight in kg').fill(String(kg));
  await editor.getByLabel('Reps', { exact: true }).fill(String(reps));
  await button(page, 'Log set').click();
  await settled(page);
}

async function failNextWrite(page: Page) {
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      IDBObjectStore.prototype.put = put;
      const result = put.apply(this, args);
      this.transaction.abort();
      return result;
    };
  });
}

test('rest time starts with a new set and resets between sets', async ({ page }) => {
  await startMonday(page);
  const timer = page.getByRole('timer', { name: 'Rest time' });
  await expect(timer).toHaveCount(0);
  await set(page, 40, 8);
  await expect(timer).toHaveText('Rest 0:00');
  await page.clock.setFixedTime(new Date('2026-11-30T17:31:03+01:00'));
  await expect(timer).toHaveText('Rest 1:03');
  await set(page, 40, 7);
  await expect(timer).toHaveText('Rest 0:00');
  await button(page, 'Finish exercise').click();
  await expect(timer).toHaveCount(0);
});

test('editing the active plan day updates the workout and keeps logged sets, partial input and workout-only additions', async ({ page }) => {
  await startMonday(page);
  const list = await overview(page);
  const [finished, partial, untouched, first, second] = await list.locator('strong').allTextContents();
  await chooseExercise(page, finished);
  await set(page, 40, 8);
  await button(page, 'Finish exercise').click();
  await chooseExercise(page, partial);
  await page.getByLabel('Weight in kg').fill('32,');
  const picker = await openAddExercise(page);
  await picker.getByRole('searchbox').fill('ring row');
  await button(page, 'Ring Row').click();
  await chooseExercise(page, untouched);

  await goToDays(page);
  const monday = await expandWeekday(page, 0);
  await monday.getByRole('button', { name: 'Edit day for Monday' }).click();
  for (const name of [finished, partial, untouched]) await button(page, 'Remove ' + name).click();
  await button(page, 'Move ' + second).click();
  await button(page, '1 · ' + first).click();
  await page.getByLabel('Sets for ' + second).fill('5');
  await page.getByRole('button', { name: /Add exercise/ }).click();
  await page.getByRole('searchbox').fill('dead bug');
  await button(page, 'Dead Bug').click();
  await button(page, 'Save day').click();
  await expect(monday.locator('tbody td:first-child')).toHaveText([second, first, 'Dead Bug']);
  await home(page);

  const expected = [second, first, 'Dead Bug', finished, partial, 'Ring Row'];
  await expect(list.locator('strong')).toHaveText(expected);
  await expect(list.getByRole('button').filter({ hasText: second })).toContainText('5 ×');
  await expect(list.getByRole('button').filter({ hasText: finished })).toContainText('Finished · 1 of');
  await expect(list.getByRole('button', { name: /Ring Row/ })).toContainText('Added for this workout');
  await chooseExercise(page, partial);
  await expect(page.getByLabel('Weight in kg')).toHaveValue('32,');
  await settled(page);
  await page.reload();
  await expect(page.getByLabel('Weight in kg')).toHaveValue('32,');
  await expect((await overview(page)).locator('strong')).toHaveText(expected);
  await chooseExercise(page, finished);
  await expect(page.getByRole('list', { name: 'Logged sets' })).toContainText('40 kg × 8');
  await finishDay(page);
  await records(page).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/40 kg.*8 reps/]);
  await button(page, 'Close').click();
  await startDay(page);
  await expect((await overview(page)).locator('strong')).toHaveText([second, first, 'Dead Bug']);
});

test('removing the last planned exercise leaves an empty workout that can still be used', async ({ page }) => {
  await startMonday(page);
  await goToDays(page);
  const monday = await expandWeekday(page, 0);
  await monday.getByRole('button', { name: 'Edit day for Monday' }).click();
  const remove = page.getByRole('button', { name: /^Remove / });
  while (await remove.count()) await remove.first().click();
  await button(page, 'Save day').click();
  await expect(monday).toContainText('No exercises yet.');
  await page.reload();
  await expect(workoutList(page).getByRole('listitem')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No exercises planned' })).toBeVisible();
  const picker = await openAddExercise(page);
  await picker.getByRole('searchbox').fill('ring row');
  await button(page, 'Ring Row').click();
  await set(page, 0, 12);
  await finishDay(page);
  await expect(records(page)).toHaveText(/1 set/);
});

test('a full plan reserves places for started and manual exercises and never duplicates an addition', () => {
  const plan = Array.from({ length: maxDayExercises }, (_, i) => ({ id: crypto.randomUUID(), name: 'Exercise ' + i, targets: [] }));
  const extra = { id: crypto.randomUUID(), name: 'Extra', targets: [] };
  const workout = beginWorkout('Back', [extra, plan[0], plan.at(-1)!]);
  const [manual, overlap, started] = workout.entries;
  manual.added = overlap.added = true;
  started.inputs = [{ ...blankSet(), reps: '6' }];

  updateWorkoutExercises(workout, plan);
  expect(workout.entries.map(entry => entry.id)).toEqual([...plan.slice(0, -2).map(item => item.id), started.id, extra.id]);
  expect(workout.entries[0]).toBe(overlap);
  updateWorkoutExercises(workout, []);
  expect(workout.entries).toEqual([overlap, started, manual]);
});

test('old encrypted sets stay working sets and a full set of warm-ups round-trips', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const id = crypto.randomUUID();
  const old: TrainingEntry = { kind: 'session', exerciseId: id, measuredAt: new Date().toISOString(),
    sets: [{ grams: 500000, reps: 1000 }] };
  const full: TrainingEntry = { ...old, workout: { id, name: '\u0001'.repeat(64), position: 99, plannedSets: 30 },
    sets: Array.from({ length: 30 }, () => ({ ...old.sets[0], warmup: true })) };
  for (const entry of [old, full]) {
    const cipher = await sealTraining(key, 'device', id, entry);
    expect(await openTraining(key, 'device', id, cipher)).toEqual(entry);
  }
  expect(isTrainingRecord({ ...full, sets: [{ ...full.sets[0], warmup: 'true' }] })).toBe(false);
});

test('completion stays on its date after navigation and restart, even with two identical timestamps', async ({ page }, info) => {
  await startMonday(page);
  await set(page, 70, 8);
  await chooseExercise(page, 1);
  await set(page, 50, 12);
  await finishDay(page);
  const workouts = records(page);
  await expect(workouts).toHaveText(/Workout complete.*17:30.*Upper Body A.*2 sets/);
  await goToDays(page);
  await trainingDate(page, '2026-12-01');
  await home(page);
  await expect(page.getByRole('button', { name: /Lower Body A.*Scheduled/ })).toBeVisible();
  await expect(history(page)).toHaveCount(0);
  await page.reload();
  await expect(workouts).toHaveCount(1);
  await startDay(page);
  await set(page, 80, 5);
  await finishDay(page);
  await page.reload();
  await expect(workouts).toHaveCount(2);
  await page.screenshot({ path: info.outputPath('completed.png') });
  await workouts.filter({ hasText: '2 sets' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/70 kg.*8 reps/, /50 kg.*12 reps/]);
  await button(page, 'Add or edit sets').click();
  await button(page, 'Workout options').click();
  await button(page, 'Log past entry').click();
  await page.getByLabel('Workout date and time').fill('2026-11-29T09:00');
  await expect(page.locator('.workout-name time')).toContainText('29 Nov 2026, 09:00');
  await finishDay(page);
  await expect(workouts).toHaveText(/09:00.*2 sets/);
  await page.reload();
  await expect(workouts).toHaveText(/17:30.*1 set/);
  await button(page, 'Progress').click();
  await page.getByRole('group', { name: 'Progress', exact: true }).getByRole('button', { name: 'Training' }).click();
  await button(page, 'Overall').click();
  await expect(workouts).toHaveCount(2);
  await workouts.filter({ hasText: '1 set' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/80 kg.*5 reps/]);
});

test('choose any plan day today, finish short, add an extra and keep a new exercise out of the plan', async ({ page }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-01T17:30:00+01:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  await home(page);
  const days = page.getByRole('list', { name: 'Training days' });
  const backDay = days.getByRole('button', { name: /^Back / });
  await expect(days.getByRole('button', { name: /^Chest / })).toContainText('Scheduled');
  await expect(backDay).not.toContainText('Scheduled');
  await page.screenshot({ path: info.outputPath('days.png') });
  await backDay.click();
  const list = workoutList(page);
  const original = ['Overhand Lat Pulldown', 'Seated Cable Row', 'Bench-Supported Single-Arm Dumbbell Row'];
  await expect(list.locator('strong')).toHaveText(original);
  await chooseExercise(page, original[1]);
  await expect(button(page, 'Warm-up')).toHaveCount(0);
  await set(page, 50, 10);
  await set(page, 50, 8);
  await expect(button(page, 'Add extra set')).toHaveCount(0);
  await button(page, 'Finish exercise').click();
  await expect(list).toContainText('Finished · 2 of 3 sets');
  await chooseExercise(page, original[0]);
  await page.getByRole('button', { name: /Add one-rep max/ }).click();
  await page.getByRole('dialog').getByLabel('One-rep max').fill('80');
  await page.getByLabel('Rep target').fill('10');
  await button(page, 'Save estimate').click();
  await expect(page.locator('.working-weight')).toContainText('65 kg for 10 reps');
  await page.screenshot({ path: info.outputPath('estimate.png') });
  await button(page, 'Use 65 kg · Estimate').click();
  await expect(page.getByRole('textbox', { name: 'Weight in kg' })).toHaveValue('65');
  await expect(page.getByLabel('Reps', { exact: true })).toBeEmpty();
  for (const r of [10, 10, 9, 8]) await set(page, 60, r);
  await button(page, 'Add extra set').click();
  await set(page, 40, 10);
  await button(page, 'Finish exercise').click();
  await expect(button(page, 'Finish workout')).toBeInViewport();
  await button(page, 'Finish workout').click();
  await button(page, 'Keep training').click();
  await chooseExercise(page, 2);
  await button(page, 'Skip exercise').click();
  await settled(page);
  await page.reload();
  await expect(button(page, 'Finish workout')).toBeVisible();
  await page.screenshot({ path: info.outputPath('ready.png') });
  const picker = await openAddExercise(page);
  await expect(picker.getByRole('button', { name: 'Add to plan' })).toHaveCount(0);
  await picker.getByRole('searchbox').fill('ring row');
  await button(page, 'Ring Row').click();
  await expect(page.locator('.day-exercise')).toContainText('No set target');
  await set(page, 0, 8);
  await button(page, 'Finish exercise').click();
  await button(page, 'Finish workout').click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary).toContainText('8 sets including 1 extra');
  await expect(summary).toContainText('Skipped');
  await expect(summary).toContainText('1 Dec 2026');
  await page.screenshot({ path: info.outputPath('summary.png') });
  await button(page, 'Back to training').click();
  await page.reload();
  await records(page).click();
  await expect(detail(page)).toContainText('2 of 3 sets');
  await expect(detail(page)).toContainText('4 of 4 sets + 1 extra');
  await expect(detail(page)).toContainText('Added for this workout');
  await button(page, 'Close').click();
  await backDay.click();
  await expect(list.locator('strong')).toHaveText(original);
  await chooseExercise(page, 0);
  await expect(button(page, 'Use 60 kg · Last match')).toBeVisible();
});

test('switch from Back to Chest mid-workout and finish with open exercises', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T17:30:00+01:00'));
  await page.goto('/');
  await goToDays(page);
  await choosePlan(page, 'bb-body-part');
  await trainingDate(page, '2026-11-28');
  await home(page);
  await page.getByRole('list', { name: 'Training days' }).getByRole('button', { name: /^Back / }).click();
  await chooseExercise(page, 'Seated Cable Row');
  await set(page, 50, 8);
  await page.getByLabel('Reps', { exact: true }).fill('6');
  await overview(page);
  const picker = page.getByRole('dialog', { name: 'Change training day' });
  await button(page, 'Change day').click();
  await expect(picker).toContainText('keeps its logged sets in history');
  await expect(picker).toContainText('Unlogged sets and edits');
  await expect(picker.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
  await button(page, 'Keep training').click();
  await chooseExercise(page, 'Seated Cable Row');
  await expect(page.getByLabel('Reps', { exact: true })).toHaveValue('6');
  await overview(page);
  await settled(page);
  await page.reload();
  await button(page, 'Change day').click();
  await settled(page);
  await failNextWrite(page);
  await picker.getByRole('button', { name: 'Chest', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(workoutList(page)).toContainText('Seated Cable Row');
  await button(page, 'Change day').click();
  await picker.getByRole('button', { name: 'Chest', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chest', exact: true })).toBeVisible();
  await settled(page);
  await page.reload();
  await expect(workoutList(page)).not.toContainText('Seated Cable Row');
  await chooseExercise(page, 0);
  await set(page, 60, 10);
  await overview(page);
  await button(page, 'Finish workout').click();
  const finish = page.getByRole('dialog', { name: 'Finish workout?' });
  await finish.getByRole('button', { name: 'Finish workout' }).click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary).toContainText('28 Nov 2026');
  await expect(summary).toContainText('1 set');
  await expect(summary).toContainText('Skipped');
  await button(page, 'Back to training').click();
  await expect(records(page)).toHaveCount(2);
  await records(page).filter({ hasText: 'Back' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/50 kg.*8 reps/]);
  await button(page, 'Close').click();
  await records(page).filter({ hasText: 'Chest' }).click();
  await expect(detail(page).getByRole('listitem')).toHaveText([/60 kg.*10 reps/]);
});

test('a complete draft survives a switch, an edit and a restart without counting twice', async ({ page }) => {
  await startMonday(page);
  await set(page, 50, 9);
  const weight = page.getByRole('textbox', { name: 'Weight in kg' });
  const reps = page.getByLabel('Reps', { exact: true });
  await weight.fill('55');
  await reps.fill('8');
  await chooseExercise(page, 1);
  await chooseExercise(page, 0);
  await expect(page.locator('.logged-sets li')).toHaveCount(1);
  await button(page, 'Edit set 1').click();
  await weight.fill('51');
  await button(page, 'Save changes').click();
  await settled(page);
  await page.reload();
  await expect(weight).toHaveValue('55');
  await expect(reps).toHaveValue('8');
  await button(page, 'Finish exercise').click();
  await button(page, 'Keep editing').click();
  await button(page, 'Finish exercise').click();
  await button(page, 'Log set & finish exercise').click();
  await expect(workoutList(page)).toContainText('Finished · 2 of 3');
  await chooseExercise(page, 0);
  await button(page, 'Reopen exercise').click();
  await expect(weight).toHaveValue('55');
  await expect(reps).toBeEmpty();
  await expect(page.locator('.logged-sets li')).toHaveText([/51 kg × 9/, /55 kg × 8/]);
});

test('upgrading a workout keeps saved sets, legacy warm-ups and pending edits distinct', () => {
  const id = crypto.randomUUID(), workoutId = crypto.randomUUID(), startedAt = new Date().toISOString();
  const sets = [{ grams: 25000, reps: 10, warmup: true as const }, { grams: 50000, reps: 9 }];
  const entries = sets.map(editSet);
  entries[1].reps = '';
  const resumed = resumeWorkout({
    version: 1, selected: id, name: 'Back', startedAt, date: null,
    entries: [{ name: 'Row', targets: [], id, workoutId, cursor: entries[1].id, sets: entries }],
    saved: { [workoutId]: { entry: { kind: 'session', exerciseId: id, measuredAt: startedAt, sets },
      stamp: 'old', setIds: entries.map(s => s.id) } },
  });
  const row = resumed.entries[0];
  expect(countSets(row.sets)).toEqual({ working: 1, warmups: 1 });
  expect(row.sets[1].reps).toBe('9');
  expect(row.inputs).toEqual([entries[1]]);
});

test('a failed finish keeps the workout ready after restart', async ({ page }) => {
  await startMonday(page);
  await set(page, 30, 10);
  await button(page, 'Finish exercise').click();
  await button(page, 'Workout options').click();
  await button(page, 'Skip unstarted exercises').click();
  await settled(page);
  await failNextWrite(page);
  await button(page, 'Finish workout').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Finish workout')).toBeVisible();
  await finishDay(page);
  await expect(records(page)).toHaveText(/1 set/);
});
