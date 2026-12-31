import { EVALUATIONS } from '../../src/evaluation/exercises';
import { evaluate, judge } from '../../src/evaluation/score';
import type { Evaluation, EvaluationOptions, Frame } from '../../src/evaluation/types';
import { VARIATIONS } from '../../src/domain/library';
import { clip, hold, RIG_HEIGHT_CM } from './clip';

const height = { heightCm: RIG_HEIGHT_CM };
function run(frames: Frame[], id: string, o: EvaluationOptions = height): Evaluation {
  const r = evaluate(frames, id, o);
  if (!r.ok) throw new Error(r.problem);
  return r.evaluation;
}
const flagged = (e: Evaluation) => e.checks.filter((c) => c.bad + c.slight > 0).map((c) => c.id);
const REPS = ['push-up', 'bent-over-row', 'goblet-squat', 'db-rdl'];

test('covers the five exercises from the plan, all in the app’s library', () => {
  expect(EVALUATIONS.map((e) => e.id)).toEqual(['push-up', 'bent-over-row', 'goblet-squat', 'db-rdl', 'plank']);
  for (const e of EVALUATIONS) expect(VARIATIONS[e.id]).toBeDefined();
});

describe('good form', () => {
  test.each(REPS)('%s: finds 5 reps and flags nothing, even with shaky tracking', (id) => {
    const e = run(clip(id, { noise: 0.4 }), id);
    expect(e.reps).toHaveLength(5);
    expect(flagged(e)).toEqual([]);
    expect(e.score).toBe(100);
    expect(e.judgedChecks).toBe(e.checks.length);
    expect(e.fixes).toEqual([]);
  });
  test.each(REPS)('%s: scores the same facing left', (id) => {
    const e = run(clip(id, { flip: true }), id);
    expect(e.score).toBe(100);
    expect(e.facing).toBe(-1);
  });
  test('plank: scored in 5-second slices against the chosen time', () => {
    const e = run(hold(21), 'plank', { ...height, holdSeconds: 20 });
    expect(e.reps).toHaveLength(4);
    expect(e.score).toBe(100);
  });
});

describe('deliberate mistakes are caught, and only those', () => {
  test('half-depth squat', () => {
    const e = run(clip('goblet-squat', { depth: 0.6 }), 'goblet-squat');
    expect(e.reps).toHaveLength(5);
    expect(flagged(e)).toEqual(['depth']);
    expect(e.score).toBe(92);
    expect(e.fixes[0].title).toBe('Go a little lower.');
    expect(e.fixes[0].detail).toMatch(/thighs stopped \d+° above level in 5 of 5 reps/);
  });
  test('hips sagging in a push-up', () => {
    const e = run(clip('push-up', { shift: (p) => { p.hip = [p.hip[0], p.hip[1] + 14]; } }), 'push-up');
    expect(flagged(e)).toEqual(expect.arrayContaining(['body-straight', 'hips-in-line']));
    expect(flagged(e)).not.toContain('depth');
    // one mistake, one fix
    expect(e.fixes).toHaveLength(1);
  });
  test('hips piked in a plank reads as too high, not sagging', () => {
    const e = run(hold(21, { shift: (p) => { p.hip = [p.hip[0], p.hip[1] - 9]; } }), 'plank');
    expect(e.checks.find((c) => c.id === 'hips-in-line')!.typical).toBeLessThan(-8);
  });
  test('standing up during the row', () => {
    const e = run(clip('bent-over-row', { bend: (p, f) => ({ ...p, torso: p.torso + 25 * f }) }), 'bent-over-row');
    expect(e.reps).toHaveLength(5);
    expect(flagged(e)).toContain('body-still');
  });
  test('knees locked in the deadlift', () => {
    const e = run(clip('db-rdl', { bend: (p) => ({ ...p, hipL: -90, hipR: -90, kneeL: -90, kneeR: -90 }) }), 'db-rdl');
    expect(e.checks.find((c) => c.id === 'knees-soft')!.bad).toBe(5);
    expect(e.fixes.map((f) => f.title)).toContain('Soften your knees.');
  });
  test('dumbbells drifting forward in the deadlift', () => {
    const e = run(clip('db-rdl', { bend: (p, f) => ({ ...p, shoulderR: -90 + 10 * f, elbowR: -90 + 10 * f }) }), 'db-rdl');
    expect(e.checks.find((c) => c.id === 'hands-close')!.bad).toBe(5);
  });
  test('dropping fast', () => {
    const e = run(clip('goblet-squat', { down: 0.4 }), 'goblet-squat');
    expect(flagged(e)).toEqual(['lowering']);
  });
  test('heels lifting in the squat', () => {
    const e = run(clip('goblet-squat', { shift: (p, f) => { p.heel = [p.heel[0], p.heel[1] - 6 * f]; } }), 'goblet-squat');
    expect(flagged(e)).toEqual(['heels']);
  });
  test('a plank shorter than its target', () => {
    const e = run(hold(12), 'plank', { ...height, holdSeconds: 20 });
    expect(flagged(e)).toEqual(['hold-time']);
    expect(e.score).toBe(92);
  });
});

test('times a rep the way people move, easing in and out', () => {
  // 1.5 s down, eased like the app's animation
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  const e = run(clip('goblet-squat', { down: 1.5, up: 1.5, ease }), 'goblet-squat');
  expect(e.reps[1].lowering).toBeGreaterThan(1.3);
  expect(e.reps[1].lowering).toBeLessThan(1.7);
});

test('a slow set is judged against 3 seconds down', () => {
  const frames = clip('goblet-squat', { reps: 3 });
  expect(flagged(run(frames, 'goblet-squat', { ...height, slow: true }))).toEqual(['lowering']);
  expect(flagged(run(clip('goblet-squat', { reps: 3, down: 3.2 }), 'goblet-squat', { ...height, slow: true }))).toEqual([]);
});

describe('no guessing', () => {
  test('without a height, centimetre checks are left out and say why', () => {
    const e = run(clip('goblet-squat'), 'goblet-squat', {});
    const heels = e.checks.find((c) => c.id === 'heels')!;
    expect(heels.typical).toBeNull();
    expect(heels.whyMissing).toBe('needs your height');
    expect(e.judgedChecks).toBe(4);
  });
  test('without standing tall first, centimetre checks are left out', () => {
    const e = run(clip('push-up', { standing: false }), 'push-up');
    expect(e.checks.find((c) => c.id === 'hips-in-line')!.whyMissing).toMatch(/standing tall/);
  });
  test('a hidden joint leaves its check out', () => {
    const e = run(clip('goblet-squat', { hide: [31] }), 'goblet-squat');
    expect(e.checks.find((c) => c.id === 'heels')!.whyMissing).toBe('your joints were hidden');
  });
  test('says so instead of scoring when it cannot judge', () => {
    expect(evaluate(clip('goblet-squat', { width: 36 }), 'goblet-squat', height)).toEqual({ ok: false, problem: 'not-side-on' });
    expect(evaluate(clip('goblet-squat', { reps: 0, rest: 5 }), 'goblet-squat', height)).toEqual({ ok: false, problem: 'no-reps' });
    expect(evaluate(clip('goblet-squat').map((f) => ({ ...f, points: null })), 'goblet-squat')).toEqual({ ok: false, problem: 'no-person' });
    // an upright squat is never a push-up
    expect(evaluate(clip('goblet-squat'), 'push-up', height)).toEqual({ ok: false, problem: 'no-reps' });
  });
  test('an unfinished last rep is not counted', () => {
    const f = clip('goblet-squat', { reps: 3 });
    expect(run(f.slice(0, f.length - 25), 'goblet-squat').reps).toHaveLength(2);
  });
  test('one bad rep in five is not turned into a fix', () => {
    const good = clip('goblet-squat', { reps: 4 });
    const t = good[good.length - 1].t + 1 / 15;
    const shallow = clip('goblet-squat', { reps: 1, depth: 0.7, standing: false }).map((f) => ({ ...f, t: f.t + t }));
    const e = run([...good, ...shallow], 'goblet-squat');
    expect(e.reps).toHaveLength(5);
    expect(e.failedChecks).toBe(1);
    expect(e.fixes).toEqual([]);
  });
});

test('limits: between the two is slightly off', () => {
  const l = { kind: 'atLeast', good: 165, bad: 155 } as const;
  expect([165, 160, 155, 154].map((v) => judge(v, l))).toEqual(['good', 'slight', 'slight', 'bad']);
  const b = { kind: 'between', range: [130, 145, 170, 176] as [number, number, number, number] } as const;
  expect([129, 140, 150, 173, 177].map((v) => judge(v, b))).toEqual(['bad', 'slight', 'good', 'slight', 'bad']);
});
