import type { WorkoutDraft } from '../features/workouts/workout';
import type { BackupData, PortableWorkout } from './backup';
import { revision } from './collection';
import type { Change } from './database';

// Optional fields disappear in JSON and object key order has no meaning in a backup.
function sameContent(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const entries = Object.entries(left).filter(([, value]) => value !== undefined);
  const other = right as Record<string, unknown>;
  return entries.length === Object.values(other).filter(value => value !== undefined).length &&
    entries.every(([key, value]) => Object.hasOwn(other, key) && sameContent(value, other[key]));
}

export function exportWorkout(workout: WorkoutDraft, stamp: (id: string) => string | null): PortableWorkout {
  const saved: PortableWorkout['saved'] = {};
  for (const [id, snapshot] of Object.entries(workout.saved)) {
    const changed = snapshot.stamp !== stamp(id);
    saved[id] = { entry: snapshot.entry, setIds: snapshot.setIds, ...(changed ? { changed: true } : {}) };
  }
  return { ...workout, saved };
}

export function restoreWorkout(data: BackupData, training: Change[]): WorkoutDraft | undefined {
  if (!data.activeWorkout) return;
  const history = new Map(data.training.map(record => [record.id, record.value]));
  const ciphers = new Map(training.map(row => [row.id, row.cipher]));
  const saved: WorkoutDraft['saved'] = {};

  // Rebuild stamps with this device's ciphertext. An outdated draft must stay outdated.
  for (const [id, { entry, setIds, changed }] of Object.entries(data.activeWorkout.saved)) {
    const stale = changed || !sameContent(entry, history.get(id) ?? null);
    const stamp = stale ? 'changed' : revision(ciphers.get(id));
    saved[id] = { entry, setIds, stamp };
  }
  return { ...data.activeWorkout, saved };
}
