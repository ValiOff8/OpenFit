import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { displayLocale } from '../../shared/utilities/format';

export const mealGroups = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Healthy', 'Unhealthy'];
export const calorieSettingsId = 'a690cbad-ff1d-4c63-b5dd-4b9e928cfb60';
export const groupNameLength = 32;
export const commentLength = 160;
export interface CalorieSettings { kind: 'settings'; dailyLimit: number | null; dayStartMinutes: number }
export interface CalorieEntry { kind: 'entry'; kcal: number; measuredAt: string; group: string; comment: string }
export type CalorieRecord = CalorieSettings | CalorieEntry | { kind: 'group'; name: string };
export const defaultCalorieSettings: CalorieSettings = { kind: 'settings', dailyLimit: null, dayStartMinutes: 0 };

export const wholeCalories = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const isGroupName = (value: unknown): value is string =>
  typeof value === 'string' && value === value.trim() && value.length > 0 && value.length <= groupNameLength;

export function isCalorieRecord(id: string, value: unknown): value is CalorieRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as CalorieRecord;
  if (id === calorieSettingsId) return record.kind === 'settings' &&
    (record.dailyLimit === null || wholeCalories(record.dailyLimit)) &&
    Number.isInteger(record.dayStartMinutes) && record.dayStartMinutes >= 0 && record.dayStartMinutes < 1440;
  if (record.kind === 'group') return isGroupName(record.name);
  return record.kind === 'entry' && wholeCalories(record.kcal) && isGroupName(record.group) &&
    typeof record.comment === 'string' && record.comment.length <= commentLength &&
    typeof record.measuredAt === 'string' && Number.isFinite(Date.parse(record.measuredAt));
}

export const clockTime = new Intl.DateTimeFormat(displayLocale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const shortDate = new Intl.DateTimeFormat(displayLocale, { weekday: 'short', day: 'numeric', month: 'short' });
export const trackingDate = new Intl.DateTimeFormat(displayLocale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// Construct both cutoffs in local calendar time. A tracking day can span 23 or 25 hours.
export function calorieDay(now: Date, startMinutes: number) {
  const boundary = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset,
    Math.floor(startMinutes / 60), startMinutes % 60);
  const today = boundary(0);
  const before = now < today;
  const start = before ? boundary(-1) : today;
  const end = before ? today : boundary(1);
  return { start, end, through: new Date(end.getTime() - 1) };
}

export function useCalorieDay(startMinutes: () => number) {
  const now = ref(new Date());
  const day = computed(() => calorieDay(now.value, startMinutes()));
  let timer: number;
  function refresh() {
    now.value = new Date();
    window.clearTimeout(timer);
    timer = window.setTimeout(refresh, Math.max(1, day.value.end.getTime() - now.value.getTime()));
  }
  watch(startMinutes, refresh);
  onMounted(() => {
    refresh();
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
  });
  onUnmounted(() => {
    window.clearTimeout(timer);
    window.removeEventListener('pageshow', refresh);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('focus', refresh);
  });
  return day;
}
