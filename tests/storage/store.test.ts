import { STORAGE_KEY, defaultState, loadState, saveState, exportState, importState, requestPersistence } from '../../src/storage/store';
import type { AppState } from '../../src/domain/types';
import { LADDERS } from '../../src/domain/library';

const SQUAT_TOP = LADDERS.squat.steps.length - 1;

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

test('import rejects malformed history entries', () => {
  for (const history of [[null], [{ id: 'a', completed: true, dayType: 'push', startedAt: 1, exercises: [] }], [{ id: 'a', date: 'yesterday', completed: true, dayType: 'push', startedAt: 1, exercises: [] }], [{ id: 'a', date: '2026-11-01', completed: true, dayType: 'arms', startedAt: 1, exercises: [] }]])
    expect(importState(JSON.stringify({ version: 1, history, progress: {} })).ok).toBe(false);
});

test('import drops unknown ladders and clamps out-of-range progress', () => {
  const r = importState(JSON.stringify({ version: 1, history: [], progress: { squat: { stepIndex: 99, cleanStreak: 1 }, nope: { stepIndex: 1, cleanStreak: 0 }, plank: { stepIndex: -3 } } }));
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.state.progress).toEqual({ squat: { stepIndex: SQUAT_TOP, cleanStreak: 1 }, plank: { stepIndex: 0, cleanStreak: 0 } });
});

test('load sanitises stored progress the same way', () => {
  const m = memStorage();
  m.setItem(STORAGE_KEY, JSON.stringify({ version: 1, history: [], progress: { squat: { stepIndex: 99, cleanStreak: 0 } } }));
  expect(loadState(m).progress.squat.stepIndex).toBe(SQUAT_TOP);
});

test('import keeps a valid weightKg and drops an invalid one', () => {
  const ok = importState(JSON.stringify({ version: 1, history: [], progress: {}, settings: { voice: true, weightKg: 82 } }));
  expect(ok.ok && ok.state.settings.weightKg).toBe(82);
  const bad = importState(JSON.stringify({ version: 1, history: [], progress: {}, settings: { voice: true, weightKg: 'lots' } }));
  expect(bad.ok && bad.state.settings.weightKg).toBeUndefined();
});
