export interface Weight {
  grams: number;
  measuredAt: string;
}

export function isWeight(value: unknown): value is Weight {
  const weight = value as Weight | null;
  return !!weight && Number.isInteger(weight.grams) && weight.grams >= 100 && weight.grams <= 500_000 &&
    typeof weight.measuredAt === 'string' && Number.isFinite(Date.parse(weight.measuredAt));
}
