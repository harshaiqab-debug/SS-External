/**
 * Meals as the app stores them and as the food connector (food-sync/connector) exchanges them.
 * Shared by both, so it must not import anything.
 */
export interface Nutrients {
  kcal: number;
  /** g */
  protein: number;
  /** µg */
  b12: number;
  /** mg */
  iron: number;
  /** mg */
  calcium: number;
  /** mg */
  zinc: number;
}
export interface FoodItem extends Nutrients {
  name: string;
  /** "1 bowl, 200 g". Ends in "×1.5" after the portion was changed in the app. */
  amount: string;
}
export interface Meal {
  id: string;
  /** local YYYY-MM-DD */
  date: string;
  /** local HH:MM */
  time?: string;
  name: string;
  items: FoodItem[];
  /** ms; the newest version wins */
  updatedAt: number;
  /** kept until the other side knows it is gone */
  deleted?: boolean;
}

export const MEAL_ID = /^[A-Za-z0-9.-]{1,64}$/;
/** most one food can hold: anything above is a typing or unit mistake */
const MAX: Nutrients = { kcal: 5000, protein: 300, b12: 100, iron: 100, calcium: 5000, zinc: 100 };
const KEYS = Object.keys(MAX) as (keyof Nutrients)[];
const MAX_ITEMS = 30;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function isDate(x: unknown): x is string {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const d = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x;
}

/** A usable meal, or a sentence saying what is wrong with it. */
export function checkMeal(raw: unknown): Meal | string {
  if (!isObj(raw)) return 'This is not a meal.';
  if (typeof raw.id !== 'string' || !MEAL_ID.test(raw.id)) return 'The meal has no valid id.';
  if (!isDate(raw.date)) return 'The date must be a real day, as YYYY-MM-DD.';
  if (typeof raw.updatedAt !== 'number' || !Number.isFinite(raw.updatedAt)) return 'The meal has no time of change.';
  const base = { id: raw.id, date: raw.date, updatedAt: raw.updatedAt };
  if (raw.deleted === true) return { ...base, name: '', items: [], deleted: true };
  const name = text(raw.name, 80);
  if (!name) return 'The meal needs a name.';
  if (!Array.isArray(raw.items) || raw.items.length === 0) return 'The meal needs at least one food.';
  if (raw.items.length > MAX_ITEMS) return `A meal can have at most ${MAX_ITEMS} foods.`;
  const items: FoodItem[] = [];
  for (const it of raw.items) {
    const itemName = isObj(it) ? text(it.name, 80) : '';
    if (!isObj(it) || !itemName) return 'Every food needs a name.';
    const item = { name: itemName, amount: text(it.amount, 60) } as FoodItem;
    for (const k of KEYS) {
      const v = it[k] ?? (k === 'kcal' ? undefined : 0);
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX[k])
        return `${itemName}: ${k} must be a number from 0 to ${MAX[k]}.`;
      item[k] = k === 'kcal' ? Math.round(v) : Math.round(v * 100) / 100;
    }
    items.push(item);
  }
  const time = typeof raw.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? { time: raw.time } : {};
  return { ...base, ...time, name, items };
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const t: Nutrients = { kcal: 0, protein: 0, b12: 0, iron: 0, calcium: 0, zinc: 0 };
  for (const it of items) for (const k of KEYS) t[k] += it[k];
  return t;
}

export const dayTotals = (meals: Meal[], date: string): Nutrients =>
  sumNutrients(meals.filter((m) => !m.deleted && m.date === date).flatMap((m) => m.items));

const PORTION = /\s*×(\d+(?:\.\d+)?)$/;
export const portionOf = (item: FoodItem): number => Number(PORTION.exec(item.amount)?.[1] ?? 1) || 1;

/** The same food at `portion` times the amount first saved. */
export function withPortion(item: FoodItem, portion: number): FoodItem {
  const by = portion / portionOf(item);
  const out = { ...item, amount: `${item.amount.replace(PORTION, '')}${portion === 1 ? '' : ` ×${portion}`}`.trim() };
  for (const k of KEYS) out[k] = k === 'kcal' ? Math.round(item[k] * by) : Math.round(item[k] * by * 100) / 100;
  return out;
}

/** Take in versions from the other side; the newest version of each meal wins. */
export function mergeMeals(mine: Meal[], theirs: Meal[]): Meal[] {
  const byId = new Map(mine.map((m) => [m.id, m]));
  for (const m of theirs) {
    const have = byId.get(m.id);
    if (!have || m.updatedAt >= have.updatedAt) byId.set(m.id, m);
  }
  return [...byId.values()];
}
