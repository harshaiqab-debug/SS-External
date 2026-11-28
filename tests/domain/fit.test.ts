import { Decoder, Stream } from '@garmin/fitsdk';
import { encodeWorkoutFit, fitFileName } from '../../src/domain/fit';
import type { SessionLog } from '../../src/domain/types';

const START = Date.UTC(2026, 10, 28, 8, 0, 0);
const base: SessionLog = {
  id: 'x', date: '2026-11-28', startedAt: START, dayType: 'push', completed: true, durationSeconds: 720, kcal: 53,
  exercises: [
    { ladderId: 'push-horizontal', stepIndex: 3, setsDone: 3 }, // push-up 6 reps
    { ladderId: 'db-press', stepIndex: 0, setsDone: 2 }, // db bench press 8 reps
    { ladderId: 'dips', stepIndex: 0, setsDone: 0 }, // skipped
  ],
};

function decode(bytes: Uint8Array) {
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  expect(d.isFIT()).toBe(true);
  expect(d.checkIntegrity()).toBe(true);
  const { messages, errors } = d.read();
  expect(errors).toEqual([]);
  return messages as Record<string, any[]>;
}
const active = (m: Record<string, any[]>) => (m.setMesgs ?? []).filter((s) => s.setType === 'active');

test('session is a strength training activity with duration, calories and start', () => {
  const m = decode(encodeWorkoutFit(base));
  expect(m.fileIdMesgs[0].type).toBe('activity');
  const s = m.sessionMesgs[0];
  expect(s.sport).toBe('training');
  expect(s.subSport).toBe('strengthTraining');
  expect(s.totalElapsedTime).toBe(720);
  expect(s.totalTimerTime).toBe(720);
  expect(s.totalCalories).toBe(53);
  expect(new Date(s.startTime).getTime()).toBe(START);
  expect(m.activityMesgs[0].numSessions).toBe(1);
  expect(m.lapMesgs).toHaveLength(1);
});

test('one active set per finished set, skipped exercises omitted, rests between', () => {
  const m = decode(encodeWorkoutFit(base));
  const a = active(m);
  expect(a).toHaveLength(5);
  expect(a.slice(0, 3).every((s) => s.repetitions === 6 && s.category?.[0] === 'pushUp' && s.weight == null)).toBe(true);
  expect(a.slice(3).every((s) => s.repetitions === 8 && s.category?.[0] === 'benchPress' && s.weight === 7.5)).toBe(true);
  expect((m.setMesgs ?? []).filter((s) => s.setType === 'rest')).toHaveLength(4);
});

test('set times fit inside the workout and are in order', () => {
  const m = decode(encodeWorkoutFit(base));
  const sets = m.setMesgs;
  let t = START;
  let total = 0;
  for (const s of sets) {
    const st = new Date(s.startTime).getTime();
    expect(st).toBeGreaterThanOrEqual(t - 1000);
    t = st;
    total += s.duration;
  }
  expect(total).toBeLessThanOrEqual(720 + 1);
});

test('timed holds export as duration without reps; categories map', () => {
  const m = decode(encodeWorkoutFit({ ...base, dayType: 'core', exercises: [{ ladderId: 'plank', stepIndex: 1, setsDone: 2 }, { ladderId: 'squat', stepIndex: 3, setsDone: 1 }, { ladderId: 'row', stepIndex: 0, setsDone: 1 }, { ladderId: 'curl', stepIndex: 0, setsDone: 1 }] }));
  const a = active(m);
  expect(a[0].category[0]).toBe('plank');
  expect(a[0].repetitions).toBeUndefined();
  expect(a.map((s) => s.category[0])).toEqual(['plank', 'plank', 'squat', 'row', 'curl']);
});

test('per-side sets double the reps', () => {
  const m = decode(encodeWorkoutFit({ ...base, dayType: 'legs', exercises: [{ ladderId: 'step-up', stepIndex: 0, setsDone: 1 }] }));
  expect(active(m)[0].repetitions).toBe(12);
});

test('old log exports 10 minutes with computed calories', () => {
  const m = decode(encodeWorkoutFit({ ...base, durationSeconds: undefined, kcal: undefined }, { weightKg: 75 }));
  expect(m.sessionMesgs[0].totalElapsedTime).toBe(600);
  expect(m.sessionMesgs[0].totalCalories).toBe(44);
});

test('all-skipped workout is still a valid file', () => {
  const m = decode(encodeWorkoutFit({ ...base, exercises: base.exercises.map((e) => ({ ...e, setsDone: 0 })) }));
  expect(m.setMesgs ?? []).toHaveLength(0);
  expect(m.sessionMesgs).toHaveLength(1);
});

test('unknown ladder is skipped', () => {
  const m = decode(encodeWorkoutFit({ ...base, exercises: [{ ladderId: 'gone', stepIndex: 0, setsDone: 2 }, { ladderId: 'squat', stepIndex: 99, setsDone: 1 }] }));
  expect(m.setMesgs ?? []).toHaveLength(0);
});

test('file name', () => expect(fitFileName(base)).toBe('strength-2026-11-28-push.fit'));

test('sets carry the exact Garmin exercise name', () => {
  const m = decode(encodeWorkoutFit({ ...base, exercises: [{ ladderId: 'push-horizontal', stepIndex: 3, setsDone: 1 }, { ladderId: 'dead-bug', stepIndex: 0, setsDone: 1 }] }));
  const a = active(m);
  expect(a[0].categorySubtype?.[0]).toBe(77); // push_up_exercise_name.push_up
  expect(a[1].category?.[0]).toBe('hipStability');
  expect(a[1].categorySubtype?.[0]).toBe(1); // dead_bug
});

test('a long workout does not stretch a set beyond 1.5× its estimate', () => {
  const m = decode(encodeWorkoutFit({ ...base, durationSeconds: 3600, exercises: [{ ladderId: 'push-horizontal', stepIndex: 3, setsDone: 1 }] }));
  const set = active(m)[0];
  expect(set.duration).toBeLessThanOrEqual(6 * 3 * 1.5);
  expect(m.sessionMesgs[0].totalElapsedTime).toBe(3600);
});

test('a very short workout scales everything down to fit', () => {
  const m = decode(encodeWorkoutFit({ ...base, durationSeconds: 60 }));
  const total = (m.setMesgs ?? []).reduce((s: number, x: any) => s + x.duration, 0);
  expect(total).toBeLessThanOrEqual(60.01);
});
