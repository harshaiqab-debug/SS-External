import { Decoder, Stream } from '@garmin/fitsdk';
import { GARMIN_EXERCISE } from '../../src/domain/fit';
import { GARMIN_KEY, garminWorkout } from '../../src/domain/garminSets';
import { VARIATIONS } from '../../src/domain/library';
import type { SessionLog } from '../../src/domain/types';

const log: SessionLog = {
  id: 'x', date: '2026-12-31', startedAt: 1_798_715_437_000, dayType: 'legs', completed: true, durationSeconds: 1354,
  exercises: [
    { ladderId: 'squat', stepIndex: 0, setsDone: 2 },
    { ladderId: 'db-press', stepIndex: 0, setsDone: 1 },
    { ladderId: 'plank', stepIndex: 0, setsDone: 1 },
    { ladderId: 'dips', stepIndex: 0, setsDone: 0 },
  ],
};

test('every exercise Garmin can take has a key', () => {
  expect(Object.keys(GARMIN_KEY).sort()).toEqual(Object.keys(GARMIN_EXERCISE).sort());
  for (const id of Object.keys(GARMIN_KEY)) expect(VARIATIONS[id]).toBeDefined();
});

test('every exercise goes to Garmin by name, because a category alone can come without muscles', () => {
  for (const [id, [, name]] of Object.entries(GARMIN_KEY)) expect(name, id).toBeTruthy();
  for (const [id, [, name]] of Object.entries(GARMIN_EXERCISE)) expect(name, id).toBeDefined();
});

test('finished sets carry exercise, reps, weight and time; skipped ones are left out', () => {
  const w = garminWorkout(log);
  expect(w).toMatchObject({ v: 1, id: 'x', startedAt: log.startedAt, durationSeconds: 1354 });
  expect(w.sets.map((s) => s.category)).toEqual(['SQUAT', 'SQUAT', 'BENCH_PRESS', 'PLANK']);
  expect(w.sets[0]).toEqual({ category: 'SQUAT', name: 'AIR_SQUAT', reps: 8, seconds: 24 });
  expect(w.sets[2].weightKg).toBe(7.5);
  expect(w.sets[3].reps).toBeUndefined();
  const bytes = Array.from(atob(w.fit), (c) => c.charCodeAt(0));
  expect(new Decoder(Stream.fromByteArray(bytes)).checkIntegrity()).toBe(true);
});
