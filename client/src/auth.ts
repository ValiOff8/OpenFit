import * as opaque from '@serenity-kit/opaque';
import { api, ApiError } from './api';
import { open, opaqueKey, seal } from './crypto';

type Purpose = 'password' | 'recovery';
interface Credential { record: string; wrap: string }
export interface Session { accountId: string; token: string }
interface Unlocked extends Session { raw: ArrayBuffer }

const keyStretching = { 'argon2id-custom': { memory: 65_536, iterations: 3, parallelism: 1 } } as const;

export async function credential(username: string, password: string, id: string, purpose: Purpose, raw: BufferSource): Promise<Credential> {
  await opaque.ready;
  const { clientRegistrationState, registrationRequest } = opaque.client.startRegistration({ password });
  const { registrationResponse } = await api<{registrationResponse: string}>('/auth/registration/start', {
    username, purpose, registrationRequest,
  });
  const { registrationRecord, exportKey } = opaque.client.finishRegistration({
    password, clientRegistrationState, registrationResponse, keyStretching,
  });
  return { record: registrationRecord, wrap: await seal(await opaqueKey(exportKey, id, purpose), raw, 'openfit-v1:' + purpose + ':' + id) };
}

export async function login(username: string, password: string, purpose: Purpose): Promise<Unlocked> {
  await opaque.ready;
  const { clientLoginState, startLoginRequest } = opaque.client.startLogin({ password });
  const { challengeId, loginResponse } = await api<{challengeId: string; loginResponse: string}>('/auth/login/start', {
    username, purpose, startLoginRequest,
  });
  let result;
  try { result = opaque.client.finishLogin({ password, clientLoginState, loginResponse, keyStretching }); }
  catch { throw new ApiError(401); }
  if (!result) throw new ApiError(401);
  const { accountId, token, wrap } = await api<Session & {wrap: string}>('/auth/login/finish', {
    challengeId, finishLoginRequest: result.finishLoginRequest,
  });
  const raw = await open(await opaqueKey(result.exportKey, accountId, purpose), wrap, 'openfit-v1:' + purpose + ':' + accountId);
  return { accountId, token, raw };
}
