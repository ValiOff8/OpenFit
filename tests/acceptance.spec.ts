import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { password, pull, register, resetPassword, row, save, signIn } from './weight-ui';

const username = () => 'fit-' + randomUUID().slice(0, 12);
const entries = '/api/entries';

test('rejects invalid ciphertext and keeps another account isolated', async ({ browser, baseURL }) => {
  const ownerContext = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const otherContext = await browser.newContext({ baseURL });
  try {
    const owner = await ownerContext.newPage();
    const other = await otherContext.newPage();
    const ownerRead = owner.waitForRequest(request => request.url().endsWith(entries));
    await register(owner, username());
    const ownerHeaders = { authorization: (await ownerRead).headers().authorization };
    await save(owner, '73,517');
    await expect(owner.getByText('Synchronisiert', { exact: true })).toBeVisible();
    const original = (await (await owner.request.get(entries, { headers: ownerHeaders })).json())[0];
    expect(original.cipher).toMatch(/^1\.[A-Za-z0-9_-]{16}\./);

    const otherRead = other.waitForRequest(request => request.url().endsWith(entries));
    await register(other, username());
    const otherHeaders = { authorization: (await otherRead).headers().authorization };
    const empty = await other.request.get(entries, { headers: otherHeaders });
    expect(empty.ok()).toBe(true);
    expect(await empty.json()).toEqual([]);
    const unrelated = await other.request.post(entries + '/changes', { headers: otherHeaders, data: {
      operationId: randomUUID(), entryId: original.id, baseVersion: original.version, cipher: null,
    } });
    expect(unrelated.status()).toBe(409);
    expect(await unrelated.json()).toEqual({ current: null });
    expect(await (await owner.request.get(entries, { headers: ownerHeaders })).json()).toEqual([original]);

    const [format, nonce, encoded] = original.cipher.split('.');
    const damaged = Buffer.from(encoded, 'base64url');
    damaged[0] ^= 1;
    const invalidEntries = [
      { ...original, cipher: [format, nonce, damaged.toString('base64url')].join('.') },
      { ...original, id: randomUUID() },
    ];
    // These are synthetic API responses. The stored entry and its ciphertext stay unchanged.
    for (const invalid of invalidEntries) {
      await owner.route('**/api/entries', route => route.fulfill({ json: [invalid] }));
      await owner.getByRole('button', { name: 'Jetzt synchronisieren' }).click();
      await expect(owner.getByText('Synchronisierung fehlgeschlagen', { exact: true })).toBeVisible();
      await expect(row(owner, '73,517 kg')).toHaveCount(1);
      await owner.unroute('**/api/entries');
      await pull(owner);
    }
  } finally { await Promise.all([ownerContext.close(), otherContext.close()]); }
});

test('a concurrent write during conflict resolution creates a second conflict', async ({ browser, baseURL }) => {
  const localContext = await browser.newContext({ baseURL });
  const peerContext = await browser.newContext({ baseURL });
  try {
    const local = await localContext.newPage();
    const peer = await peerContext.newPage();
    const account = username();
    await register(local, account);
    await save(local, '71');
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await signIn(peer, account);
    await expect(row(peer, '71 kg')).toBeVisible();

    await localContext.setOffline(true);
    await row(local, '71 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(local, '72');
    await expect(row(local, '72 kg').getByText('Ausstehend')).toBeVisible();
    await row(peer, '71 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(peer, '73');
    await expect(peer.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await localContext.setOffline(false);
    await expect(row(local, '72 kg').getByText(/Konflikt · Server: 73 kg/)).toBeVisible();

    await row(local, '72 kg').getByRole('button', { name: 'Fassung wählen oder bearbeiten' }).click();
    await row(peer, '73 kg').getByRole('button', { name: 'Bearbeiten' }).click();
    await save(peer, '74');
    await expect(peer.getByText('Synchronisiert', { exact: true })).toBeVisible();

    await local.getByLabel('Gewicht in kg').fill('73,5');
    await local.getByRole('button', { name: 'Als neue Fassung speichern' }).click();
    await expect(row(local, '73,5 kg').getByText(/Konflikt · Server: 74 kg/)).toBeVisible();
    await expect(row(peer, '74 kg')).toBeVisible();
    await row(local, '73,5 kg').getByRole('button', { name: 'Fassung wählen oder bearbeiten' }).click();
    await local.getByRole('button', { name: 'Als neue Fassung speichern' }).click();
    await expect(local.getByText('Synchronisiert', { exact: true })).toBeVisible();
    await pull(peer);
    await expect(row(peer, '73,5 kg')).toBeVisible();
  } finally { await Promise.all([localContext.close(), peerContext.close()]); }
});

test('recovery remains usable after the committed response is lost', async ({ browser, baseURL }) => {
  const [oldContext, recoveryContext, freshContext] = await Promise.all(
    [0, 1, 2].map(() => browser.newContext({ baseURL, serviceWorkers: 'block' })),
  );
  try {
    const old = await oldContext.newPage();
    const recovery = await recoveryContext.newPage();
    const fresh = await freshContext.newPage();
    const account = username();
    const oldRead = old.waitForRequest(request => request.url().endsWith(entries));
    const previousCode = await register(old, account);
    const oldHeaders = { authorization: (await oldRead).headers().authorization };
    await save(old, '82');
    await expect(old.getByText('Synchronisiert', { exact: true })).toBeVisible();

    await recovery.goto('/');
    await recovery.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await recovery.getByLabel('Benutzername').fill(account);
    await recovery.getByLabel('Wiederherstellungscode').fill(previousCode);
    await recovery.getByLabel('Neues Passwort').fill(resetPassword);
    await recovery.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    const replacement = await recovery.getByTestId('recovery-code').textContent();
    expect(replacement).not.toBe(previousCode);
    expect(replacement).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    let status: number | undefined;
    await recovery.route('**/api/auth/recover', async route => {
      const result = await route.fetch();
      status = result.status();
      await route.abort();
    });
    await recovery.getByRole('button', { name: 'Code gesichert' }).click();
    await expect(recovery.getByRole('alert')).toContainText('Server nicht erreichbar');
    expect(status).toBe(200);
    await expect(recovery.getByTestId('recovery-code')).toHaveText(replacement!);

    expect((await old.request.get(entries, { headers: oldHeaders })).status()).toBe(401);
    await signIn(fresh, account, password);
    await expect(fresh.getByRole('alert')).toContainText('Anmeldung ist ungültig');
    await signIn(fresh, account, resetPassword);
    await expect(row(fresh, '82 kg')).toBeVisible();

    await recovery.getByRole('button', { name: 'Abbrechen' }).click();
    await recovery.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await recovery.getByLabel('Wiederherstellungscode').fill(replacement!);
    await recovery.getByLabel('Neues Passwort').fill(password);
    await recovery.getByRole('button', { name: 'Konto wiederherstellen' }).click();
    await expect(recovery.getByTestId('recovery-code')).toBeVisible();
  } finally { await Promise.all([oldContext.close(), recoveryContext.close(), freshContext.close()]); }
});
