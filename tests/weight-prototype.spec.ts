import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { nextPassword, password, pull, register, resetPassword, row, save, signIn } from './weight-ui';

test('encrypted weight survives offline restart, upload retry, conflicts and recovery', async ({ browser }, testInfo) => {
  const name = 'fit-' + randomUUID().slice(0, 12);
  const scope = testInfo.project.use.baseURL!;
  const contexts = await Promise.all([0, 1, 2, 3].map(() => browser.newContext({ baseURL: scope })));
  const [offlineDevice] = contexts;
  const [phone, web, restored, outsider] = await Promise.all(contexts.map(context => context.newPage()));
  await phone.setViewportSize({ width: 390, height: 780 });
  try {
    let phoneToken = '';
    phone.on('request', request => {
      if (request.url().endsWith('/api/entries')) phoneToken = request.headers().authorization ?? phoneToken;
    });
    const recoveryCode = await register(phone, name);
    await phone.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => phone.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await save(phone, '73,517');
    await expect(row(phone, '73,517 kg')).toBeVisible();
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible();

    await signIn(web, name);
    await expect(row(web, '73,517 kg')).toBeVisible();
    const snapshot = await phone.request.get('/api/entries', { headers: { authorization: phoneToken } });
    expect(snapshot.ok()).toBe(true);
    const original = (await snapshot.json())[0];
    expect(original.cipher).toMatch(/^1\.[A-Za-z0-9_-]{16}\./);
    expect(JSON.stringify(original)).not.toMatch(/73517|2026-03-22|grams/);

    await offlineDevice.setOffline(true);
    await phone.reload();
    await signIn(phone, name);
    await expect(row(phone, '73,517 kg')).toBeVisible();
    await row(phone, '73,517 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(phone, '74,2');
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toBeVisible();
    // Recreate a profile from the old version with an encrypted, unsent change.
    const stored = await phone.evaluate(async username => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('openfit-v1');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<string>((resolve, reject) => {
          const transaction = db.transaction('vaults', 'readwrite', { durability: 'strict' });
          const store = transaction.objectStore('vaults');
          const request = store.get(username);
          transaction.onabort = () => reject(transaction.error ?? new Error('Vault fixture transaction aborted'));
          transaction.oncomplete = () => resolve(JSON.stringify(request.result));
          request.onsuccess = () => {
            if (!request.result) { transaction.abort(); return; }
            localStorage.setItem('openfit-v1:' + username, JSON.stringify(request.result));
            store.delete(username);
          };
        });
      } finally { db.close(); }
    }, name);
    expect(stored).toContain('"draft":{"cipher":"1.');
    expect(stored).not.toMatch(/74200|grams|start-example-98271/);
    await phone.reload();
    await signIn(phone, name);
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toBeVisible();
    expect(await phone.evaluate(username => localStorage.getItem('openfit-v1:' + username), name)).toBeNull();

    await save(web, '70');
    await expect(web.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await offlineDevice.setOffline(false);
    await expect(row(phone, '70 kg')).toBeVisible();
    await expect(row(phone, '74,2 kg').getByText('Ausstehend')).toHaveCount(0);
    await pull(web);
    await expect(row(web, '74,2 kg')).toBeVisible();

    // Replay the exact acknowledged request to model a lost response after the database commit.
    const outgoing = phone.waitForRequest(request => request.url().endsWith('/entries/changes'));
    await row(phone, '74,2 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(phone, '74,3');
    const captured = await outgoing;
    await expect(phone.getByText('Synchronisiert', { exact: true })).toBeVisible();
    const headers = { authorization: captured.headers().authorization };
    const repeated = await phone.request.post('/api/entries/changes', { headers, data: captured.postDataJSON() });
    expect(repeated.ok()).toBe(true);
    expect((await repeated.json()).version).toBe(3);
    const currentEntries = await (await phone.request.get('/api/entries', { headers })).json();
    expect(currentEntries.find((entry: {id: string}) => entry.id === original.id).version).toBe(3);

    await pull(web);
    await offlineDevice.setOffline(true);
    await row(phone, '74,3 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(phone, '75');
    await row(web, '74,3 kg').getByRole('button', { name: 'Löschen', exact: true }).click();
    await row(web, '74,3 kg').getByRole('button', { name: 'Löschen bestätigen' }).click();
    await expect(row(web, '74,3 kg')).toHaveCount(0);
    await expect(web.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await offlineDevice.setOffline(false);
    await expect(row(phone, '75 kg').getByText('Konflikt · Server: gelöscht')).toBeVisible();
    await row(phone, '75 kg').getByRole('button', { name: 'Serverfassung übernehmen' }).click();
    await expect(row(phone, '75 kg')).toHaveCount(0);

    await phone.getByRole('button', { name: 'Passwort ändern' }).click();
    await phone.getByLabel('Aktuelles Passwort').fill(password);
    await phone.getByLabel('Neues Passwort', { exact: true }).fill(nextPassword);
    await phone.getByRole('button', { name: 'Neues Passwort speichern' }).click();
    await expect(phone.getByRole('button', { name: 'Passwort ändern' })).toBeVisible();
    await expect(row(phone, '70 kg')).toBeVisible();

    await restored.goto('/');
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await restored.getByLabel('Benutzername').fill(name);
    await restored.getByLabel('Wiederherstellungscode').fill(recoveryCode);
    await restored.getByLabel('Neues Passwort').fill(resetPassword);
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    const newCode = await restored.getByTestId('recovery-code').textContent();
    expect(newCode).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(newCode).not.toBe(recoveryCode);
    await restored.getByRole('button', { name: 'Abbrechen' }).click();
    await web.getByRole('button', { name: 'Sperren' }).click();
    await signIn(web, name, nextPassword);
    await expect(row(web, '70 kg')).toBeVisible();
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await restored.getByLabel('Benutzername').fill(name);
    await restored.getByLabel('Wiederherstellungscode').fill(recoveryCode);
    await restored.getByLabel('Neues Passwort').fill(resetPassword);
    await restored.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await expect(restored.getByTestId('recovery-code')).toBeVisible();
    await restored.getByRole('button', { name: 'Code gesichert' }).click();
    await expect(row(restored, '70 kg')).toBeVisible();
    await expect((await phone.request.get('/api/entries', { headers: { authorization: phoneToken } })).status()).toBe(401);

    const otherName = 'fit-' + randomUUID().slice(0, 12);
    await register(outsider, otherName);
    await expect(outsider.getByText('Hier erscheinen deine Messungen.')).toBeVisible();
    await expect(outsider.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await outsider.getByRole('button', { name: 'Sperren' }).click();
    await outsider.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await outsider.getByLabel('Benutzername').fill(name);
    await outsider.getByLabel('Wiederherstellungscode').fill(recoveryCode);
    await outsider.getByLabel('Neues Passwort').fill(password);
    await outsider.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await expect(outsider.getByRole('alert')).toContainText('Anmeldung ist ungültig');
    await signIn(outsider, name, resetPassword);
    await expect(row(outsider, '70 kg')).toBeVisible();
  } finally { await Promise.all(contexts.map(context => context.close())); }
});
