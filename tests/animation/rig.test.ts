import { interpolatePose, poseToSegments, joints, type Pose } from '../../src/animation/rig';
import { POSES } from '../../src/animation/poses';
import { footAngle, viewBoxFor } from '../../src/animation/Figure';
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

test('any arrow uses a real joint', () => {
  const jointNames = Object.keys(joints(A));
  for (const [id, anim] of Object.entries(POSES)) if (anim.arrow) expect(jointNames, id).toContain(anim.arrow);
});

test('no limb swings the long way round between key poses', () => {
  for (const [id, { keyPoses }] of Object.entries(POSES))
    for (let i = 1; i < keyPoses.length; i++)
      for (const [k, v] of Object.entries(keyPoses[i]))
        if (k !== 'hip') expect(Math.abs((v as number) - (keyPoses[i - 1][k as keyof Pose] as number)), `${id} ${k}`).toBeLessThanOrEqual(180);
});

test('hands stay planted during push-ups and dips', () => {
  for (const id of ['incline-push-up', 'push-up', 'decline-push-up', 'bench-dip', 'mountain-climber']) {
    const [a, b] = POSES[id].keyPoses.map((p) => joints(p).handR);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1]), id).toBeLessThan(1);
  }
});

test('a standing foot stays flat when the shin leans, and toes point down off the floor', () => {
  expect(footAngle([100, 186], -112)).toBe(0);
  expect(footAngle([100, 100], -112)).toBe(-22);
});

test('the picture frame contains the whole movement', () => {
  for (const [id, anim] of Object.entries(POSES)) {
    const [x, y, size] = viewBoxFor(anim);
    for (const p of anim.keyPoses)
      for (const [jx, jy] of Object.values(joints(p)).filter(Array.isArray)) {
        expect(jx, id).toBeGreaterThan(x);
        expect(jx, id).toBeLessThan(x + size);
        expect(jy, id).toBeGreaterThan(y);
        expect(jy, id).toBeLessThan(y + size);
      }
  }
});

test('one-arm row: the standing knee is bent and the resting hand stays on the bench', () => {
  const [a, b] = POSES['one-arm-row'].keyPoses;
  for (const p of [a, b]) {
    expect(Math.abs(p.hipR - p.kneeR)).toBeGreaterThanOrEqual(25);
    expect(Math.abs(joints(p).ankleR[1] - 186)).toBeLessThan(3);
    expect(Math.abs(joints(p).handL[1] - 150)).toBeLessThan(6);
  }
  expect(joints(a).handL).toEqual(joints(b).handL);
});

test('lying core moves keep the head and shoulders on the floor', () => {
  for (const id of ['toe-tap', 'reverse-crunch']) {
    const [a, b] = POSES[id].keyPoses.map(joints);
    expect(Math.hypot(a.shoulder[0] - b.shoulder[0], a.shoulder[1] - b.shoulder[1]), id).toBeLessThan(1);
    expect(Math.hypot(a.head[0] - b.head[0], a.head[1] - b.head[1]), id).toBeLessThan(1);
  }
});
