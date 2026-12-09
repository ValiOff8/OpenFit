import { isTrainingDay, isTrainingRecord, isWeekSchedule, scheduleId, type TrainingDay, type TrainingRecord, type WeekSchedule } from './training';
import { isCalorieRecord, type CalorieRecord } from './calories';

const utf8 = new TextEncoder();
const decode = new TextDecoder('utf-8', { fatal: true });

export const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));

export function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

export async function seal(key: CryptoKey, data: BufferSource, label: string) {
  const iv = random(12);
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(label) }, key, data);
  return '1.' + base64(iv) + '.' + base64(new Uint8Array(bytes));
}

export async function open(key: CryptoKey, cipher: string, label: string) {
  const [version, iv, bytes, extra] = cipher.split('.');
  if (version !== '1' || !iv || !bytes || extra !== undefined) throw new Error('Unknown encryption format.');
  const nonce = fromBase64(iv);
  if (nonce.length !== 12) throw new Error('Invalid encrypted entry.');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: utf8.encode(label) }, key, fromBase64(bytes));
}

export const dataKey = (raw: BufferSource) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function opaqueKey(exportKey: string, accountId: string, purpose: string) {
  const material = await crypto.subtle.importKey('raw', fromBase64(exportKey), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: utf8.encode(accountId), info: utf8.encode('openfit-v1:wrap:' + purpose),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function offlineKey(password: string, salt: string) {
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: fromBase64(salt),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export interface Weight {
  grams: number;
  measuredAt: string;
}

export function isWeight(value: unknown): value is Weight {
  const weight = value as Weight | null;
  return !!weight && Number.isInteger(weight.grams) && weight.grams >= 100 && weight.grams <= 500_000 &&
    typeof weight.measuredAt === 'string' && Number.isFinite(Date.parse(weight.measuredAt));
}

export const sealWeight = (key: CryptoKey, accountId: string, id: string, weight: Weight) =>
  seal(key, utf8.encode(JSON.stringify(weight)), 'openfit-v1:weight:' + accountId + ':' + id);

export async function openWeight(key: CryptoKey, accountId: string, id: string, cipher: string): Promise<Weight> {
  const value = JSON.parse(decode.decode(await open(key, cipher, 'openfit-v1:weight:' + accountId + ':' + id)));
  if (!isWeight(value)) {
    throw new Error('Invalid encrypted weight entry.');
  }
  return value;
}

const trainingLabel = (accountId: string, id: string) => 'openfit-v1:training:' + accountId + ':' + id;

const calorieLabel = (accountId: string, id: string) => 'openfit-v1:calories:' + accountId + ':' + id;

export function sealCalorie(key: CryptoKey, accountId: string, id: string, record: CalorieRecord) {
  if (!isCalorieRecord(id, record)) throw new Error('Invalid calorie tracking data.');
  return seal(key, utf8.encode(JSON.stringify(record)), calorieLabel(accountId, id));
}

export async function openCalorie(key: CryptoKey, accountId: string, id: string, cipher: string): Promise<CalorieRecord> {
  const value: unknown = JSON.parse(decode.decode(await open(key, cipher, calorieLabel(accountId, id))));
  if (!isCalorieRecord(id, value)) throw new Error('Invalid encrypted calorie tracking data.');
  return value;
}

export async function sealTraining(key: CryptoKey, accountId: string, id: string, record: TrainingRecord) {
  if (!isTrainingRecord(record)) throw new Error('Invalid workout entry.');
  // One flag per set keeps 30 warm-ups and a full workout name within the
  // existing encrypted entry size limit. Old readers still see grams and reps.
  const payload = record.kind === 'session' && record.sets.some(set => set.warmup)
    ? { ...record, sets: record.sets.map(({ grams, reps }) => ({ grams, reps })),
      warmups: record.sets.map(set => set.warmup ? '1' : '0').join('') }
    : record;
  return seal(key, utf8.encode(JSON.stringify(payload)), trainingLabel(accountId, id));
}

export async function openTraining(key: CryptoKey, accountId: string, id: string, cipher: string): Promise<TrainingRecord> {
  const value: unknown = JSON.parse(decode.decode(await open(key, cipher, trainingLabel(accountId, id))));
  if (!isTrainingRecord(value)) throw new Error('Invalid encrypted workout entry.');
  if (value.kind === 'session' && 'warmups' in value) {
    const { warmups, ...entry } = value;
    if (typeof warmups !== 'string' || warmups.length !== entry.sets.length || /[^01]/.test(warmups))
      throw new Error('Invalid encrypted set types.');
    entry.sets.forEach((set, i) => { if (warmups[i] === '1') set.warmup = true; });
    return entry;
  }
  return value;
}

const dayLabel = (accountId: string, id: string) => 'openfit-v1:training-day:' + accountId + ':' + id;

export async function sealDay(key: CryptoKey, accountId: string, id: string, day: TrainingDay | WeekSchedule) {
  if (!(id === scheduleId ? isWeekSchedule(day) : isTrainingDay(day))) throw new Error('Invalid training day or schedule.');
  return seal(key, utf8.encode(JSON.stringify(day)), dayLabel(accountId, id));
}

export async function openStoredDay(key: CryptoKey, accountId: string, id: string, cipher: string): Promise<TrainingDay | WeekSchedule> {
  const day: unknown = JSON.parse(decode.decode(await open(key, cipher, dayLabel(accountId, id))));
  if (id === scheduleId) {
    if (!isWeekSchedule(day)) throw new Error('Invalid encrypted schedule.');
    return day;
  }
  if (!isTrainingDay(day)) throw new Error('Invalid encrypted training day.');
  return day;
}

export async function openDay(key: CryptoKey, accountId: string, id: string, cipher: string) {
  const day = await openStoredDay(key, accountId, id, cipher);
  if ('targets' in day && day.targets?.some(target => target?.restSeconds !== undefined)) {
    // Older versions saved a rest interval per exercise. Keep the remaining targets when copying or editing a day.
    day.targets = day.targets.map(target => {
      if (!target) return null;
      const { restSeconds, ...targets } = target;
      return Object.keys(targets).length ? targets : null;
    });
  }
  return day;
}
