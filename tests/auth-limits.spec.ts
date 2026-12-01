import { randomUUID } from 'node:crypto';
import * as opaque from '@serenity-kit/opaque';
import { expect, test } from '@playwright/test';
import { password } from './weight-ui';

test('registration, login and recovery starts are throttled separately by account', async ({ request }) => {
  await opaque.ready;
  const username = 'fit-' + randomUUID().slice(0, 12);
  const { registrationRequest } = opaque.client.startRegistration({ password });
  const { startLoginRequest } = opaque.client.startLogin({ password });
  const flows = [
    { endpoint: 'registration/start', body: { username, purpose: 'password', registrationRequest } },
    { endpoint: 'login/start', body: { username, purpose: 'password', startLoginRequest } },
    { endpoint: 'login/start', body: { username, purpose: 'recovery', startLoginRequest } },
  ];
  for (const { endpoint, body } of flows) {
    for (let start = 0; start < 12; start++) {
      expect((await request.post('/api/auth/' + endpoint, { data: body })).status()).toBe(200);
    }
    expect((await request.post('/api/auth/' + endpoint, { data: body })).status()).toBe(429);
  }
  expect((await request.post('/api/auth/login/start', {
    data: { username: 'fit-' + randomUUID().slice(0, 12), purpose: 'password', startLoginRequest },
  })).status()).toBe(200);
});
