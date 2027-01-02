import { addDays } from './stats';
import { logKcal, logSeconds, MET } from './calories';
import { isDate } from './meal';
import type { SessionLog } from './types';

/** One day from the watch: calories above rest, and the time (ms) up to which the watch has sent its data. */
export interface WatchDay {
  active: number;
  until: number;
  /** the part of `active` from recorded workouts; the rest is steps and daily movement */
  trained?: number;
  steps?: number;
}
export type WatchDays = Record<string, WatchDay>;

export interface Burned {
  kcal: number;
  /** the part of `kcal` from workouts */
  trained: number;
  steps?: number;
  watch: boolean;
  /** ms: how far the watch's data goes */
  until?: number;
  workouts: boolean;
}

/** enough to look back over for the weigh-in correction (see measuredUse) */
const KEEP_DAYS = 45;

/** What the inbox sent, added to what is known already. */
export function mergeWatchDays(have: WatchDays | undefined, raw: unknown): WatchDays {
  const all: WatchDays = { ...have };
  for (const [date, d] of Object.entries((typeof raw === 'object' && raw) || {}) as [string, Partial<WatchDay> | null][])
    if (isDate(date) && typeof d?.active === 'number' && d.active >= 0 && d.active <= 10_000 && typeof d.until === 'number')
      all[date] = {
        active: d.active,
        until: d.until,
        ...(typeof d.trained === 'number' && d.trained >= 0 ? { trained: Math.min(d.trained, d.active) } : {}),
        ...(typeof d.steps === 'number' && d.steps >= 0 ? { steps: d.steps } : {}),
      };
  return Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b)).slice(-KEEP_DAYS));
}

/**
 * Calories burned above rest on a day. The watch counts everything it saw, workouts included, so a workout
 * from the app is added only when it ended after the watch last sent its data.
 */
export function burnedOn(date: string, days: WatchDays, history: SessionLog[], weightKg?: number): Burned {
  const watch = days[date];
  const extra = history.filter(
    (h) => h.date === date && h.exercises.some((e) => e.setsDone > 0) && (!watch || h.startedAt + logSeconds(h) * 1000 > watch.until),
  );
  // the app's estimate includes what the body would have used at rest
  const workouts = extra.reduce((sum, h) => sum + (logKcal(h, weightKg) * (MET - 1)) / MET, 0);
  return {
    kcal: Math.round((watch?.active ?? 0) + workouts),
    trained: Math.round((watch?.trained ?? 0) + workouts),
    ...(watch?.steps !== undefined ? { steps: watch.steps } : {}),
    watch: !!watch,
    ...(watch ? { until: watch.until } : {}),
    workouts: extra.length > 0,
  };
}

/** The watch has reported lately, so movement is counted day by day. */
export const isTracked = (days: WatchDays, today: string) => Object.keys(days).some((d) => d <= today && d > addDays(today, -14));
