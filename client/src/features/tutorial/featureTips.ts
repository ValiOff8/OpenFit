import { provide, type InjectionKey } from 'vue';
import { readPreference, writePreference } from '../../storage/preferences';

const tips = ['week', 'weight', 'maximum', 'calories', 'backup', 'bodyweight', 'progress'] as const;
export type Feature = typeof tips[number];

export const featureTips: InjectionKey<{
  pending: (feature: Feature) => boolean;
  seen: (feature: Feature) => void;
}> = Symbol('featureTips');

export function provideFeatureTips() {
  let key = '';
  let pending = new Set<Feature>();
  function save() {
    // A preference failure should never interrupt a workout or a data transfer.
    void writePreference(key, [...pending].join(',')).catch(() => undefined);
  }
  provide(featureTips, {
    pending: feature => pending.has(feature),
    seen(feature) { if (pending.delete(feature)) save(); },
  });
  return async (vaultId: string, firstLaunch: boolean) => {
    key = 'tips:' + vaultId;
    if (firstLaunch) {
      pending = new Set(tips);
      save();
    } else {
      const saved = await readPreference(key).catch(() => undefined);
      const names = typeof saved === 'string' ? saved.split(',') : [];
      pending = new Set(tips.filter(name => names.includes(name)));
    }
  };
}
