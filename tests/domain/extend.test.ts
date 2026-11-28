import { extensionFor, canExtend, withExtension, EXTEND_MIN_SECONDS } from '../../src/domain/extend';
import { generateWorkout, MAX_SECONDS } from '../../src/domain/generator';
import { LADDERS } from '../../src/domain/library';
import type { ProgressState } from '../../src/domain/types';

const days = ['push', 'pull', 'legs', 'core'] as const;
const top: ProgressState = Object.fromEntries(Object.values(LADDERS).map((l) => [l.id, { stepIndex: l.steps.length - 1, cleanStreak: 0 }]));
const base = (dayType: (typeof days)[number], progress: ProgressState = {}, completedSessions = 0, variety = 0) =>
  generateWorkout({ dayType, progress, completedSessions, variety });

test('alternates come first on push day', () => {
  const w = base('push');
  expect(w.exercises.map((e) => e.ladderId)).toContain('db-press');
  const ext = extensionFor(w, {});
  expect(ext[0].ladderId).toBe('db-incline-press');
  expect(ext[0].extra).toBeFalsy();
});

test('leg day gets extra rounds marked extra', () => {
  const w = base('legs');
  const ext = extensionFor(w, {});
  expect(ext.length).toBeGreaterThan(0);
  ext.forEach((e) => {
    expect(e.extra).toBe(true);
    expect(e.rounds).toBe(1);
  });
  expect(ext[0].ladderId).toBe(w.exercises[0].ladderId);
});

test('extension never exceeds cap', () => {
  for (const d of days) for (const p of [{}, top]) for (const c of [0, 50]) for (const v of [0, 1])
    expect(withExtension(base(d, p, c, v), p).estimatedSeconds).toBeLessThanOrEqual(MAX_SECONDS);
});

test('adds at least 120 s when offered', () => {
  for (const d of days) for (const c of [0, 50]) {
    const w = base(d, {}, c);
    if (canExtend(w, {})) expect(withExtension(w, {}).estimatedSeconds - w.estimatedSeconds).toBeGreaterThanOrEqual(EXTEND_MIN_SECONDS);
  }
});

test('beginner days can be extended', () => { for (const d of days) expect(canExtend(base(d), {}), d).toBe(true); });

test('cannot extend twice', () => {
  const w = withExtension(base('push'), {});
  expect(w.extended).toBe(true);
  expect(canExtend(w, {})).toBe(false);
  expect(extensionFor(w, {})).toEqual([]);
});

test('extended workout keeps the original exercises first', () => {
  const w = base('pull');
  const x = withExtension(w, {});
  expect(x.exercises.slice(0, w.exercises.length)).toEqual(w.exercises);
});
