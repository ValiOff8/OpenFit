import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { password, pull, register, signIn } from './weight-ui';
import { addExercise, addTraining, goToTraining, history, renameExercise, saveTraining, setFields, trainingChart } from './training-ui';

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
    await expect(local.getByText('Lege deine erste Übung an', { exact: false })).toBeVisible();
    await addExercise(local, 'Rudern mit Hantel');
    await addTraining(local, '2026-03-19T10:00', [['18', '12'], ['24', '8'], ['20', '9']]);
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    expect(uploads.length).toBe(2);
    expect(uploads.join('\n')).not.toMatch(/Rudern|measuredAt|exerciseId|"sets"|"reps"|2026-03-19/);
    const records = await local.request.get('/api/training', { headers: { authorization: token } });
    expect((await records.json()).map((record: { cipher: string }) => record.cipher)).toEqual([
      expect.stringMatching(/^1\./), expect.stringMatching(/^1\./),
    ]);
    const weights = await local.request.get('/api/entries', { headers: { authorization: token } });
    expect(await weights.json()).toEqual([]);

    const chart = trainingChart(local);
    await expect(chart.getByText('1 Trainingseintrag')).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('24 kg', { exact: true })).toBeVisible();
    await expect(history(local).getByRole('listitem')).toHaveCount(3);
    await expect(history(local).getByRole('listitem').nth(1)).toContainText('8 Wiederholungen');
    expect(await local.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await signIn(peer, account);
    await goToTraining(peer);
    await expect(history(peer).getByText('24 kg', { exact: true })).toBeVisible();
    await localContext.setOffline(true);
    await renameExercise(local, 'Rudern lokal');
    await history(local).getByRole('button', { name: 'Training bearbeiten' }).click();
    await setFields(local, 2).getByLabel('Gewicht in kg').fill('26');
    await saveTraining(local);
    await expect(local.getByText('2 Änderungen offen')).toBeVisible();

    await local.reload();
    await signIn(local, account, password);
    await goToTraining(local);
    await expect(local.getByLabel('Übung auswählen').locator('option:checked')).toHaveText('Rudern lokal');
    await expect(history(local).getByText('26 kg', { exact: true })).toBeVisible();
    await expect(local.getByText('2 Änderungen offen')).toBeVisible();

    await renameExercise(peer, 'Rudern am Kabel');
    await history(peer).getByRole('button', { name: 'Training bearbeiten' }).click();
    await setFields(peer, 2).getByLabel('Gewicht in kg').fill('25');
    await setFields(peer, 2).getByLabel('Wiederholungen').fill('10');
    await saveTraining(peer);
    await expect(peer.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await localContext.setOffline(false);
    await expect(local.getByText('2 Konflikte', { exact: true })).toBeVisible({ timeout: 15_000 });
    const exercises = local.getByRole('region', { name: 'Übungen' });
    await expect(exercises.getByText(/Server: Rudern am Kabel/)).toBeVisible();
    await expect(history(local).getByRole('list', { name: 'Lokale Sätze' }).getByText('26 kg', { exact: true })).toBeVisible();
    const onServer = history(local).getByRole('list', { name: 'Sätze auf dem Server' });
    await expect(onServer.getByText('25 kg', { exact: true })).toBeVisible();
    await expect(onServer.getByText('10 Wiederholungen')).toBeVisible();

    await exercises.getByRole('button', { name: 'Serverfassung übernehmen' }).click();
    await history(local).getByRole('button', { name: 'Trainingsfassung bearbeiten' }).click();
    await saveTraining(local, 'Als neue Trainingsfassung speichern');
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await pull(peer);
    await expect(history(peer).getByText('26 kg', { exact: true })).toBeVisible();
    await expect(peer.getByLabel('Übung auswählen').locator('option:checked')).toHaveText('Rudern am Kabel');
    await expect(history(peer).getByRole('listitem')).toHaveCount(3);

    await addTraining(local, '2026-03-22T10:00', [['21', '7'], ['30', '3'], ['18', '10']]);
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await expect(chart.getByText('2 Trainingseinträge')).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('26 kg', { exact: true })).toBeVisible();
    await chart.locator('canvas').press('ArrowRight');
    await expect(chart.getByText('30 kg', { exact: true })).toBeVisible();

    await localContext.setOffline(true);
    const newest = history(local).getByRole('article').filter({ hasText: '30 kg' });
    await newest.getByRole('button', { name: 'Training löschen' }).click();
    await newest.getByRole('button', { name: 'Löschen bestätigen' }).click();
    await expect(history(local).getByText('Gelöscht')).toBeVisible();
    await expect(local.getByText('1 Änderung offen')).toBeVisible();
    await expect(chart.getByText('1 Trainingseintrag')).toBeVisible();
    await localContext.setOffline(false);
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await pull(peer);
    await expect(history(peer).getByText('30 kg', { exact: true })).toHaveCount(0);
    await expect(history(peer).getByText('26 kg', { exact: true })).toBeVisible();
  } finally { await Promise.all([localContext.close(), peerContext.close()]); }
});
