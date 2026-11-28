import { applyResults, movedUp } from '../../src/domain/session';
import { generateWorkout } from '../../src/domain/generator';
import { withExtension } from '../../src/domain/extend';
import { getProgress } from '../../src/domain/progression';

test('extra rounds do not change progression', () => {
  const w = withExtension(generateWorkout({ dayType: 'legs', progress: {}, completedSessions: 0, variety: 0 }), {});
  expect(w.exercises.some((e) => e.extra)).toBe(true);
  const setsDone = w.exercises.map((e) => e.rounds);
  const fb = w.exercises.map(() => undefined) as (undefined | 'too_easy')[];
  fb[0] = 'too_easy';
  const after = applyResults({}, w, setsDone, fb);
  expect(getProgress(after, 'squat').stepIndex).toBe(1);
});

test('partially done exercises only react to too hard', () => {
  const w = generateWorkout({ dayType: 'push', progress: { 'push-horizontal': { stepIndex: 2, cleanStreak: 0 } }, completedSessions: 0, variety: 0 });
  const sets = w.exercises.map(() => 1);
  expect(getProgress(applyResults(w.exercises.length ? { 'push-horizontal': { stepIndex: 2, cleanStreak: 0 } } : {}, w, sets, ['too_easy']), 'push-horizontal').stepIndex).toBe(2);
  expect(getProgress(applyResults({ 'push-horizontal': { stepIndex: 2, cleanStreak: 0 } }, w, sets, ['too_hard']), 'push-horizontal').stepIndex).toBe(1);
});

test('movedUp lists ladders whose step rose, with the next level', () => {
  const ups = movedUp({ squat: { stepIndex: 2, cleanStreak: 1 } }, { squat: { stepIndex: 3, cleanStreak: 0 } });
  expect(ups).toEqual([{ ladderId: 'squat', variationId: 'goblet-squat', target: { kind: 'reps', reps: 8 }, perSide: false }]);
  expect(movedUp({ squat: { stepIndex: 2, cleanStreak: 0 } }, { squat: { stepIndex: 2, cleanStreak: 1 } })).toEqual([]);
});
