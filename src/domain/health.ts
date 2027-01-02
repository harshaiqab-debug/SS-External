import { addDays } from './stats';
import { isDate } from './meal';

/** date → value */
export type Series = Record<string, number>;
/** What the watch measures besides calories and steps, with the values that can be real. */
const RANGE = {
  /** ml/kg/min, only on days Garmin worked out a new value */
  vo2max: [10, 100],
  /** Garmin's fitness age, and how many years that is below the real one */
  age: [10, 110],
  younger: [-60, 60],
  /** resting heart rate, beats a minute */
  rest: [25, 150],
  /** heart rate variability overnight, ms */
  hrv: [5, 300],
  /** average of the day, 0 to 100 */
  stress: [0, 100],
  /** Body Battery's highest value of the day */
  battery: [0, 100],
  /** hours, by the day you woke up */
  sleep: [0.5, 24],
  deep: [0, 24],
  rem: [0, 24],
  /** Garmin's sleep score */
  score: [0, 100],
  /** minutes that count towards the 150 a week; vigorous ones count twice */
  active: [0, 3000],
  floors: [0, 1000],
  /** breaths a minute, asleep */
  breath: [3, 60],
  /** blood oxygen asleep, % */
  spo2: [50, 100],
} satisfies Record<string, [number, number]>;
export type Metric = keyof typeof RANGE;
export type WatchHealth = Partial<Record<Metric, Series>>;

const KEEP = 400;

/** What the inbox sent, added to what is known already. */
export function mergeHealth(have: WatchHealth | undefined, raw: unknown): WatchHealth {
  const given = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const out: WatchHealth = {};
  for (const k of Object.keys(RANGE) as Metric[]) {
    const all: Series = { ...have?.[k] };
    const sent = given[k];
    for (const [d, v] of Object.entries(typeof sent === 'object' && sent !== null ? sent : {}))
      if (isDate(d) && typeof v === 'number' && v >= RANGE[k][0] && v <= RANGE[k][1]) all[d] = v;
    const list = Object.entries(all).sort(([a], [b]) => a.localeCompare(b)).slice(-KEEP);
    if (list.length) out[k] = Object.fromEntries(list);
  }
  return out;
}

export interface Point {
  date: string;
  value: number;
}
export const pointsOf = (s: Series | undefined, until: string): Point[] =>
  Object.entries(s ?? {})
    .map(([date, value]) => ({ date, value }))
    .filter((p) => p.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date));

function averageOf(points: Point[], from: string, to: string): number | undefined {
  const v = points.filter((p) => p.date >= from && p.date <= to).map((p) => p.value);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}

/**
 * For numbers that jump from day to day: the average of the last 7 days, and that minus the average of the
 * 7 days up to the start. No change while the two weeks overlap.
 */
export function weeklyTrend(points: Point[], today: string, start?: string): { now?: number; change?: number } {
  const now = averageOf(points, addDays(today, -6), today);
  const before = start && addDays(today, -6) > start ? averageOf(points, addDays(start, -6), start) : undefined;
  return { now, ...(now !== undefined && before !== undefined ? { change: now - before } : {}) };
}

/** For numbers measured now and then: the latest, against the last one from before the start (else the first after it). */
export function latestTrend(points: Point[], start?: string): { now?: number; date?: string; change?: number } {
  const last = points[points.length - 1];
  if (!last) return {};
  const base = start ? [...points].reverse().find((p) => p.date <= start) ?? points[0] : points[0];
  return { now: last.value, date: last.date, ...(base.date !== last.date ? { change: last.value - base.value } : {}) };
}

/** World Health Organization ranges for adults */
export const BMI_HEALTHY = { from: 18.5, to: 25 } as const;
export const bmi = (kg: number, heightCm: number) => kg / (heightCm / 100) ** 2;
export function bmiRange(value: number): string {
  return value < BMI_HEALTHY.from ? 'Below the healthy range' : value < BMI_HEALTHY.to ? 'In the healthy range' : value < 30 ? 'Above the healthy range' : 'Well above the healthy range';
}
/** The weights that give a healthy BMI at this height, in whole kg. */
export const healthyWeights = (heightCm: number) => ({
  from: Math.ceil(BMI_HEALTHY.from * (heightCm / 100) ** 2),
  to: Math.floor(BMI_HEALTHY.to * (heightCm / 100) ** 2 - 0.01),
});
