import { addDays } from './stats';
import { checkMeal, dayTotals, type Meal, type Nutrients } from './meal';
import type { WeighIn } from './types';

export type Sex = 'female' | 'male';
export type Activity = 'sitting' | 'mixed' | 'active';
export interface FoodProfile {
  heightCm?: number;
  birthYear?: number;
  sex?: Sex;
  activity?: Activity;
  /** typed by hand: these win over the calculated targets */
  kcalTarget?: number;
  proteinTarget?: number;
  /** what Claude should know in any chat: diet, how dishes are made at home */
  notes?: string;
}
export interface FoodState {
  meals: Meal[];
  profile: FoodProfile;
}

/** kcal a day below what the body uses: roughly 0.35 kg a week */
export const DEFICIT = 400;
const KCAL_PER_KG = 7700;
const PROTEIN_PER_KG = 1.6;
/** day's use as a multiple of rest, for work that is mostly sitting, mixed, or on your feet */
const ACTIVITY: Record<Activity, number> = { sitting: 1.4, mixed: 1.6, active: 1.8 };
/** with a watch counting movement: about 0.05 less than a sitting day, because those calories are added as they are burned */
const ACTIVITY_TRACKED = 1.35;
/** commonly used lower limits for eating less without a doctor or dietitian */
const FLOOR: Record<Sex, number> = { female: 1200, male: 1500 };
/** below this body mass index no deficit is suggested */
const LEAN_BMI = 20;

export const MAX_NOTES = 400;

const within = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
export const LIMITS = { heightCm: [120, 230], birthYear: [1920, 2020], kcalTarget: [1000, 6000], proteinTarget: [20, 300] } as const;

export function sanitizeFood(raw: unknown): FoodState | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { meals, profile } = raw as { meals?: unknown; profile?: unknown };
  const p = (typeof profile === 'object' && profile !== null ? profile : {}) as Record<string, unknown>;
  const clean: FoodProfile = {};
  for (const k of ['heightCm', 'birthYear', 'kcalTarget', 'proteinTarget'] as const) {
    const v = p[k];
    if (within(v, LIMITS[k][0], LIMITS[k][1])) clean[k] = v;
  }
  if (p.sex === 'female' || p.sex === 'male') clean.sex = p.sex;
  if (p.activity === 'sitting' || p.activity === 'mixed' || p.activity === 'active') clean.activity = p.activity;
  if (typeof p.notes === 'string' && p.notes.trim()) clean.notes = p.notes.trim().slice(0, MAX_NOTES);
  return {
    meals: (Array.isArray(meals) ? meals : []).map(checkMeal).filter((m): m is Meal => typeof m !== 'string'),
    profile: clean,
  };
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** Movement counted day by day, on top of the target. */
export interface Movement {
  /** by a watch, so the formula must not count ordinary movement as well */
  tracked: boolean;
  on: (date: string) => number;
}
const NO_MOVEMENT: Movement = { tracked: false, on: () => 0 };

/**
 * What the body really uses a day without counted movement, from food logged and how the weight moved over the last four weeks.
 * Looks back from a fixed day every two weeks, so the target doesn't wobble daily.
 * undefined = not enough logged to say.
 */
export function measuredUse(meals: Meal[], weights: WeighIn[], today: string, move = NO_MOVEMENT): number | undefined {
  const until = addDays(today, -1 - (dayNumber(today) % 14));
  const used = weights.filter((w) => w.date <= until && w.date > addDays(until, -28));
  if (used.length < 6) return undefined;
  const from = used[0].date;
  const span = dayNumber(used[used.length - 1].date) - dayNumber(from);
  if (span < 13) return undefined;
  const eaten: number[] = [];
  for (let d = from; d <= used[used.length - 1].date; d = addDays(d, 1)) {
    const { kcal } = dayTotals(meals, d);
    if (kcal > 0) eaten.push(kcal - move.on(d));
  }
  if (eaten.length < 0.8 * (span + 1)) return undefined;
  const xs = used.map((w) => dayNumber(w.date));
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = used.reduce((a, w) => a + w.kg, 0) / used.length;
  const slope = used.reduce((a, w, i) => a + (xs[i] - mx) * (w.kg - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  return eaten.reduce((a, b) => a + b, 0) / eaten.length - slope * KCAL_PER_KG;
}

export interface Targets {
  /** before the calories burned by moving are added */
  kcal?: number;
  protein?: number;
  /** how the calorie target came about */
  basis?: 'typed' | 'formula' | 'measured';
  /** lean already: the target is what the body uses */
  steady?: boolean;
  /** 400 below would be too little food: this is the lowest the app suggests */
  lowest?: boolean;
}

export function targetsFor(p: FoodProfile, weightKg: number | undefined, meals: Meal[], weights: WeighIn[], today: string, move = NO_MOVEMENT): Targets {
  const protein = p.proteinTarget ?? (weightKg ? Math.round((PROTEIN_PER_KG * weightKg) / 5) * 5 : undefined);
  if (p.kcalTarget) return { kcal: p.kcalTarget, protein, basis: 'typed' };
  const age = p.birthYear ? Number(today.slice(0, 4)) - p.birthYear : 0;
  if (!weightKg || !p.heightCm || !p.sex || !p.activity || age < 18) return { protein };
  // Mifflin-St Jeor
  const rest = 10 * weightKg + 6.25 * p.heightCm - 5 * age + (p.sex === 'male' ? 5 : -161);
  const formula = rest * (move.tracked ? ACTIVITY_TRACKED : ACTIVITY[p.activity]);
  const measured = measuredUse(meals, weights, today, move);
  // food logs usually miss something, so the measurement only moves the estimate, by at most 20%
  const use = measured === undefined ? formula : Math.min(1.2 * formula, Math.max(0.8 * formula, (formula + measured) / 2));
  const steady = weightKg / (p.heightCm / 100) ** 2 < LEAN_BMI;
  const floor = Math.max(rest, FLOOR[p.sex]);
  const wanted = steady ? use : use - DEFICIT;
  return {
    kcal: Math.round(Math.max(floor, wanted) / 50) * 50,
    protein,
    basis: measured === undefined ? 'formula' : 'measured',
    ...(steady ? { steady } : wanted < floor ? { lowest: true } : {}),
  };
}

export type Micro = 'b12' | 'iron' | 'calcium' | 'zinc';
export const MICROS: { key: Micro; label: string; unit: string }[] = [
  { key: 'b12', label: 'Vitamin B12', unit: 'µg' },
  { key: 'iron', label: 'Iron', unit: 'mg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'zinc', label: 'Zinc', unit: 'mg' },
];

/** German/Austrian reference intakes for adults (DGE/ÖGE), a day. Zinc at a medium phytate intake. */
export function microNeeds(p: FoodProfile, today: string): Record<Micro, number> {
  const age = p.birthYear ? Number(today.slice(0, 4)) - p.birthYear : 30;
  const male = p.sex === 'male';
  // sex not given: the higher need of the two
  return { b12: 4, calcium: 1000, iron: male ? 11 : age < 51 ? 16 : 14, zinc: p.sex === 'female' ? 8 : 14 };
}

export interface FoodWeek {
  days: { date: string; kcal: number }[];
  /** averages over finished days with food logged; undefined when there are none */
  average?: Nutrients;
  daysCounted: number;
}

export function foodBetween(meals: Meal[], from: string, to: string, today: string): FoodWeek {
  const days: FoodWeek['days'] = [];
  const sum: Nutrients = { kcal: 0, protein: 0, b12: 0, iron: 0, calcium: 0, zinc: 0 };
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const t = dayTotals(meals, d);
    days.push({ date: d, kcal: t.kcal });
    if (d >= today || t.kcal === 0) continue;
    n++;
    for (const k of Object.keys(sum) as (keyof Nutrients)[]) sum[k] += t[k];
  }
  for (const k of Object.keys(sum) as (keyof Nutrients)[]) sum[k] /= Math.max(1, n);
  return { days, daysCounted: n, ...(n ? { average: sum } : {}) };
}
