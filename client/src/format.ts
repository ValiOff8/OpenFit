export const displayLocale = 'en-GB';
export const decimalNumber = new Intl.NumberFormat(displayLocale, { maximumFractionDigits: 3 });
export const dateTime = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'medium', timeStyle: 'short' });

export function toDateInput(iso: string) {
  const local = new Date(iso);
  return new Date(local.valueOf() - local.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function entryTime(date: string | null, original?: string) {
  if (date === null) return original ? new Date(original) : new Date();
  return new Date(original && date === toDateInput(original) ? original : date);
}
