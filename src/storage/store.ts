import type { AppState } from '../domain/types';

export const STORAGE_KEY = 'tms.state.v1';

export function defaultState(): AppState {
  return { version: 1, history: [], progress: {}, introsSeen: {}, settings: { voice: true }, installHintDismissed: false };
}

type Parsed = { ok: true; state: AppState } | { ok: false; error: string };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function validate(raw: unknown): Parsed {
  if (!isObj(raw)) return { ok: false, error: 'This file is not a 10-Minute Strength backup.' };
  if (raw.version !== 1) return { ok: false, error: 'This backup is from an unsupported version.' };
  if (!Array.isArray(raw.history) || !isObj(raw.progress)) return { ok: false, error: 'This backup is missing workout data.' };
  const d = defaultState();
  return {
    ok: true,
    state: {
      version: 1,
      history: raw.history as AppState['history'],
      progress: raw.progress as AppState['progress'],
      introsSeen: isObj(raw.introsSeen) ? (raw.introsSeen as AppState['introsSeen']) : d.introsSeen,
      settings: isObj(raw.settings) ? { ...d.settings, ...(raw.settings as Partial<AppState['settings']>) } : d.settings,
      installHintDismissed: typeof raw.installHintDismissed === 'boolean' ? raw.installHintDismissed : d.installHintDismissed,
      ...(typeof raw.gapEasedAfter === 'string' ? { gapEasedAfter: raw.gapEasedAfter } : {}),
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
  return JSON.stringify(s, null, 2);
}

export function importState(json: string): Parsed {
  try {
    return validate(JSON.parse(json));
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
