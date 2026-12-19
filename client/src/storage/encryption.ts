import { isTrainingDay, isTrainingRecord, isWeekSchedule, scheduleId, type TrainingDay, type TrainingRecord, type WeekSchedule } from '../features/training/training';
import { isCalorieRecord, type CalorieRecord } from '../features/calories/calories';

const utf8 = new TextEncoder();
const decode = new TextDecoder('utf-8', { fatal: true });

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
}

export async function seal(key: CryptoKey, data: BufferSource, label: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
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

export interface Weight {
  grams: number;
  measuredAt: string;
}

export function isWeight(value: unknown): value is Weight {
  const weight = value as Weight | null;
  return !!weight && Number.isInteger(weight.grams) && weight.grams >= 100 && weight.grams <= 500_000 &&
    typeof weight.measuredAt === 'string' && Number.isFinite(Date.parse(weight.measuredAt));
}

export const sealWeight = (key: CryptoKey, vaultId: string, id: string, weight: Weight) =>
  seal(key, utf8.encode(JSON.stringify(weight)), 'openfit-v1:weight:' + vaultId + ':' + id);

export async function openWeight(key: CryptoKey, vaultId: string, id: string, cipher: string): Promise<Weight> {
  const value = JSON.parse(decode.decode(await open(key, cipher, 'openfit-v1:weight:' + vaultId + ':' + id)));
  if (!isWeight(value)) {
    throw new Error('Invalid encrypted weight entry.');
  }
  return value;
}

const trainingLabel = (vaultId: string, id: string) => 'openfit-v1:training:' + vaultId + ':' + id;

const calorieLabel = (vaultId: string, id: string) => 'openfit-v1:calories:' + vaultId + ':' + id;

export function sealCalorie(key: CryptoKey, vaultId: string, id: string, record: CalorieRecord) {
  if (!isCalorieRecord(id, record)) throw new Error('Invalid calorie tracking data.');
  return seal(key, utf8.encode(JSON.stringify(record)), calorieLabel(vaultId, id));
}

export async function openCalorie(key: CryptoKey, vaultId: string, id: string, cipher: string): Promise<CalorieRecord> {
  const value: unknown = JSON.parse(decode.decode(await open(key, cipher, calorieLabel(vaultId, id))));
  if (!isCalorieRecord(id, value)) throw new Error('Invalid encrypted calorie tracking data.');
  return value;
}

export async function sealTraining(key: CryptoKey, vaultId: string, id: string, record: TrainingRecord) {
  if (!isTrainingRecord(record)) throw new Error('Invalid workout entry.');
  // Keep the compact warm-up flags compatible with older local entries.
  const payload = record.kind === 'session' && record.sets.some(set => set.warmup)
    ? { ...record, sets: record.sets.map(({ grams, reps }) => ({ grams, reps })),
      warmups: record.sets.map(set => set.warmup ? '1' : '0').join('') }
    : record;
  return seal(key, utf8.encode(JSON.stringify(payload)), trainingLabel(vaultId, id));
}

export async function openTraining(key: CryptoKey, vaultId: string, id: string, cipher: string): Promise<TrainingRecord> {
  const value: unknown = JSON.parse(decode.decode(await open(key, cipher, trainingLabel(vaultId, id))));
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

const dayLabel = (vaultId: string, id: string) => 'openfit-v1:training-day:' + vaultId + ':' + id;

export async function sealDay(key: CryptoKey, vaultId: string, id: string, day: TrainingDay | WeekSchedule) {
  if (!(id === scheduleId ? isWeekSchedule(day) : isTrainingDay(day))) throw new Error('Invalid training day or schedule.');
  return seal(key, utf8.encode(JSON.stringify(day)), dayLabel(vaultId, id));
}

export async function openStoredDay(key: CryptoKey, vaultId: string, id: string, cipher: string): Promise<TrainingDay | WeekSchedule> {
  const day: unknown = JSON.parse(decode.decode(await open(key, cipher, dayLabel(vaultId, id))));
  if (id === scheduleId) {
    if (!isWeekSchedule(day)) throw new Error('Invalid encrypted schedule.');
    return day;
  }
  if (!isTrainingDay(day)) throw new Error('Invalid encrypted training day.');
  return day;
}

export async function openDay(key: CryptoKey, vaultId: string, id: string, cipher: string) {
  const day = await openStoredDay(key, vaultId, id, cipher);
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
