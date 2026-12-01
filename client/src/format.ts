export const kgNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
export const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
export const formatKg = (grams: number) => kgNumber.format(grams / 1000) + ' kg';

export function toDateInput(iso: string) {
  const local = new Date(iso);
  return new Date(local.valueOf() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function parseGrams(value: string) {
  const input = value.trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,3})?$/.test(input) ? Math.round(Number(input) * 1000) : NaN;
}
