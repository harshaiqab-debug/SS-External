import { STORAGE_KEY, defaultState, loadState, saveState, exportState, importState, requestPersistence } from '../../src/storage/store';
import type { AppState } from '../../src/domain/types';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

test('defaults', () => expect(defaultState()).toEqual({ version: 1, history: [], progress: {}, introsSeen: {}, settings: { voice: true }, installHintDismissed: false }));

test('load returns defaults when empty or corrupt', () => {
  const m = memStorage();
  expect(loadState(m)).toEqual(defaultState());
  m.setItem(STORAGE_KEY, '{oops');
  expect(loadState(m)).toEqual(defaultState());
});

test('save/load round-trip', () => {
  const m = memStorage();
  const s: AppState = { ...defaultState(), progress: { squat: { stepIndex: 2, cleanStreak: 1 } } };
  saveState(s, m);
  expect(loadState(m)).toEqual(s);
});

test('export/import round-trip', () => {
  const s: AppState = { ...defaultState(), history: [{ id: 'a', date: '2026-11-01', startedAt: 1, dayType: 'push', completed: true, exercises: [] }] };
  expect(importState(exportState(s))).toEqual({ ok: true, state: s });
});

test('import fills missing optional fields from defaults', () => {
  const r = importState(JSON.stringify({ version: 1, history: [], progress: {} }));
  expect(r).toEqual({ ok: true, state: defaultState() });
});

test('import rejects invalid file without changing data', () => {
  for (const bad of ['not json', '{}', '{"version":2,"history":[],"progress":{}}', '[]', 'null', '{"version":1,"history":{},"progress":{}}']) {
    const r = importState(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  }
});

test('save survives a throwing storage (quota/private mode)', () => {
  const m = memStorage();
  m.setItem = () => { throw new Error('quota'); };
  expect(() => saveState(defaultState(), m)).not.toThrow();
});

test('requestPersistence is false when unsupported', async () => expect(await requestPersistence()).toBe(false));
