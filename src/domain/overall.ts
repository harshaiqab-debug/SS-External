import { foodBetween } from './food';
import { bmi, BMI_HEALTHY, pointsOf, type Metric, type Point, type WatchHealth } from './health';
import type { Meal } from './meal';
import { DAY_SLOTS, LADDERS } from './library';
import { MUSCLE_NAME, MUSCLES, type Muscle } from './muscles';
import { getProgress } from './progression';
import { addDays, mondayOf } from './stats';
import type { ProgressState, SessionLog, WeighIn } from './types';

/**
 * Weekly sets from which studies can detect muscle growth (Pelland et al., a review of 67 studies).
 * A set counts half for a muscle that only helps.
 */
export const ENOUGH_SETS = 4;
/** a day's food counts as near the target between these shares of it */
const NEAR = { from: 0.75, to: 1.1 };
const WEEKS_SHOWN = 8;

const MUSCLE_LIST = Object.keys(MUSCLE_NAME) as Muscle[];
/** exercises the app schedules now; retired ones can't move up any more */
const CURRENT = [...new Set(Object.values(DAY_SLOTS).flatMap((d) => d.slots.flat()))];

const doneLogs = (history: SessionLog[]) =>
  history
    .filter((h) => h.completed)
    .sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1));

export const startDate = (history: SessionLog[]): string | undefined => doneLogs(history)[0]?.date;

export function setsPerMuscle(history: SessionLog[], from: string, to: string): Record<Muscle, number> {
  const out = Object.fromEntries(MUSCLE_LIST.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const h of doneLogs(history)) {
    if (h.date < from || h.date > to) continue;
    for (const e of h.exercises) {
      const worked = MUSCLES[LADDERS[e.ladderId]?.steps[e.stepIndex]?.variationId ?? ''];
      if (!worked || !(e.setsDone > 0)) continue;
      worked.main.forEach((m) => (out[m] += e.setsDone));
      worked.helping.forEach((m) => (out[m] += e.setsDone / 2));
    }
  }
  return out;
}

export const trainedMuscles = (sets: Record<Muscle, number>): Muscle[] => MUSCLE_LIST.filter((m) => sets[m] >= ENOUGH_SETS);

export interface Climb {
  ladderId: string;
  /** step indexes */
  from: number;
  now: number;
  steps: number;
}

/** Exercises done at least once: the step they started on and the step they are on now. */
export function climbs(history: SessionLog[], progress: ProgressState): Climb[] {
  const from = new Map<string, number>();
  for (const h of doneLogs(history))
    for (const e of h.exercises)
      if (!e.extra && e.setsDone > 0 && LADDERS[e.ladderId]?.steps[e.stepIndex] && !from.has(e.ladderId)) from.set(e.ladderId, e.stepIndex);
  return CURRENT.filter((id) => from.has(id))
    .map((id) => ({ ladderId: id, from: from.get(id)!, now: getProgress(progress, id).stepIndex, steps: LADDERS[id].steps.length }))
    .sort((a, b) => b.now - b.from - (a.now - a.from) || b.now / b.steps - a.now / a.steps);
}

export interface OverallInput {
  history: SessionLog[];
  meals: Meal[];
  weights: WeighIn[];
  heightCm?: number;
  health?: WatchHealth;
  today: string;
  targetKcal?: number;
  targetProtein?: number;
  /** calories burned by moving on a day, which come on top of the target */
  burnedKcal: (date: string) => number;
}

/** One thing that counts towards an area. */
export interface Part {
  label: string;
  /** 0 to 100 */
  points: number;
  text: string;
}
export interface Area {
  key: 'training' | 'food' | 'recovery' | 'body';
  label: string;
  /** the average of its parts; undefined = nothing to go by yet */
  points?: number;
  parts: Part[];
}

const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const later = (a: string, b: string) => (a > b ? a : b);
const clamp = (n: number) => Math.max(0, Math.min(100, n));
const average = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined);

/** Minutes a week the World Health Organization recommends; a vigorous minute counts twice. */
export const ACTIVE_MINUTES = 150;
/** Garmin calls a stress level up to 25 rest and above 75 high */
const CALM = 25;
const STRESSED = 75;

/** The last 7 days, as four areas of 0 to 100 points each. The rules are shown in the app. */
export function areasOn(x: OverallInput): Area[] {
  const { today, health } = x;
  const weekAgo = addDays(today, -6);
  const logs = doneLogs(x.history).filter((h) => h.date <= today);
  const start = logs[0]?.date;
  const week = (m: Metric) => Object.entries(health?.[m] ?? {}).filter(([d]) => d >= weekAgo && d <= today).map(([, v]) => v);
  const training: Part[] = [];
  const food: Part[] = [];
  const recovery: Part[] = [];
  const body: Part[] = [];

  if (start) {
    // today counts once it is done, so a morning look doesn't read as a missed day
    const dates = new Set(logs.map((h) => h.date));
    const last = dates.has(today) ? today : addDays(today, -1);
    const first = later(start, addDays(last, -6));
    const possible = between(first, last) + 1;
    const trainedDays = [...dates].filter((d) => d >= first && d <= last).length;
    training.push({ label: 'Workouts', points: (trainedDays / possible) * 100, text: `on ${trainedDays} of ${possible} ${possible === 1 ? 'day' : 'days'}` });
    // it takes a week for every kind of day to come round
    if (start <= weekAgo) {
      const n = trainedMuscles(setsPerMuscle(logs, weekAgo, today)).length;
      training.push({ label: 'Muscles', points: (n / MUSCLE_LIST.length) * 100, text: `${n} of ${MUSCLE_LIST.length} with ${ENOUGH_SETS} or more sets` });
    }
  }
  const minutes = week('active');
  if (minutes.length) {
    const sum = minutes.reduce((a, b) => a + b, 0);
    training.push({ label: 'Active minutes', points: clamp((sum / ACTIVE_MINUTES) * 100), text: `${Math.round(sum)} of ${ACTIVE_MINUTES}` });
  }

  // finished days only
  const eaten = foodBetween(x.meals, addDays(today, -7), addDays(today, -1), today);
  const logged = eaten.days.filter((d) => d.kcal > 0);
  if (logged.length && x.targetKcal) {
    const near = logged.filter((d) => {
      const allowed = x.targetKcal! + x.burnedKcal(d.date);
      return d.kcal >= NEAR.from * allowed && d.kcal <= NEAR.to * allowed;
    }).length;
    food.push({ label: 'Calories', points: (near / logged.length) * 100, text: `near your target on ${near} of ${logged.length} ${logged.length === 1 ? 'day' : 'days'}` });
  }
  if (eaten.average && x.targetProtein)
    food.push({
      label: 'Protein',
      points: clamp((eaten.average.protein / x.targetProtein) * 100),
      text: `${Math.round(eaten.average.protein)} of ${x.targetProtein} g a day`,
    });

  const score = average(week('score'));
  if (score !== undefined) recovery.push({ label: 'Sleep score', points: score, text: `${Math.round(score)} of 100` });
  const stress = average(week('stress'));
  if (stress !== undefined) recovery.push({ label: 'Stress', points: clamp(((STRESSED - stress) / (STRESSED - CALM)) * 100), text: `${Math.round(stress)}, and up to ${CALM} is calm` });
  const battery = average(week('battery'));
  if (battery !== undefined) recovery.push({ label: 'Body Battery', points: battery, text: `charged up to ${Math.round(battery)} of 100` });

  const kg = [...x.weights].reverse().find((w) => w.date <= today)?.kg;
  if (kg && x.heightCm) {
    const b = bmi(kg, x.heightCm);
    const off = Math.max(0, BMI_HEALTHY.from - b, b - BMI_HEALTHY.to);
    body.push({ label: 'BMI', points: clamp(100 - 10 * off), text: `${b.toFixed(1)}, and ${BMI_HEALTHY.from} to ${BMI_HEALTHY.to} is healthy` });
  }
  const younger = pointsOf(health?.younger, today).pop()?.value;
  if (younger !== undefined) {
    const years = Math.abs(younger).toFixed(1);
    body.push({
      label: 'Fitness age',
      points: clamp(75 + 2.5 * younger),
      text: years === '0.0' ? 'the same as your age' : `${years} years ${younger > 0 ? 'younger' : 'older'} than you are`,
    });
  }

  return (
    [
      ['training', 'Training', training],
      ['food', 'Food', food],
      ['recovery', 'Recovery', recovery],
      ['body', 'Body', body],
    ] as const
  ).map(([key, label, parts]) => ({ key, label, parts, points: average(parts.map((p) => p.points)) }));
}

/** The average of the areas. With only one area known there is no overall score. */
export function scoreOf(areas: Area[]): number | undefined {
  const known = areas.flatMap((a) => (a.points === undefined ? [] : [a.points]));
  return known.length < 2 ? undefined : Math.round(average(known)!);
}

/** The score of each day since the first full week, or the last `days` days. Before that it jumps too much to compare. */
export function scoreHistory(x: OverallInput, days = 90): Point[] {
  const start = startDate(x.history);
  const out: Point[] = [];
  if (!start) return out;
  for (let d = later(addDays(start, 6), addDays(x.today, -days)); d <= x.today; d = addDays(d, 1)) {
    const value = scoreOf(areasOn({ ...x, today: d }));
    if (value !== undefined) out.push({ date: d, value });
  }
  return out;
}

/** The part with the most room to improve. */
export function weakest(areas: Area[]): Part | undefined {
  const low = areas.flatMap((a) => a.parts).sort((a, b) => a.points - b.points)[0];
  return low && low.points < 90 ? low : undefined;
}

/** 1 on the day of the first workout, 0 before it */
export const dayNumber = (start: string | undefined, today: string) => (start ? between(start, today) + 1 : 0);

export interface WeekRow {
  /** Monday */
  from: string;
  workouts: number;
  sets: number;
  /** g a day, over finished days with food logged */
  protein?: number;
  /** average of the week's weigh-ins */
  kg?: number;
}

/** One row per week since the first workout, newest first. */
export function weekRows(history: SessionLog[], meals: Meal[], weights: WeighIn[], today: string): WeekRow[] {
  const start = startDate(history);
  if (!start) return [];
  const logs = doneLogs(history);
  const rows: WeekRow[] = [];
  for (let from = mondayOf(today); from >= mondayOf(start) && rows.length < WEEKS_SHOWN; from = addDays(from, -7)) {
    const to = addDays(from, 6);
    const mine = logs.filter((h) => h.date >= from && h.date <= to);
    const kg = weights.filter((w) => w.date >= from && w.date <= to).map((w) => w.kg);
    const protein = foodBetween(meals, from, to, today).average?.protein;
    rows.push({
      from,
      workouts: mine.length,
      sets: mine.reduce((s, h) => s + h.exercises.reduce((n, e) => n + e.setsDone, 0), 0),
      ...(protein !== undefined ? { protein } : {}),
      ...(kg.length ? { kg: kg.reduce((a, b) => a + b, 0) / kg.length } : {}),
    });
  }
  return rows;
}
