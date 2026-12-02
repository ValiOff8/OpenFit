export const displayLocale = 'en-GB';
export const kgNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 3 });
export const dateTime = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'medium', timeStyle: 'short' });
export const formatKg = (grams: number) => kgNumber.format(grams / 1000) + ' kg';

export function toDateInput(iso: string) {
  const local = new Date(iso);
  return new Date(local.valueOf() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function entryTime(date: string | null, original?: string) {
  if (date === null) return original ? new Date(original) : new Date();
  return new Date(original && date === toDateInput(original) ? original : date);
}

export function parseGrams(value: string) {
  const input = value.trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,3})?$/.test(input) ? Math.round(Number(input) * 1000) : NaN;
}
