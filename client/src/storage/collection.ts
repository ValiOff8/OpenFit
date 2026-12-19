import type { SavedRecord } from '../shared/records';
import type { EncryptedRow, Profile } from './database';
import type { DataRow } from './backup';

type Decode<T> = (key: CryptoKey, vaultId: string, id: string, cipher: string) => Promise<T>;
type Encode<T> = (key: CryptoKey, vaultId: string, id: string, value: T) => Promise<string>;

// Workouts saved by earlier versions compare their stored stamps with this exact pair.
export function revision(cipher: string | null | undefined) {
  return cipher ? JSON.stringify([cipher, null]) : null;
}

// Large imports should not schedule thousands of crypto operations at once on a phone.
async function mapInBatches<T, R>(values: T[], work: (value: T) => Promise<R>) {
  const result: R[] = [];
  const batchSize = 100;
  for (let i = 0; i < values.length; i += batchSize) {
    const batch = values.slice(i, i + batchSize);
    result.push(...await Promise.all(batch.map(work)));
  }
  return result;
}

export class Collection<T> {
  // A committed edit replaces the row object. Only unchanged rows reuse a decoded value.
  private readonly cache = new WeakMap<EncryptedRow, SavedRecord<T>>();

  private readonly key: CryptoKey;
  private readonly vaultId: string;

  constructor(
    profile: Profile,
    private readonly rows: ReadonlyMap<string, EncryptedRow>,
    private readonly decode: Decode<T>,
    private readonly encode: Encode<T>,
  ) {
    this.key = profile.deviceKey;
    this.vaultId = profile.vaultId;
  }

  stamp(id: string) {
    return revision(this.rows.get(id)?.cipher);
  }

  async view(): Promise<SavedRecord<T>[]> {
    const rows = Array.from(this.rows.values());
    const unread = rows.filter(row => !this.cache.has(row));
    await mapInBatches(unread, async row => {
      const value = await this.decode(this.key, this.vaultId, row.id, row.cipher);
      this.cache.set(row, { id: row.id, data: value, stamp: revision(row.cipher)! });
    });
    return rows.map(row => this.cache.get(row)!);
  }

  async change(id: string, value: T | null, expectedStamp?: string | null) {
    if (expectedStamp !== undefined && this.stamp(id) !== expectedStamp) {
      throw new Error('This entry changed. Open it again.');
    }
    const cipher = value === null ? null : await this.encode(this.key, this.vaultId, id, value);
    return { id, cipher };
  }

  encryptAll(records: DataRow<T>[]) {
    return mapInBatches(records, ({ id, value }) => this.change(id, value));
  }
}
