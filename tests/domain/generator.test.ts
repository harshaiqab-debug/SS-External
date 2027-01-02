import { generateWorkout, estimateSeconds, MAX_SECONDS } from '../../src/domain/generator';
import { LADDERS } from '../../src/domain/library';
import { MUSCLES } from '../../src/domain/muscles';
import type { ProgressState } from '../../src/domain/types';

const days = ['push', 'pull', 'legs', 'core'] as const;
const topProgress: ProgressState = Object.fromEntries(
  Object.values(LADDERS).map((l) => [l.id, { stepIndex: l.steps.length - 1, cleanStreak: 0 }]),
);

test('push day: flat press every time, nothing overhead, push-ups from 6 reps', () => {
  for (const variety of [0, 1]) {
    const w = generateWorkout({ dayType: 'push', progress: {}, completedSessions: 0, variety });
    expect(w.exercises.map((e) => e.variationId)).toEqual(['incline-push-up', 'db-bench-press', 'dead-bug', 'bench-dip']);
    expect(w.exercises[0].target).toEqual({ kind: 'reps', reps: 6 });
  }
});

test('beginner: 2 rounds, easiest steps', () => {
  const w = generateWorkout({ dayType: 'pull', progress: {}, completedSessions: 0, variety: 0 });
  expect(w.exercises.length).toBeGreaterThan(0);
  w.exercises.forEach((e) => {
    expect(e.rounds).toBe(2);
    expect(e.stepIndex).toBe(0);
  });
});

test('after beginner phase: 3 rounds when it fits', () => {
  const w = generateWorkout({ dayType: 'push', progress: {}, completedSessions: 10, variety: 0 });
  w.exercises.forEach((e) => expect(e.rounds).toBe(3));
});

test('uses progress step for each ladder', () => {
  const w = generateWorkout({ dayType: 'legs', progress: { squat: { stepIndex: 3, cleanStreak: 0 } }, completedSessions: 0, variety: 0 });
  const sq = w.exercises.find((e) => e.ladderId === 'squat')!;
  expect(sq.stepIndex).toBe(3);
  expect(sq.variationId).toBe(LADDERS.squat.steps[3].variationId);
});

test('never exceeds 15 minutes, at any level', () => {
  for (const d of days) for (const p of [{}, topProgress]) for (const c of [0, 50]) for (const v of [0, 1])
    expect(generateWorkout({ dayType: d, progress: p, completedSessions: c, variety: v }).estimatedSeconds).toBeLessThanOrEqual(MAX_SECONDS);
});

test('at least 3 exercises', () => {
  for (const d of days)
    expect(generateWorkout({ dayType: d, progress: topProgress, completedSessions: 50, variety: 0 }).exercises.length).toBeGreaterThanOrEqual(3);
});

test('beginner session is roughly 10 minutes', () => {
  for (const d of days) {
    const s = generateWorkout({ dayType: d, progress: {}, completedSessions: 0, variety: 0 }).estimatedSeconds;
    expect(s).toBeGreaterThanOrEqual(480);
    expect(s).toBeLessThanOrEqual(780);
  }
});

test('variety changes the pick for multi-option slots', () =>
  expect(generateWorkout({ dayType: 'pull', progress: {}, completedSessions: 0, variety: 0 }).exercises.map((e) => e.ladderId))
    .not.toEqual(generateWorkout({ dayType: 'pull', progress: {}, completedSessions: 0, variety: 1 }).exercises.map((e) => e.ladderId)));

test('estimateSeconds: warm-up + work + rests between sets + transitions', () => {
  const s = estimateSeconds({
    dayType: 'push',
    warmupVariationId: 'arm-circles',
    exercises: [{ ladderId: 'x', stepIndex: 0, variationId: 'push-up', target: { kind: 'reps', reps: 10 }, tempo: 'normal', perSide: false, rounds: 2, restSeconds: 30 }],
  });
  // 60 warm-up + 10 transition + 2×30 work + 1 rest (none after last set)
  expect(s).toBe(60 + 10 + 60 + 30);
});

test('estimateSeconds: per-side doubles, slow tempo is 5 s/rep', () => {
  const s = estimateSeconds({
    dayType: 'legs',
    warmupVariationId: 'march-in-place',
    exercises: [{ ladderId: 'x', stepIndex: 0, variationId: 'step-up', target: { kind: 'reps', reps: 10 }, tempo: 'slow', perSide: true, rounds: 1, restSeconds: 30 }],
  });
  expect(s).toBe(60 + 10 + 100);
});

test('out-of-range progress never crashes the generator', () =>
  expect(() => generateWorkout({ dayType: 'legs', progress: { squat: { stepIndex: 99, cleanStreak: 0 } }, completedSessions: 0, variety: 0 })).not.toThrow());

test('after the beginner phase sessions still have at least 4 exercises', () => {
  for (const d of days) {
    const w = generateWorkout({ dayType: d, progress: {}, completedSessions: 20, variety: 0 });
    expect(w.exercises.length, d).toBeGreaterThanOrEqual(4);
    expect(w.estimatedSeconds).toBeLessThanOrEqual(MAX_SECONDS);
  }
});

test('core days rotate through every core exercise, and always train the stomach', () => {
  const seen = new Set<string>();
  for (let variety = 0; variety < 6; variety++) for (const completedSessions of [0, 50]) for (const progress of [{}, topProgress]) {
    const w = generateWorkout({ dayType: 'core', progress, completedSessions, variety });
    expect(w.exercises.length).toBe(4);
    expect(w.estimatedSeconds).toBeLessThanOrEqual(MAX_SECONDS);
    expect(w.exercises.filter((e) => MUSCLES[e.variationId].main.includes('abs')).length).toBeGreaterThanOrEqual(2);
    w.exercises.forEach((e) => seen.add(e.ladderId));
  }
  expect([...seen].sort()).toEqual(Object.values(LADDERS).filter((l) => l.dayTypes.includes('core')).map((l) => l.id).sort());
});
