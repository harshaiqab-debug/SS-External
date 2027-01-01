import { isValidWeight } from './calories';
import { addDays } from './stats';
import type { WeighIn } from './types';

/** "72,4" and "72.4" both work; rounded to 0.1 kg. null = not a weight we accept. */
export function parseWeight(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(t)) return null;
  const kg = Math.round(Number(t) * 10) / 10;
  return isValidWeight(kg) ? kg : null;
}

const isRealDate = (x: unknown): x is string =>
  typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && addDays(x, 0) === x;

/** One weigh-in per day, oldest first. A new one for the same day replaces the old. */
export function setWeighIn(list: WeighIn[], entry: WeighIn): WeighIn[] {
  return [...list.filter((w) => w.date !== entry.date), entry].sort((a, b) => (a.date < b.date ? -1 : 1));
}

export const removeWeighIn = (list: WeighIn[], date: string) => list.filter((w) => w.date !== date);

/** Keep what is usable from stored or imported data. */
export function sanitizeWeights(raw: unknown): WeighIn[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, WeighIn>();
  for (const w of raw) if (w && isRealDate(w.date) && isValidWeight(w.kg)) byDate.set(w.date, { date: w.date, kg: w.kg });
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The weight to estimate calories with: the latest weigh-in, else the one typed in Settings. */
export const currentWeight = (weights: WeighIn[] | undefined, fromSettings?: number): number | undefined =>
  weights?.length ? weights[weights.length - 1].kg : fromSettings;

/** Whole-kg axis around the values, at least 2 kg tall so small daily swings stay small. */
export function weightAxis(values: number[]): { min: number; max: number } {
  let min = Math.floor(Math.min(...values) - 0.2);
  let max = Math.ceil(Math.max(...values) + 0.2);
  if (max - min < 2) max = min + 2;
  if ((max - min) % 2) min -= 1; // so the middle line is a whole number too
  return { min, max };
}
