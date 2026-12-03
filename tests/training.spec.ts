import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { password, pull, register, signIn } from './weight-ui';
import { progress, logPast, addExercise, addTraining, goToTraining, history, renameExercise, saveTraining, setFields, trainingChart } from './training-ui';

test('logging and editing workouts adds a blank row after each complete set', async ({ page }) => {
  await register(page, 'fit-' + randomUUID().slice(0, 12));
  await goToTraining(page);
  await addExercise(page, 'Squat');
  await logPast(page);

  const first = setFields(page, 1);
  const second = setFields(page, 2);
  const reps = first.getByLabel('Reps');
  await first.getByLabel('Weight in kg').fill('60');
  await reps.fill('0');
  await expect(second).toHaveCount(0);
  await reps.fill('8');
  await expect(second.getByLabel('Weight in kg')).toBeEmpty();
  await expect(reps).toBeFocused();

  await second.getByLabel('Weight in kg').fill('65');
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('alert')).toContainText('1 to 1,000 reps per set.');
  await expect(history(page).getByRole('article')).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove set 2' }).click();
  await expect(second.getByLabel('Weight in kg')).toBeEmpty();
  await saveTraining(page);
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/]);

  await history(page).getByRole('button', { name: 'Edit workout' }).click();
  await second.getByLabel('Weight in kg').fill('65');
  await second.getByLabel('Reps').fill('5');
  await expect(setFields(page, 3).getByLabel('Reps')).toBeEmpty();
  await saveTraining(page);
  await expect(history(page).getByRole('listitem')).toHaveText([/60 kg.*8 reps/, /65 kg.*5 reps/]);
});

test('encrypted training survives browser offline restart and syncs exercise and set conflicts', async ({ browser, baseURL }) => {
  const localContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 850 } });
  const peerContext = await browser.newContext({ baseURL });
  try {
    const local = await localContext.newPage();
    const peer = await peerContext.newPage();
    const account = 'fit-' + randomUUID().slice(0, 12);
    const uploads: string[] = [];
    let token = '';
    local.on('request', request => {
      if (request.url().endsWith('/api/training/changes')) uploads.push(request.postData() ?? '');
      if (request.url().endsWith('/api/training')) token = request.headers().authorization;
    });
    await register(local, account);
    await local.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => local.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goToTraining(local);
    await expect(local.getByRole('searchbox', { name: 'Search exercises' })).toBeVisible();
    await addExercise(local, 'Dumbbell row');
    await addTraining(local, '2026-03-19T10:00', [['18', '12'], ['24', '8'], ['20', '9']]);
    await expect(local.getByText('Synced', { exact: true })).toBeVisible();
    expect(uploads.length).toBe(2);
    expect(uploads.join('\n')).not.toMatch(/Rudern|measuredAt|exerciseId|"sets"|"reps"|2026-03-19/);
    const records = await local.request.get('/api/training', { headers: { authorization: token } });
    expect((await records.json()).map((record: { cipher: string }) => record.cipher)).toEqual([
      expect.stringMatching(/^1\./), expect.stringMatching(/^1\./),
    ]);
    const weights = await local.request.get('/api/entries', { headers: { authorization: token } });
    expect(await weights.json()).toEqual([]);

    const chart = trainingChart(local);
    await expect(chart.getByText('1 workout')).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('24 kg', { exact: true })).toBeVisible();
    await expect(history(local).getByRole('listitem')).toHaveCount(3);
    await expect(history(local).getByRole('listitem').nth(1)).toContainText('8 reps');
    expect(await local.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await signIn(peer, account);
    await progress(peer);
    await expect(history(peer).getByText('24 kg', { exact: true })).toBeVisible();
    await localContext.setOffline(true);
    await renameExercise(local, 'Local row');
    await progress(local);
    await history(local).getByRole('button', { name: 'Edit workout' }).click();
    await setFields(local, 2).getByLabel('Weight in kg').fill('26');
    await saveTraining(local);
    await expect(local.getByText('2 pending changes')).toBeVisible();

    await local.reload();
    await signIn(local, account, password);
    await progress(local);
    await expect(local.getByLabel('Select exercise').locator('option:checked')).toHaveText('Local row');
    await expect(history(local).getByText('26 kg', { exact: true })).toBeVisible();
    await expect(local.getByText('2 pending changes')).toBeVisible();

    await renameExercise(peer, 'Cable row');
    await progress(peer);
    await history(peer).getByRole('button', { name: 'Edit workout' }).click();
    await setFields(peer, 2).getByLabel('Weight in kg').fill('25');
    await setFields(peer, 2).getByLabel('Reps').fill('10');
    await saveTraining(peer);
    await expect(peer.getByText('Synced', { exact: true })).toBeVisible();
    await localContext.setOffline(false);
    await expect(local.getByText('2 conflicts', { exact: true })).toBeVisible({ timeout: 15_000 });
    await goToTraining(local);
    const exercises = local.getByRole('region', { name: 'Exercises' });
    await expect(exercises.getByText(/Server: Cable row/)).toBeVisible();
    await progress(local);
    await expect(history(local).getByRole('list', { name: 'Local sets' }).getByText('26 kg', { exact: true })).toBeVisible();
    const onServer = history(local).getByRole('list', { name: 'Server sets' });
    await expect(onServer.getByText('25 kg', { exact: true })).toBeVisible();
    await expect(onServer.getByText('10 reps')).toBeVisible();

    await goToTraining(local);
    await exercises.getByRole('button', { name: 'Use server version' }).click();
    await progress(local);
    await history(local).getByRole('button', { name: 'Edit workout version' }).click();
    await saveTraining(local, 'Save as new workout version');
    await expect(local.getByText('Synced', { exact: true })).toBeVisible();
    await pull(peer);
    await expect(history(peer).getByText('26 kg', { exact: true })).toBeVisible();
    await expect(peer.getByLabel('Select exercise').locator('option:checked')).toHaveText('Cable row');
    await expect(history(peer).getByRole('listitem')).toHaveCount(3);

    await addTraining(local, '2026-03-22T10:00', [['21', '7'], ['30', '3'], ['18', '10']]);
    await expect(local.getByText('Synced', { exact: true })).toBeVisible();
    await expect(chart.getByText('2 workouts')).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('26 kg', { exact: true })).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('30 kg', { exact: true })).toBeVisible();
    await expect(chart.getByText('+4 kg', { exact: true })).toBeVisible();

    await chart.getByRole('button', { name: 'Volume', exact: true }).click();
    const volume = local.getByRole('region', { name: 'Training volume' });
    await expect(volume.getByText('-187 kg', { exact: true })).toBeVisible();
    await volume.locator('canvas').press('ArrowRight');
    await expect(volume.getByText('604 kg', { exact: true })).toBeVisible();
    await volume.locator('canvas').press('ArrowRight');
    await expect(volume.getByText('417 kg', { exact: true })).toBeVisible();

    await volume.getByRole('button', { name: 'Reps', exact: true }).click();
    const reps = local.getByRole('region', { name: 'Total reps' });
    await expect(reps.getByText('-9 reps', { exact: true })).toBeVisible();
    await reps.locator('canvas').press('ArrowLeft');
    await expect(reps.getByText('20 reps', { exact: true })).toBeVisible();

    await reps.getByRole('button', { name: 'Sets', exact: true }).click();
    const sets = local.getByRole('region', { name: 'Total sets' });
    await expect(sets.getByText('0 sets', { exact: true })).toBeVisible();
    await sets.locator('canvas').press('ArrowLeft');
    await expect(sets.getByText('3 sets', { exact: true })).toBeVisible();
    await sets.getByRole('button', { name: 'Volume', exact: true }).click();

    await localContext.setOffline(true);
    const newest = history(local).getByRole('article').filter({ hasText: '30 kg' });
    await newest.getByRole('button', { name: 'Delete workout' }).click();
    await newest.getByRole('button', { name: 'Confirm deletion' }).click();
    await expect(history(local).getByText('Deleted')).toBeVisible();
    await expect(local.getByText('1 pending change')).toBeVisible();
    await expect(volume.getByText('1 workout')).toBeVisible();
    await expect(volume.getByText('Change in range')).toHaveCount(0);
    await localContext.setOffline(false);
    await expect(local.getByText('Synced', { exact: true })).toBeVisible();
    await pull(peer);
    await expect(history(peer).getByText('30 kg', { exact: true })).toHaveCount(0);
    await expect(history(peer).getByText('26 kg', { exact: true })).toBeVisible();
  } finally { await Promise.all([localContext.close(), peerContext.close()]); }
});
