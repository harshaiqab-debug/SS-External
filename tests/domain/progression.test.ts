import { getProgress, recordCompletion, easeAfterGap, daysBetween } from '../../src/domain/progression';
import { LADDERS } from '../../src/domain/library';
import type { ProgressState } from '../../src/domain/types';

test('defaults to the easiest step', () => expect(getProgress({}, 'squat')).toEqual({ stepIndex: 0, cleanStreak: 0 }));

test('push-ups start at 6 reps and "too hard" goes down to 4, even with old push-up progress', () => {
  const old: ProgressState = { 'push-horizontal': { stepIndex: 2, cleanStreak: 1 } };
  expect(LADDERS['push-up'].steps[getProgress(old, 'push-up').stepIndex].target).toEqual({ kind: 'reps', reps: 6 });
  const easier = getProgress(recordCompletion(old, 'push-up', 'too_hard'), 'push-up');
  expect(LADDERS['push-up'].steps[easier.stepIndex].target).toEqual({ kind: 'reps', reps: 4 });
});

test('two clean completions step up', () => {
  let s: ProgressState = {};
  s = recordCompletion(s, 'squat');
  expect(getProgress(s, 'squat').stepIndex).toBe(0);
  s = recordCompletion(s, 'squat', 'just_right');
  expect(getProgress(s, 'squat').stepIndex).toBe(1);
  expect(getProgress(s, 'squat').cleanStreak).toBe(0);
});

test('too easy steps up immediately', () =>
  expect(getProgress(recordCompletion({}, 'squat', 'too_easy'), 'squat').stepIndex).toBe(1));

test('too hard steps back and resets streak', () => {
  const s = recordCompletion({ squat: { stepIndex: 2, cleanStreak: 1 } }, 'squat', 'too_hard');
  expect(getProgress(s, 'squat')).toEqual({ stepIndex: 1, cleanStreak: 0 });
});

test('clamps at ladder ends', () => {
  const top = LADDERS.squat.steps.length - 1;
  expect(getProgress(recordCompletion({ squat: { stepIndex: top, cleanStreak: 0 } }, 'squat', 'too_easy'), 'squat').stepIndex).toBe(top);
  expect(getProgress(recordCompletion({ squat: { stepIndex: top, cleanStreak: 1 } }, 'squat'), 'squat').stepIndex).toBe(top);
  expect(getProgress(recordCompletion({}, 'squat', 'too_hard'), 'squat').stepIndex).toBe(0);
});

test('does not mutate input', () => {
  const s: ProgressState = { squat: { stepIndex: 1, cleanStreak: 1 } };
  recordCompletion(s, 'squat');
  expect(s.squat).toEqual({ stepIndex: 1, cleanStreak: 1 });
});

test('gap of 6 days eases one step', () =>
  expect(easeAfterGap({ squat: { stepIndex: 3, cleanStreak: 1 } }, '2026-11-01', '2026-11-07').squat).toEqual({ stepIndex: 2, cleanStreak: 0 }));
test('gap of 5 days unchanged', () =>
  expect(easeAfterGap({ squat: { stepIndex: 3, cleanStreak: 1 } }, '2026-11-01', '2026-11-06').squat.stepIndex).toBe(3));
test('no last date unchanged', () =>
  expect(easeAfterGap({ squat: { stepIndex: 3, cleanStreak: 0 } }, null, '2026-11-06').squat.stepIndex).toBe(3));
test('gap eases but never below 0', () =>
  expect(easeAfterGap({ squat: { stepIndex: 0, cleanStreak: 1 } }, '2026-10-01', '2026-11-06').squat.stepIndex).toBe(0));
test('daysBetween across DST change', () => expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2));
