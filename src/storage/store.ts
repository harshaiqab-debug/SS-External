import { isValidWeight } from '../domain/calories';
import { LADDERS } from '../domain/library';
import { sanitizeFood } from '../domain/food';
import { sanitizeWeights } from '../domain/weight';
import type { AppState, DayType, ProgressState, SessionLog, SyncMarks } from '../domain/types';

export const STORAGE_KEY = 'tms.state.v1';

export function defaultState(): AppState {
  return { version: 1, history: [], progress: {}, introsSeen: {}, settings: { voice: true }, installHintDismissed: false };
}

type Parsed = { ok: true; state: AppState } | { ok: false; error: string };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const DAY_TYPES: DayType[] = ['push', 'pull', 'legs', 'core'];

export function isSessionLog(x: unknown): x is SessionLog {
  return (
    isObj(x) &&
    typeof x.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x.date) &&
    typeof x.completed === 'boolean' &&
    typeof x.startedAt === 'number' &&
    DAY_TYPES.includes(x.dayType as DayType) &&
    Array.isArray(x.exercises)
  );
}

/** Keep only known ladders, with step indexes clamped to the current library. */
function sanitizeProgress(raw: Record<string, unknown>): ProgressState {
  const out: ProgressState = {};
  for (const [id, p] of Object.entries(raw)) {
    const ladder = LADDERS[id];
    if (!ladder || !isObj(p)) continue;
    const step = typeof p.stepIndex === 'number' && Number.isFinite(p.stepIndex) ? Math.round(p.stepIndex) : 0;
    const streak = typeof p.cleanStreak === 'number' && p.cleanStreak >= 0 ? Math.floor(p.cleanStreak) : 0;
    out[id] = { stepIndex: Math.max(0, Math.min(ladder.steps.length - 1, step)), cleanStreak: streak };
  }
  return out;
}

function sanitizeSync(raw: unknown): SyncMarks | undefined {
  if (!isObj(raw) || !isObj(raw.marks) || !isObj(raw.gone)) return undefined;
  const time = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  return {
    marks: Object.fromEntries(
      Object.entries(raw.marks).filter(([, m]) => Array.isArray(m) && time(m[0]) && typeof m[1] === 'string'),
    ) as SyncMarks['marks'],
    gone: Object.fromEntries(Object.entries(raw.gone).filter(([, t]) => time(t))) as SyncMarks['gone'],
  };
}

export function validate(raw: unknown): Parsed {
  if (!isObj(raw)) return { ok: false, error: 'This file is not a 10-Minute Strength backup.' };
  if (raw.version !== 1) return { ok: false, error: 'This backup is from an unsupported version.' };
  if (!Array.isArray(raw.history) || !isObj(raw.progress)) return { ok: false, error: 'This backup is missing workout data.' };
  if (!raw.history.every(isSessionLog)) return { ok: false, error: 'This backup has damaged workout history.' };
  const d = defaultState();
  const weights = sanitizeWeights(raw.weights);
  const food = sanitizeFood(raw.food);
  const sync = sanitizeSync(raw.sync);
  return {
    ok: true,
    state: {
      version: 1,
      history: raw.history as SessionLog[],
      progress: sanitizeProgress(raw.progress),
      introsSeen: isObj(raw.introsSeen) ? (raw.introsSeen as AppState['introsSeen']) : d.introsSeen,
      settings: isObj(raw.settings)
        ? {
            voice: typeof raw.settings.voice === 'boolean' ? raw.settings.voice : d.settings.voice,
            ...(isValidWeight(raw.settings.weightKg) ? { weightKg: raw.settings.weightKg } : {}),
          }
        : d.settings,
      installHintDismissed: typeof raw.installHintDismissed === 'boolean' ? raw.installHintDismissed : d.installHintDismissed,
      ...(typeof raw.gapEasedAfter === 'string' ? { gapEasedAfter: raw.gapEasedAfter } : {}),
      ...(weights.length ? { weights } : {}),
      ...(food ? { food } : {}),
      ...(sync ? { sync } : {}),
    },
  };
}

export function loadState(storage: Storage = localStorage): AppState {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const r = validate(JSON.parse(raw));
    return r.ok ? r.state : defaultState();
  } catch {
    return defaultState();
  }
}

export function saveState(s: AppState, storage: Storage = localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // storage full or unavailable; the in-memory state still works for this session
  }
}

export function exportState(s: AppState): string {
  return JSON.stringify({ ...s, sync: undefined }, null, 2);
}

export function importState(json: string): Parsed {
  try {
    // a backup counts as old data when it meets the other devices' copy
    const r = validate(JSON.parse(json));
    if (r.ok) delete r.state.sync;
    return r;
  } catch {
    return { ok: false, error: 'This file could not be read as a backup.' };
  }
}

export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
