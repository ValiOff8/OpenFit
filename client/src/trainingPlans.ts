import { toDateInput } from './format';

export interface PlanPreferences {
  activeId: string;
  startDates: Record<string, string>;
}

export interface PlanTemplate {
  id: string;
  name: string;
  category: string;
  sessionIds: string[];
  schedule?: { kind: 'calendar' | 'rolling'; days: (string | null)[] };
}

export interface PlanItem {
  exerciseId: string;
  sets?: number;
  reps?: number;
  repRange?: number[];
  repsByRound?: number[];
  durationSeconds?: number;
  durationSecondsRange?: number[];
  distanceMeters?: number;
  restSeconds?: number;
  perSide?: boolean;
  alternating?: boolean;
  loadLbByDivision?: { women: number; men: number };
}

export interface PlanBlock {
  format: 'sets' | 'amrap' | 'for_time' | 'emom' | 'circuit' | 'continuous' | 'guided';
  items: PlanItem[];
  rounds?: number;
  durationSeconds?: number;
  intervals?: number;
  intervalSeconds?: number;
  workSeconds?: number;
  transitionSeconds?: number;
  restBetweenRoundsSeconds?: number;
  intensity?: string;
  sourceUrl?: string;
}

export interface PlanSession {
  name: string;
  blocks: PlanBlock[];
}

export interface PlanCatalog {
  plans: PlanTemplate[];
  sessions: Record<string, PlanSession>;
}

export const planCatalog = __OPENFIT_TRAINING_PLANS__;
export const planGroups = [
  { key: 'bodybuilding', name: 'Bodybuilding' },
  { key: 'crossfit', name: 'CrossFit' },
  { key: 'womens-fitness', name: "Women’s fitness" },
  { key: 'benchmarks', name: 'CrossFit benchmarks' },
];

export const localToday = () => toDateInput(new Date().toISOString()).slice(0, 10);
const millisecondsPerDay = 86_400_000;

// Use calendar days, so a change of time zone offset never adds or removes a training day.
function dayNumber(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time / millisecondsPerDay : NaN;
}

const weekday = (day: number) => (new Date(day * millisecondsPerDay).getUTCDay() + 6) % 7;

export function suggestedSession(plan: PlanTemplate, date: string, startDate: string): string | null | undefined {
  const schedule = plan.schedule;
  if (!schedule) return plan.sessionIds[0];
  const day = dayNumber(date);
  if (!Number.isFinite(day)) return undefined;
  if (schedule.kind === 'calendar' && schedule.days.length === 7) return schedule.days[weekday(day)];
  const start = dayNumber(startDate);
  const offset = day - (schedule.kind === 'calendar' ? start - weekday(start) : start);
  if (!Number.isFinite(offset) || offset < 0) return undefined;
  return schedule.days[offset % schedule.days.length];
}

export function nextTrainingDay(plan: PlanTemplate, date: string, startDate: string) {
  const schedule = plan.schedule;
  const day = dayNumber(date);
  if (!schedule || !Number.isFinite(day)) return;
  const start = dayNumber(startDate);
  const first = schedule.kind === 'rolling' ? start : start - weekday(start);
  const from = schedule.days.length === 7 && schedule.kind === 'calendar' ? day + 1 : Math.max(day + 1, first);
  if (!Number.isFinite(from)) return;
  for (let offset = 0; offset < schedule.days.length; offset++) {
    const next = new Date((from + offset) * millisecondsPerDay);
    const nextDate = next.toISOString().slice(0, 10);
    const id = suggestedSession(plan, nextDate, startDate);
    if (id) return { date: nextDate, sessionId: id };
  }
}

export function sessionExercises(session: PlanSession) {
  return [...new Set(session.blocks.flatMap(block => block.items.map(item => item.exerciseId)))];
}

function duration(seconds: number) {
  return seconds >= 60 && seconds % 60 === 0 ? seconds / 60 + ' min' : seconds + ' s';
}

export function blockTitle(block: PlanBlock) {
  switch (block.format) {
    case 'sets': return 'Working sets';
    case 'amrap': return 'As many rounds and reps as possible in ' + duration(block.durationSeconds!);
    case 'for_time': return block.rounds + ' rounds for time';
    case 'emom': return 'Every minute for ' + duration(block.intervals! * block.intervalSeconds!) + ' · alternate stations';
    case 'circuit': return block.rounds + ' rounds · ' + duration(block.workSeconds!) + ' per station · ' +
      duration(block.transitionSeconds!) + ' to change · ' + duration(block.restBetweenRoundsSeconds!) + ' between rounds';
    case 'continuous': return block.intensity === 'moderat' ? 'Moderate pace' : 'Easy pace';
    case 'guided': return 'Guided class';
  }
}

export function itemTarget(item: PlanItem) {
  const details: string[] = [];
  const reps = item.reps ?? item.repRange?.join('–') ?? item.repsByRound?.join(' / ');
  let target = reps ? reps + ' reps' : '';
  if (item.durationSeconds) target = duration(item.durationSeconds);
  if (item.durationSecondsRange) target = item.durationSecondsRange.join('–') + ' s';
  if (item.distanceMeters) target = item.distanceMeters + ' m';
  if (item.sets) target = item.sets + ' × ' + target;
  if (item.perSide) target += ' per side';
  if (target) details.push(target);
  if (item.alternating) details.push('alternating sides');
  if (item.restSeconds) details.push(duration(item.restSeconds) + ' rest');
  if (item.loadLbByDivision) details.push('Women ' + item.loadLbByDivision.women + ' lb / Men ' + item.loadLbByDivision.men + ' lb');
  return details.join(' · ');
}
