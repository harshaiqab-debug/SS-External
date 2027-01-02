/**
 * Keeps the app's data the same on several devices, record by record. Something missing on one side is never
 * taken as deleted, so an empty or old copy can't remove anything. Design: docs/superpowers/specs/2027-01-02-*.
 */
import { isValidWeight } from './calories';
import { checkMeal } from './meal';
import { lastCompleted } from './rotation';
import type { FoodProfile } from './food';
import type { Meal } from './meal';
import type { AppState, ProgressState, SessionLog, SyncMarks, WeighIn } from './types';

/** One record: when it last changed, and its value. No value = deleted. */
export interface Unit {
  t: number;
  v?: unknown;
}
/** h:<workout> w:<date> m:<meal> i:<intro> progress profile kg */
export type Units = Record<string, Unit>;

interface Levels {
  /** start of the last finished workout these levels include */
  last: number;
  progress: ProgressState;
  easedAfter?: string;
}

/** Independent of the order of keys, which changes when data is stored and read again. */
function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join()}]`;
  if (typeof x !== 'object' || x === null) return JSON.stringify(x) ?? 'null';
  return `{${Object.entries(x)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
    .join()}}`;
}

function hash(x: unknown): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const ch of canonical(x)) {
    const c = ch.codePointAt(0)!;
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** Records whose time of change isn't part of them. */
function plainValues(s: AppState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const h of s.history) out[`h:${h.id}`] = h;
  for (const w of s.weights ?? []) out[`w:${w.date}`] = w.kg;
  if (Object.keys(s.progress).length)
    out.progress = { last: lastCompleted(s.history)?.startedAt ?? 0, progress: s.progress, easedAfter: s.gapEasedAfter } satisfies Levels;
  const profile = s.food?.profile ?? {};
  if (Object.values(profile).some((v) => v !== undefined)) out.profile = profile;
  if (s.settings.weightKg !== undefined) out.kg = s.settings.weightKg;
  return out;
}

/** What this device has, with the time of each change. `first` is the time given to data from before the first sync. */
function localUnits(s: AppState, now: number, first: number): { units: Units; marks: SyncMarks['marks'] } {
  const units: Units = {};
  const marks: SyncMarks['marks'] = {};
  const gone = s.sync?.gone ?? {};
  for (const [k, v] of Object.entries(plainValues(s))) {
    const h = hash(v);
    const mark = s.sync?.marks[k];
    const unchanged = mark && mark[1] === h && mark[0] > (gone[k] ?? 0);
    const t = !s.sync ? first : unchanged ? mark[0] : Math.max(now, (mark?.[0] ?? 0) + 1, (gone[k] ?? 0) + 1);
    units[k] = { t, v };
    marks[k] = [t, h];
  }
  for (const m of s.food?.meals ?? []) units[`m:${m.id}`] = m.deleted ? { t: m.updatedAt } : { t: m.updatedAt, v: m };
  for (const [id, n] of Object.entries(s.introsSeen)) units[`i:${id}`] = { t: n, v: n };
  for (const [k, t] of Object.entries(gone)) if (!units[k] || units[k].t <= t) units[k] = { t };
  return { units, marks };
}

const levelsOf = (u: Unit) => (u.v as Partial<Levels> | undefined)?.last ?? 0;

function newer(key: string, a: Unit, b: Unit): boolean {
  if (key === 'progress' && levelsOf(a) !== levelsOf(b)) return levelsOf(a) > levelsOf(b);
  return a.t > b.t;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isUnit = (x: unknown): x is Unit => isObj(x) && typeof x.t === 'number' && Number.isFinite(x.t);

/** Put the other side's records into the state. Records of a kind this version doesn't know are left alone. */
function put(s: AppState, news: Units, keepDeletedMeals: boolean): AppState {
  const history = new Map(s.history.map((h) => [h.id, h]));
  const weights = new Map((s.weights ?? []).map((w) => [w.date, w]));
  const meals = new Map((s.food?.meals ?? []).map((m) => [m.id, m]));
  const introsSeen = { ...s.introsSeen };
  const gone = { ...s.sync?.gone };
  let { progress, gapEasedAfter, settings } = s;
  let profile: FoodProfile = s.food?.profile ?? {};
  for (const [key, { t, v }] of Object.entries(news)) {
    const id = key.slice(2);
    if (v === undefined) {
      if (key.startsWith('w:')) weights.delete(id);
      else if (key.startsWith('m:')) {
        const had = meals.get(id);
        if (had && keepDeletedMeals) meals.set(id, { id, date: had.date, updatedAt: t, name: '', items: [], deleted: true });
        else meals.delete(id);
      } else if (key === 'kg') settings = { ...settings, weightKg: undefined };
      else continue; // workouts can't be deleted in the app
      gone[key] = t;
    } else if (key.startsWith('h:')) history.set(id, v as SessionLog);
    else if (key.startsWith('w:')) weights.set(id, { date: id, kg: v } as WeighIn);
    else if (key.startsWith('m:')) meals.set(id, v as Meal);
    else if (key.startsWith('i:')) introsSeen[id] = Number(v) || 0;
    else if (key === 'kg') settings = { ...settings, weightKg: v as number };
    else if (key === 'profile' && isObj(v)) profile = v;
    else if (key === 'progress' && isObj(v) && isObj(v.progress)) {
      progress = v.progress as ProgressState;
      gapEasedAfter = v.easedAfter as string | undefined;
    }
  }
  return {
    ...s,
    history: [...history.values()].sort((a, b) => a.startedAt - b.startedAt),
    weights: [...weights.values()],
    introsSeen,
    progress,
    gapEasedAfter,
    settings,
    ...(s.food || meals.size || Object.keys(profile).length ? { food: { meals: [...meals.values()], profile } } : {}),
    sync: { marks: s.sync?.marks ?? {}, gone },
  };
}

function usable(key: string, v: unknown, isWorkout: MergeOptions['isWorkout']): boolean {
  const id = key.slice(2);
  if (key.startsWith('h:')) return isWorkout(v) && (v as SessionLog).id === id;
  if (v === undefined) return true;
  if (key.startsWith('w:') || key === 'kg') return isValidWeight(v);
  if (key.startsWith('m:')) return typeof checkMeal(v) !== 'string' && (v as Meal).id === id;
  return true;
}

export interface MergeOptions {
  now: number;
  /** in a conflict between data from before the first sync, the phone's wins */
  phone: boolean;
  /** drops what isn't usable; null = the whole is damaged */
  check: (raw: unknown) => AppState | null;
  isWorkout: (raw: unknown) => boolean;
  /** the food connector still has to hear about meals deleted elsewhere */
  keepDeletedMeals?: boolean;
}
export interface Merged {
  /** the same object when nothing changed */
  state: AppState;
  /** everything both sides know; undefined when the other side lacks nothing */
  send?: Units;
  /** workouts another device recorded */
  workouts: string[];
  /** meals that changed here */
  meals: Meal[];
}

export function mergeDevices(s: AppState, remote: Units, opts: MergeOptions): Merged {
  const theirs = Object.fromEntries(
    Object.entries(remote).filter(([k, u]) => isUnit(u) && usable(k, u.v, opts.isWorkout)),
  );
  const mine = localUnits(s, opts.now, opts.phone ? 2 : 1);
  const news: Units = {};
  for (const [k, u] of Object.entries(theirs)) {
    const have = mine.units[k];
    if (!have ? u.v !== undefined || s.sync?.gone[k] === undefined : newer(k, u, have) || (!s.sync && u.t === have.t && canonical(u) !== canonical(have))) news[k] = u;
  }
  const given = Object.keys(news).length ? put(s, news, !!opts.keepDeletedMeals) : { ...s, sync: { marks: {}, gone: s.sync?.gone ?? {} } };
  const checked = opts.check(given);
  // never swap good data for damaged data
  if (!checked) return { state: s, workouts: [], meals: [] };

  const marks: SyncMarks['marks'] = {};
  for (const [k, v] of Object.entries(plainValues(checked))) marks[k] = [news[k]?.t ?? mine.units[k]?.t ?? opts.now, hash(v)];
  const next: AppState = { ...checked, sync: { marks, gone: checked.sync?.gone ?? {} } };

  const lacking = Object.entries(mine.units).some(([k, u]) => !news[k] && (!theirs[k] || newer(k, u, theirs[k])));
  return {
    state: canonical(next) === canonical(s) ? s : next,
    // `remote` first: records this version doesn't know stay in the inbox
    ...(lacking ? { send: { ...remote, ...mine.units, ...news } } : {}),
    workouts: Object.keys(theirs)
      .filter((k) => k.startsWith('h:') && (!s.sync || !mine.units[k]))
      .map((k) => k.slice(2)),
    meals: (next.food?.meals ?? []).filter((m) => news[`m:${m.id}`]),
  };
}

/** Note a deletion, so that other devices delete the record too. */
export function markGone(s: AppState, key: string, t: number): AppState {
  return { ...s, sync: s.sync && { ...s.sync, gone: { ...s.sync.gone, [key]: Math.max(t, s.sync.gone[key] ?? 0) } } };
}

/** Change the meals, noting the ones that disappear. */
export function withMeals(s: AppState, change: (m: Meal[]) => Meal[], now: number): AppState {
  const before = s.food?.meals ?? [];
  const meals = change(before);
  const left = new Set(meals.map((m) => m.id));
  return before
    .filter((m) => !left.has(m.id))
    .reduce<AppState>((all, m) => markGone(all, `m:${m.id}`, m.deleted ? m.updatedAt : Math.max(now, m.updatedAt + 1)), {
      ...s,
      food: { profile: s.food?.profile ?? {}, meals },
    });
}
