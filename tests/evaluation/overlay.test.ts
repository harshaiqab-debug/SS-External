import { evaluate } from '../../src/evaluation/score';
import { idealLine, partStatus, repAt } from '../../src/evaluation/overlay';
import { clip, RIG_HEIGHT_CM } from './clip';

const run = (o = {}) => {
  const r = evaluate(clip('goblet-squat', o), 'goblet-squat', { heightCm: RIG_HEIGHT_CM });
  if (!r.ok) throw new Error(r.problem);
  return r.evaluation;
};

test.each([{}, { flip: true }])('the outline sits on the body when form is good %o', (o) => {
  const e = run(o);
  for (const i of [e.reps[1].start, e.reps[1].peak]) {
    const [, , hip, shoulder] = idealLine(e, i)![0];
    const b = e.bodies[i];
    expect(Math.hypot(hip[0] - b.hip!.x, hip[1] - b.hip!.y)).toBeLessThan(15);
    expect(Math.hypot(shoulder[0] - b.shoulder!.x, shoulder[1] - b.shoulder!.y)).toBeLessThan(15);
  }
});

test('in a shallow squat the outline goes lower than the person, and the thigh turns pink', () => {
  const e = run({ depth: 0.5 });
  const rep = e.reps[0];
  expect(idealLine(e, rep.peak)![0][2][1]).toBeGreaterThan(e.bodies[rep.peak].hip!.y + 30);
  expect(partStatus(e, rep)).toMatchObject({ thigh: 'bad', torso: 'good' });
  expect(repAt(e, 0)).toBeUndefined();
});
