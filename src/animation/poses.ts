import { place, type JointName, type Pose, type Vec } from './rig';

export const FLOOR_Y = 186;
export const BENCH_TOP = 150;

export type PropKind = 'bench-flat' | 'bench-incline' | 'chair' | 'dumbbell-hands' | 'dumbbell-one';

/**
 * x/w position furniture in the 200×200 viewBox.
 * bench-incline: `angle` is the back-pad angle (degrees, absolute, like the rig);
 * the pad starts at (x, BENCH_TOP).
 */
export interface Prop {
  kind: PropKind;
  x?: number;
  w?: number;
  angle?: number;
}

export type BodyPart = 'torso' | 'upperArm' | 'forearm' | 'thigh' | 'shin';

export interface ExerciseAnimation {
  keyPoses: Pose[];
  props: Prop[];
  secondsPerCycle: number;
  /** body parts drawn in the "working muscle" colour */
  highlight: BodyPart[];
  /** joint whose path between the first and last key pose is drawn as a two-way arrow */
  arrow?: JointName;
}

type Angles = Omit<Pose, 'hip'>;

const STAND: Angles = {
  torso: 90, neck: 90,
  shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90,
  hipL: -90, kneeL: -90, hipR: -90, kneeR: -90,
};

const a = (over: Partial<Angles>, base: Angles = STAND): Angles => ({ ...base, ...over });
const arms = (s: number, e: number): Partial<Angles> => ({ shoulderL: s, elbowL: e, shoulderR: s, elbowR: e });
const legs = (h: number, k: number): Partial<Angles> => ({ hipL: h, kneeL: k, hipR: h, kneeR: k });

const FOOT: Vec = [100, FLOOR_Y];
const standing = (over: Partial<Angles> = {}) => place(a(over), 'ankleL', FOOT);

/** straight body from feet to head at `deg` above horizontal (head to the right) */
const plankLine = (deg: number): Partial<Angles> => ({ torso: deg, neck: deg, ...legs(deg + 180, deg + 180) });

const squatBottom: Partial<Angles> = { torso: 55, neck: 70, ...legs(-12, -112) };

// Quadruped (hands and knees), head to the right, knees on the floor
const quad = (over: Partial<Angles>, anchor: 'kneeL' | 'kneeR' = 'kneeL') =>
  place(a({ torso: 18, neck: 18, ...arms(-90, -90), hipL: -90, kneeL: 180, hipR: -90, kneeR: 180, ...over }), anchor, [78, FLOOR_Y - 2]);

// Lying on the back, head to the left
const supine = (over: Partial<Angles>) =>
  place(a({ torso: 180, neck: 180, ...arms(0, 0), ...legs(50, -80), ...over }), 'hip', [104, FLOOR_Y - 6]);

// Seated on a bench seat, facing right
const seated = (over: Partial<Angles>, torso = 95) =>
  place(a({ torso, neck: 90, ...legs(-2, -92), ...over }), 'hip', [92, BENCH_TOP - 4]);

// Chest-supported on an incline bench that rises to the right
const proneIncline = (over: Partial<Angles>) =>
  place(a({ torso: 38, neck: 45, hipL: -108, kneeL: -95, hipR: -103, kneeR: -93, ...over }), 'hip', [88, 117]);

const bridge = (top: boolean, rightLeg?: [number, number]) => {
  const leg: [number, number] = top ? [10, -62] : [50, -80];
  const r = rightLeg ?? leg;
  return place(
    a({ torso: top ? 205 : 180, neck: top ? 195 : 180, ...arms(-2, -2), hipL: leg[0], kneeL: leg[1], hipR: r[0], kneeR: r[1] }),
    'ankleL',
    [132, FLOOR_Y],
  );
};

const DB: Prop = { kind: 'dumbbell-hands' };

export const POSES: Record<string, ExerciseAnimation> = {
  // Warm-ups
  'arm-circles': { keyPoses: [standing(arms(-60, -60)), standing(arms(10, 10)), standing(arms(80, 80))], props: [], secondsPerCycle: 3, highlight: ['upperArm'], arrow: 'handR' },
  'march-in-place': {
    keyPoses: [
      standing({ hipR: -8, kneeR: -95, shoulderL: -60, elbowL: -40, shoulderR: -115, elbowR: -100 }),
      standing({ hipR: -90, kneeR: -90, hipL: -90, shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90 }),
      place(a({ hipL: -8, kneeL: -95, shoulderR: -60, elbowR: -40, shoulderL: -115, elbowL: -100 }), 'ankleR', FOOT),
    ],
    props: [],
    secondsPerCycle: 2, highlight: ['thigh'],
  },
  'cat-cow': { keyPoses: [quad({ torso: 22, neck: -35 }), quad({ torso: 13, neck: 40 })], props: [], secondsPerCycle: 4, highlight: ['torso'] },

  // Push
  'incline-push-up': {
    keyPoses: [
      place(a({ ...plankLine(46), ...arms(-90, -90) }), 'ankleL', [30, FLOOR_Y]),
      place(a({ ...plankLine(37), neck: 40, ...arms(-150, -88) }), 'ankleL', [30, FLOOR_Y]),
    ],
    props: [{ kind: 'bench-flat', x: 100, w: 90 }],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'shoulder',
  },
  'push-up': {
    keyPoses: [
      place(a({ ...plankLine(25), ...arms(-90, -90) }), 'ankleL', [35, FLOOR_Y - 2]),
      place(a({ ...plankLine(17), neck: 20, ...arms(-150, -88) }), 'ankleL', [35, FLOOR_Y - 2]),
    ],
    props: [],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'shoulder',
  },
  'decline-push-up': {
    keyPoses: [
      place(a({ ...plankLine(6), ...arms(-90, -90) }), 'ankleL', [28, BENCH_TOP - 2]),
      place(a({ ...plankLine(-1), neck: 5, ...arms(-150, -88) }), 'ankleL', [28, BENCH_TOP - 2]),
    ],
    props: [{ kind: 'bench-flat', x: 10, w: 55 }],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'shoulder',
  },
  'db-bench-press': {
    keyPoses: [
      place(a({ torso: 180, neck: 180, ...arms(90, 90), ...legs(-10, -90) }), 'hip', [112, BENCH_TOP - 6]),
      place(a({ torso: 180, neck: 180, ...arms(-75, 95), ...legs(-10, -90) }), 'hip', [112, BENCH_TOP - 6]),
    ],
    props: [{ kind: 'bench-flat', x: 50, w: 85 }, DB],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'handR',
  },
  'db-incline-press': {
    keyPoses: [seated({ neck: 120, ...arms(80, 80) }, 140), seated({ neck: 120, ...arms(-120, 85) }, 140)],
    props: [{ kind: 'bench-incline', x: 96, angle: 140 }, DB],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'handR',
  },
  'db-shoulder-press': {
    keyPoses: [seated({ ...arms(90, 90) }), seated({ ...arms(-20, 90) })],
    props: [{ kind: 'bench-incline', x: 92, angle: 95 }, DB],
    secondsPerCycle: 3, highlight: ['upperArm'], arrow: 'handR',
  },
  'bench-dip': {
    keyPoses: [
      place(a({ torso: 92, neck: 90, ...arms(-95, -90), ...legs(0, -72) }), 'handL', [70, BENCH_TOP - 1]),
      place(a({ torso: 96, neck: 95, ...arms(-150, -88), ...legs(0, -50) }), 'handL', [70, BENCH_TOP - 1]),
    ],
    props: [{ kind: 'bench-flat', x: 10, w: 64 }],
    secondsPerCycle: 3, highlight: ['upperArm'], arrow: 'shoulder',
  },

  // Pull
  'chest-supported-row': {
    keyPoses: [proneIncline(arms(-90, -90)), proneIncline(arms(-170, -95))],
    props: [{ kind: 'bench-incline', x: 70, angle: 38 }, DB],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'handR',
  },
  'one-arm-row': {
    keyPoses: [
      place(a({ torso: 15, neck: 15, shoulderL: -90, elbowL: -90, shoulderR: -88, elbowR: -90, hipL: -90, kneeL: 180, hipR: -100, kneeR: -90 }), 'kneeL', [70, BENCH_TOP - 2]),
      place(a({ torso: 15, neck: 15, shoulderL: -90, elbowL: -90, shoulderR: -165, elbowR: -95, hipL: -90, kneeL: 180, hipR: -100, kneeR: -90 }), 'kneeL', [70, BENCH_TOP - 2]),
    ],
    props: [{ kind: 'bench-flat', x: 25, w: 110 }, { kind: 'dumbbell-one' }],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'handR',
  },
  'incline-reverse-fly': {
    keyPoses: [proneIncline(arms(-92, -92)), proneIncline(arms(175, 178))],
    props: [{ kind: 'bench-incline', x: 70, angle: 38 }, DB],
    secondsPerCycle: 3, highlight: ['torso', 'upperArm'], arrow: 'handR',
  },
  'db-curl': { keyPoses: [standing(arms(-90, -88)), standing(arms(-82, 75))], props: [DB], secondsPerCycle: 3, highlight: ['upperArm'], arrow: 'handR' },
  'hammer-curl': { keyPoses: [standing(arms(-92, -90)), standing(arms(-85, 80))], props: [DB], secondsPerCycle: 3, highlight: ['upperArm', 'forearm'], arrow: 'handR' },

  // Legs
  'bodyweight-squat': { keyPoses: [standing(arms(-10, -10)), standing({ ...squatBottom, ...arms(5, 5) })], props: [], secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip' },
  'goblet-squat': {
    keyPoses: [standing(arms(-80, 95)), standing({ ...squatBottom, ...arms(-70, 100) })],
    props: [{ kind: 'dumbbell-one' }],
    secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip',
  },
  'split-squat': {
    keyPoses: [
      place(a({ hipR: -72, kneeR: -95, hipL: -112, kneeL: -115 }), 'ankleR', [130, FLOOR_Y]),
      place(a({ hipR: -8, kneeR: -95, hipL: -95, kneeL: 178 }), 'ankleR', [130, FLOOR_Y]),
    ],
    props: [DB],
    secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip',
  },
  'rfe-split-squat': {
    keyPoses: [
      place(a({ hipR: -78, kneeR: -92, hipL: -125, kneeL: 175 }), 'ankleR', [140, FLOOR_Y]),
      place(a({ hipR: -10, kneeR: -96, hipL: -100, kneeL: 160 }), 'ankleR', [140, FLOOR_Y]),
    ],
    props: [{ kind: 'bench-flat', x: 15, w: 50 }, DB],
    secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip',
  },
  'step-up': {
    keyPoses: [
      place(a({ hipL: -95, kneeL: -95, hipR: 0, kneeR: -95, ...arms(-80, -70) }), 'ankleL', [102, FLOOR_Y]),
      place(a({ hipL: -80, kneeL: -110, ...arms(-90, -90) }), 'ankleR', [139, BENCH_TOP - 2]),
    ],
    props: [{ kind: 'bench-flat', x: 120, w: 70 }],
    secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip',
  },
  'glute-bridge': { keyPoses: [bridge(false), bridge(true)], props: [], secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip' },
  'single-leg-glute-bridge': { keyPoses: [bridge(false, [25, 25]), bridge(true, [8, 8])], props: [], secondsPerCycle: 3, highlight: ['thigh'], arrow: 'hip' },
  'db-rdl': {
    keyPoses: [standing(arms(-90, -90)), standing({ torso: 22, neck: 30, ...arms(-92, -92), ...legs(-78, -96) })],
    props: [DB],
    secondsPerCycle: 4, highlight: ['thigh', 'torso'], arrow: 'shoulder',
  },

  // Core
  plank: {
    keyPoses: [
      place(a({ ...plankLine(12), ...arms(-90, 0) }), 'ankleL', [40, FLOOR_Y - 2]),
      place(a({ ...plankLine(13), neck: 10, ...arms(-90, 0) }), 'ankleL', [40, FLOOR_Y - 2]),
    ],
    props: [],
    secondsPerCycle: 4, highlight: ['torso'],
  },
  'side-plank': {
    keyPoses: [
      place(a({ ...plankLine(14), shoulderL: -90, elbowL: 0, shoulderR: 95, elbowR: 95 }), 'ankleL', [40, FLOOR_Y - 2]),
      place(a({ ...plankLine(15), shoulderL: -90, elbowL: 0, shoulderR: 85, elbowR: 85 }), 'ankleL', [40, FLOOR_Y - 2]),
    ],
    props: [],
    secondsPerCycle: 4, highlight: ['torso'],
  },
  'dead-bug': {
    keyPoses: [
      supine({ ...arms(90, 90), ...legs(90, 0) }),
      supine({ shoulderL: 170, elbowL: 172, shoulderR: 90, elbowR: 90, hipL: 90, kneeL: 0, hipR: 8, kneeR: 6 }),
    ],
    props: [],
    secondsPerCycle: 4, highlight: ['torso'], arrow: 'handL',
  },
  'bird-dog': {
    keyPoses: [quad({}), quad({ shoulderR: 5, elbowR: 5, hipL: 178, kneeL: 178, neck: 15 }, 'kneeR')],
    props: [],
    secondsPerCycle: 4, highlight: ['torso'], arrow: 'handR',
  },
  'russian-twist': {
    keyPoses: [
      place(a({ torso: 115, neck: 100, ...arms(-20, 20), ...legs(40, -50) }), 'hip', [90, FLOOR_Y - 6]),
      place(a({ torso: 115, neck: 100, ...arms(-55, -15), ...legs(40, -50) }), 'hip', [90, FLOOR_Y - 6]),
    ],
    props: [{ kind: 'dumbbell-one' }],
    secondsPerCycle: 2, highlight: ['torso'], arrow: 'handR',
  },
};
