import { interpolatePose, poseToSegments, joints, type Pose } from '../../src/animation/rig';
import { POSES } from '../../src/animation/poses';
import { VARIATIONS } from '../../src/domain/library';

const A: Pose = { hip: [100, 112], torso: 90, neck: 90, shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90, hipL: -90, kneeL: -90, hipR: -90, kneeR: -90 };
const B: Pose = { ...A, hip: [80, 140], kneeL: -110, hipL: -10 };

test('interpolate endpoints and midpoint', () => {
  expect(interpolatePose(A, B, 0)).toEqual(A);
  expect(interpolatePose(A, B, 1)).toEqual(B);
  expect(interpolatePose(A, B, 0.5).kneeL).toBeCloseTo((A.kneeL + B.kneeL) / 2);
  expect(interpolatePose(A, B, 0.5).hip[0]).toBeCloseTo(90);
});

test('standing pose: feet on the floor line below the hip', () => {
  const j = joints(A);
  expect(j.ankleL[0]).toBeCloseTo(100);
  expect(j.ankleL[1]).toBeCloseTo(112 + 36 + 36);
  expect(j.shoulder[1]).toBeLessThan(112);
});

test('ten segments, one per body part', () => expect(poseToSegments(A)).toHaveLength(10));

test('segments stay inside the viewBox for every key pose', () => {
  for (const [id, { keyPoses }] of Object.entries(POSES))
    keyPoses.forEach((p) =>
      poseToSegments(p).forEach((s) =>
        [s.x1, s.y1, s.x2, s.y2].forEach((v) => {
          expect(v, `${id} ${s.part}`).toBeGreaterThanOrEqual(0);
          expect(v, `${id} ${s.part}`).toBeLessThanOrEqual(200);
        }),
      ),
    );
});

test('every variation and warm-up has ≥ 2 key poses', () =>
  Object.keys(VARIATIONS).forEach((id) => expect(POSES[id]?.keyPoses.length, id).toBeGreaterThanOrEqual(2)));

const PARTS = new Set(['torso', 'upperArm', 'forearm', 'thigh', 'shin']);
test('every animation highlights at least one valid body part and any arrow uses a real joint', () => {
  const jointNames = Object.keys(joints(A));
  for (const [id, anim] of Object.entries(POSES)) {
    expect(anim.highlight.length, id).toBeGreaterThan(0);
    anim.highlight.forEach((p) => expect(PARTS.has(p), `${id} ${p}`).toBe(true));
    if (anim.arrow) expect(jointNames, id).toContain(anim.arrow);
  }
});
