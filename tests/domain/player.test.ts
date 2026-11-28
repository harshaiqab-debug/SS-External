import { startPlayer, step, cueFor, type PlayerState } from '../../src/domain/player';
import type { PlannedExercise, Workout } from '../../src/domain/types';

const ex = (over: Partial<PlannedExercise>): PlannedExercise => ({
  ladderId: 'squat', stepIndex: 0, variationId: 'bodyweight-squat', target: { kind: 'reps', reps: 8 },
  tempo: 'normal', perSide: false, rounds: 2, restSeconds: 45, ...over,
});
const w: Workout = {
  dayType: 'legs', warmupVariationId: 'march-in-place', estimatedSeconds: 0,
  exercises: [ex({}), ex({ ladderId: 'glute', variationId: 'glute-bridge' }), ex({ ladderId: 'plank', variationId: 'plank', target: { kind: 'time', seconds: 20 } })],
};
const perSideWorkout: Workout = { ...w, exercises: [ex({ ladderId: 'step-up', variationId: 'step-up', perSide: true })] };
const timedPerSide: Workout = { ...w, exercises: [ex({ ladderId: 'side-plank', variationId: 'side-plank', perSide: true, rounds: 1, target: { kind: 'time', seconds: 15 } })] };

const tickN = (s: PlayerState, n: number) => { for (let i = 0; i < n; i++) s = step(s, { type: 'tick' }); return s; };
const toFirstWork = (wk: Workout = w) => tickN(startPlayer(wk, new Set()), 60);
function runToEnd(wk: Workout): PlayerState {
  let s = startPlayer(wk, new Set());
  for (let guard = 0; guard < 10_000 && s.phase !== 'done'; guard++)
    s = s.phase === 'work' && s.remaining === null ? step(s, { type: 'setDone' }) : step(s, { type: 'tick' });
  return s;
}

test('starts in warmup with 60 s', () => expect(startPlayer(w, new Set())).toMatchObject({ phase: 'warmup', remaining: 60, exerciseIndex: 0, round: 1 }));
test('warmup ticks into first work set', () => expect(toFirstWork()).toMatchObject({ phase: 'work', exerciseIndex: 0, round: 1, remaining: null }));
test('intro shown when requested', () => expect(tickN(startPlayer(w, new Set([w.exercises[0].variationId])), 60).phase).toBe('intro'));
test('introDone starts work', () => expect(step(tickN(startPlayer(w, new Set(['bodyweight-squat'])), 60), { type: 'introDone' }).phase).toBe('work'));
test('rep set → rest → next round', () => {
  let s = step(toFirstWork(), { type: 'setDone' });
  expect(s).toMatchObject({ phase: 'rest', remaining: 45 });
  s = tickN(s, 45);
  expect(s).toMatchObject({ phase: 'work', round: 2, exerciseIndex: 0 });
});
test('last round rests then moves to next exercise', () => {
  let s = step(toFirstWork(), { type: 'setDone' });
  s = step(tickN(s, 45), { type: 'setDone' });
  expect(s.phase).toBe('rest');
  s = tickN(s, 45);
  expect(s).toMatchObject({ phase: 'work', exerciseIndex: 1, round: 1 });
});
test('setDone during rest skips the rest', () => expect(step(step(toFirstWork(), { type: 'setDone' }), { type: 'setDone' })).toMatchObject({ phase: 'work', round: 2 }));
test('timed work counts down and finishes on its own', () => {
  let s = step(toFirstWork(), { type: 'skip' });
  s = step(s, { type: 'skip' });
  expect(s).toMatchObject({ phase: 'work', exerciseIndex: 2, remaining: 20 });
  expect(tickN(s, 20).phase).toBe('rest');
});
test('paused ignores ticks', () => {
  const s = step(startPlayer(w, new Set()), { type: 'pause' });
  expect(step(s, { type: 'tick' }).remaining).toBe(60);
  expect(step(step(s, { type: 'resume' }), { type: 'tick' }).remaining).toBe(59);
});
test('completing everything reaches done with no trailing rest', () => {
  const s = runToEnd(w);
  expect(s.phase).toBe('done');
  // last exercise is timed (20 s × 2 rounds) with one rest between: 20 + 45 + 20 ticks
  let t = step(step(toFirstWork(), { type: 'skip' }), { type: 'skip' });
  t = tickN(t, 20 + 45 + 19);
  expect(t.phase).toBe('work');
  expect(step(t, { type: 'tick' }).phase).toBe('done');
});
test('skip moves to next exercise', () => expect(step(toFirstWork(), { type: 'skip' }).exerciseIndex).toBe(1));
test('skip on the last exercise finishes', () => expect(step(step(step(toFirstWork(), { type: 'skip' }), { type: 'skip' }), { type: 'skip' }).phase).toBe('done'));
test('skip during warmup starts the first exercise', () => expect(step(startPlayer(w, new Set()), { type: 'skip' })).toMatchObject({ phase: 'work', exerciseIndex: 0 }));
test('per-side reps go left then right', () => {
  const s = toFirstWork(perSideWorkout);
  expect(s.side).toBe('left');
  const r = step(s, { type: 'setDone' });
  expect(r).toMatchObject({ phase: 'work', side: 'right' });
  expect(step(r, { type: 'setDone' }).phase).toBe('rest');
});
test('per-side timed holds run twice', () => {
  const s = toFirstWork(timedPerSide);
  expect(s).toMatchObject({ side: 'left', remaining: 15 });
  const r = tickN(s, 15);
  expect(r).toMatchObject({ phase: 'work', side: 'right', remaining: 15 });
  expect(tickN(r, 15).phase).toBe('done');
});
test('cue says next exercise name on entering first set', () => {
  const lastWarmupTick = tickN(startPlayer(w, new Set()), 59);
  const firstWork = step(lastWarmupTick, { type: 'tick' });
  expect(cueFor(lastWarmupTick, firstWork).say).toBe('Next: Bodyweight squat');
  expect(cueFor(lastWarmupTick, firstWork).beep).toBe(true);
});
test('cue beeps at 3, 2, 1 of timed phases and is quiet otherwise', () => {
  const s = startPlayer(w, new Set());
  expect(cueFor(s, step(s, { type: 'tick' })).beep).toBe(false);
  const at4 = tickN(s, 56);
  expect(cueFor(at4, step(at4, { type: 'tick' })).beep).toBe(true);
});
test('cue says switch sides', () => {
  const s = toFirstWork(perSideWorkout);
  expect(cueFor(s, step(s, { type: 'setDone' })).say).toBe('Switch sides');
});

test('counts finished sets per exercise; skips and left sides do not count', () => {
  let s = toFirstWork(perSideWorkout);
  expect(s.setsDone).toEqual([0]);
  s = step(s, { type: 'setDone' }); // left side
  expect(s.setsDone).toEqual([0]);
  s = step(s, { type: 'setDone' }); // right side → set complete
  expect(s.setsDone).toEqual([1]);
  let t = step(toFirstWork(), { type: 'skip' });
  expect(t.setsDone).toEqual([0, 0, 0]);
  t = step(t, { type: 'setDone' });
  expect(t.setsDone).toEqual([0, 1, 0]);
});

test('pause does not carry over into the next phase', () => {
  const paused = step(startPlayer(w, new Set()), { type: 'pause' });
  expect(step(paused, { type: 'skip' }).paused).toBe(false);
  const workPaused = step(toFirstWork(), { type: 'pause' });
  expect(step(workPaused, { type: 'setDone' }).paused).toBe(false);
});

test('extend from done continues with the new exercise after a rest', () => {
  const done = runToEnd(w);
  const extra = ex({ ladderId: 'step-up', variationId: 'step-up' });
  let s = step(done, { type: 'extend', exercises: [extra] });
  expect(s).toMatchObject({ phase: 'rest', remaining: w.exercises[2].restSeconds });
  expect(s.workout.extended).toBe(true);
  expect(s.workout.exercises).toHaveLength(4);
  expect(s.setsDone).toHaveLength(4);
  s = tickN(s, w.exercises[2].restSeconds);
  expect(s).toMatchObject({ phase: 'work', exerciseIndex: 3, round: 1 });
  expect(runToEndFrom(s).phase).toBe('done');
});

test('extend outside done is ignored', () => {
  const s = toFirstWork();
  expect(step(s, { type: 'extend', exercises: [ex({})] })).toBe(s);
});

function runToEndFrom(s: PlayerState): PlayerState {
  for (let guard = 0; guard < 10_000 && s.phase !== 'done'; guard++)
    s = s.phase === 'work' && s.remaining === null ? step(s, { type: 'setDone' }) : step(s, { type: 'tick' });
  return s;
}
