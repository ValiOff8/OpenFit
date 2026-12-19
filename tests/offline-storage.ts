import { expect, test, type Page } from '@playwright/test';
import { button } from './day-ui';
import { goToWeight, save } from './weight-ui';

// Build a v1 device profile before the app opens its database. Use the original
// encryption label and a non-exportable key, just as an installed copy would.
async function installPreviousProfile(page: Page) {
  await page.route('**/fixture', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('/fixture');
  return page.evaluate(async () => {
    const deviceKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const accountId = crypto.randomUUID();
    const id = crypto.randomUUID();
    const encoder = new TextEncoder();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const label = encoder.encode('openfit-v1:weight:' + accountId + ':' + id);
    const weight = { grams: 71250, measuredAt: '2025-02-25T10:00:00Z' };
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: label }, deviceKey, encoder.encode(JSON.stringify(weight)),
    );
    const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    const cipher = '1.' + base64(iv) + '.' + base64(new Uint8Array(encrypted));
    const rows = { [id]: { entry: { id, version: 1, cipher } } };
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('openfit-v1', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('vaults');
        store.put({ version: 1, accountId, deviceKey, rows }, '@device');
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    return { id, cipher };
  });
}

test('an interrupted database upgrade preserves the original encrypted profile for retry', async ({ page }) => {
  const { id, cipher } = await installPreviousProfile(page);
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      if (this.name === 'vaults' && this.transaction.mode === 'versionchange') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
  });
  await page.goto('/');
  const retry = button(page, 'Retry opening local storage');
  await expect(retry).toBeVisible();

  const original = await page.evaluate(id => new Promise((resolve, reject) => {
    const request = indexedDB.open('openfit-v1', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const saved = db.transaction('vaults').objectStore('vaults').get('@device');
      saved.onsuccess = () => resolve(saved.result.rows[id].entry.cipher);
      saved.onerror = () => reject(saved.error);
      db.close();
    };
  }), id);
  expect(original).toBe(cipher);

  await retry.click();
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveText('71.25 kg');
  await page.reload();
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveText('71.25 kg');
});

test('logging weight writes only the changed record without decrypting the whole history', async ({ page }) => {
  await installPreviousProfile(page);
  await page.goto('/');
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveText('71.25 kg');

  await page.evaluate(() => {
    const log = document.documentElement.dataset;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      log.stores = (log.stores ?? '') + this.name + ' ';
      return put.apply(this, args);
    };
    const decrypt = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = function (...args) {
      log.decryptions = String(Number(log.decryptions ?? 0) + 1);
      return decrypt.apply(this, args);
    };
  });
  await save(page, '72.5');
  await expect(page.locator('.latest')).toHaveText('72.5 kg');
  const log = await page.evaluate(() => ({ ...document.documentElement.dataset }));
  expect(log.stores?.trim()).toBe('weights');
  expect(Number(log.decryptions ?? 0)).toBeLessThanOrEqual(1);
  await page.reload();
  await goToWeight(page);
  await expect(page.locator('.latest')).toHaveText('72.5 kg');
  await expect(page.getByText('71.25 kg', { exact: true })).toBeVisible();
});
