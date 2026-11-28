import { logKcal, logSeconds } from './calories';
import { LADDERS } from './library';
import type { DayType, SessionLog } from './types';

export type DayStatus = 'done' | 'missed' | 'upcoming';

export interface DayCell {
  date: string;
  status: DayStatus;
  dayType?: DayType;
  isToday: boolean;
  minutes: number;
}

export interface Totals {
  workouts: number;
  minutes: number;
  kcal: number;
}

export interface LadderGain {
  ladderId: string;
  fromStep: number;
  toStep: number;
}

// Calendar maths on UTC day numbers, so DST never adds or drops a day.
const DAY_MS = 86_400_000;
const toDay = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};
const fromDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

export const addDays = (date: string, n: number) => fromDay(toDay(date) + n);

export function mondayOf(date: string): string {
  const weekday = new Date(toDay(date) * DAY_MS).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

const completedLogs = (history: SessionLog[]) => history.filter((h) => h.completed);

function byDate(history: SessionLog[]): Map<string, SessionLog[]> {
  const m = new Map<string, SessionLog[]>();
  for (const h of completedLogs(history)) m.set(h.date, [...(m.get(h.date) ?? []), h]);
  for (const list of m.values()) list.sort((a, b) => a.startedAt - b.startedAt);
  return m;
}

function totalsOf(logs: SessionLog[], weightKg?: number): Totals {
  return {
    workouts: logs.length,
    minutes: Math.round(logs.reduce((s, l) => s + logSeconds(l), 0) / 60),
    kcal: logs.reduce((s, l) => s + logKcal(l, weightKg), 0),
  };
}

function logsBetween(history: SessionLog[], from: string, to: string): SessionLog[] {
  return completedLogs(history).filter((h) => h.date >= from && h.date <= to);
}

function cell(date: string, today: string, days: Map<string, SessionLog[]>, first: string | null): DayCell {
  const logs = days.get(date) ?? [];
  const isToday = date === today;
  if (logs.length)
    return {
      date,
      status: 'done',
      dayType: logs[logs.length - 1].dayType,
      isToday,
      minutes: Math.round(logs.reduce((s, l) => s + logSeconds(l), 0) / 60),
    };
  const missed = first !== null && date >= first && date < today;
  return { date, status: missed ? 'missed' : 'upcoming', isToday, minutes: 0 };
}

const firstDate = (history: SessionLog[]) =>
  completedLogs(history).reduce<string | null>((min, h) => (min === null || h.date < min ? h.date : min), null);

export function weekSummary(history: SessionLog[], weekStart: string, today: string, weightKg?: number) {
  const days = byDate(history);
  const first = firstDate(history);
  const end = addDays(weekStart, 6);
  return {
    days: Array.from({ length: 7 }, (_, i) => cell(addDays(weekStart, i), today, days, first)),
    totals: totalsOf(logsBetween(history, weekStart, end), weightKg),
    previous: totalsOf(logsBetween(history, addDays(weekStart, -7), addDays(weekStart, -1)), weightKg),
  };
}

function longestRun(dates: string[]): number {
  const nums = [...new Set(dates)].map(toDay).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  nums.forEach((n, i) => {
    run = i > 0 && n === nums[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/** Exercises whose level rose between the first and last workout in [from, to] (extra rounds ignored). */
export function gainsBetween(history: SessionLog[], from: string, to: string): LadderGain[] {
  const logs = logsBetween(history, from, to).sort((a, b) =>
    a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1,
  );
  const firstStep = new Map<string, number>();
  const lastStep = new Map<string, number>();
  for (const l of logs)
    for (const e of l.exercises) {
      if (e.extra || e.setsDone <= 0) continue;
      // history can outlive the library (imports, future changes): skip what no longer exists
      const ladder = LADDERS[e.ladderId];
      if (!ladder || e.stepIndex < 0 || e.stepIndex >= ladder.steps.length) continue;
      if (!firstStep.has(e.ladderId)) firstStep.set(e.ladderId, e.stepIndex);
      lastStep.set(e.ladderId, e.stepIndex);
    }
  return [...firstStep.keys()]
    .map((ladderId) => ({ ladderId, fromStep: firstStep.get(ladderId)!, toStep: lastStep.get(ladderId)! }))
    .filter((g) => g.toStep > g.fromStep)
    .sort((a, b) => b.toStep - b.fromStep - (a.toStep - a.fromStep));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function monthRange(year: number, month: number): { from: string; to: string; length: number } {
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(length)}`, length };
}

export function monthSummary(history: SessionLog[], year: number, month: number, today: string, weightKg?: number) {
  const days = byDate(history);
  const first = firstDate(history);
  const { from, to, length } = monthRange(year, month);
  const lead = (new Date(toDay(from) * DAY_MS).getUTCDay() + 6) % 7;
  const cells: (DayCell | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length }, (_, i) => cell(addDays(from, i), today, days, first)),
  ];
  const logs = logsBetween(history, from, to).sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1));
  const prev = month === 1 ? monthRange(year - 1, 12) : monthRange(year, month - 1);

  const progress = gainsBetween(history, from, to);

  return {
    cells,
    totals: totalsOf(logs, weightKg),
    previous: totalsOf(logsBetween(history, prev.from, prev.to), weightKg),
    bestStreak: longestRun(logs.map((l) => l.date)),
    progress,
  };
}

/** Consecutive days with a workout, ending today (or yesterday if today isn't done yet). */
export function currentStreak(history: SessionLog[], today: string): number {
  const done = new Set(completedLogs(history).map((h) => h.date));
  let day = done.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (done.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}
