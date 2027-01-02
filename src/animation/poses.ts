import { place, plantHands, type JointName, type Pose, type Vec } from './rig';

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

export interface ExerciseAnimation {
  keyPoses: Pose[];
  props: Prop[];
  secondsPerCycle: number;
  /** the far foot rests on its laces, in line with the shin */
  lacesDown?: boolean;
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
  place(a({ torso, neck: 90, ...legs(-6, -92), ...over }), 'hip', [92, BENCH_TOP - 8]);

// Chest-supported on an incline bench that rises to the right
const proneIncline = (over: Partial<Angles>) =>
  place(a({ torso: 38, neck: 45, hipL: -108, kneeL: -95, hipR: -103, kneeR: -93, ...over }), 'hip', [88, 113]);

const bridge = (top: boolean, rightLeg?: [number, number]) => {
  const leg: [number, number] = top ? [10, -62] : [50, -80];
  const r = rightLeg ?? leg;
  return place(
    a({ torso: top ? 205 : 180, neck: top ? 195 : 180, ...arms(-2, -2), hipL: leg[0], kneeL: leg[1], hipR: r[0], kneeR: r[1] }),
    'ankleL',
    [132, FLOOR_Y],
  );
};

// Hinged at the hips with soft knees
const bentOver = (over: Partial<Angles>) => standing({ torso: 28, neck: 34, ...legs(-60, -108), ...over });

// Sitting on the edge of a flat bench, leaning over the knees
const seatedLean = (over: Partial<Angles>) =>
  place(a({ torso: 34, neck: 40, ...legs(-6, -92), ...over }), 'hip', [82, BENCH_TOP - 8]);

// Far knee and hand on the bench, near foot on the floor with the knee bent
const ROW_KNEE: Vec = [70, BENCH_TOP - 2];
const oneArmRow = (over: Partial<Angles>) => {
  const p = place(a({ torso: 19, neck: 22, hipL: -62, kneeL: 180, hipR: -70, kneeR: -110 }), 'kneeL', ROW_KNEE);
  return { ...plantHands(p, [106, BENCH_TOP - 2]), ...over };
};

// Hands on the bench edge, body straight; `drive` brings one knee to the chest
const climber = (drive: Partial<Angles> = {}) =>
  plantHands(place(a({ ...plankLine(39), ...drive }), drive.hipL === undefined ? 'ankleL' : 'ankleR', [22, FLOOR_Y - 10]), [113, BENCH_TOP - 3]);

const DB: Prop = { kind: 'dumbbell-hands' };

export const POSES: Record<string, ExerciseAnimation> = {
  // Warm-ups
  'arm-circles': { keyPoses: [standing(arms(-60, -60)), standing(arms(10, 10)), standing(arms(80, 80))], props: [], secondsPerCycle: 3, arrow: 'handR' },
  'march-in-place': {
    keyPoses: [
      standing({ hipR: -8, kneeR: -95, shoulderL: -60, elbowL: -40, shoulderR: -115, elbowR: -100 }),
      standing({ hipR: -90, kneeR: -90, hipL: -90, shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90 }),
      place(a({ hipL: -8, kneeL: -95, shoulderR: -60, elbowR: -40, shoulderL: -115, elbowL: -100 }), 'ankleR', FOOT),
    ],
    props: [],
    secondsPerCycle: 2,
  },
  'cat-cow': { keyPoses: [quad({ torso: 22, neck: -35 }), quad({ torso: 13, neck: 40 })], props: [], secondsPerCycle: 4, },

  // Push
  'incline-push-up': {
    keyPoses: [
      plantHands(place(a(plankLine(39)), 'ankleL', [22, FLOOR_Y - 10]), [113, BENCH_TOP - 3]),
      plantHands(place(a({ ...plankLine(30), neck: 34 }), 'ankleL', [22, FLOOR_Y - 10]), [113, BENCH_TOP - 3]),
    ],
    props: [{ kind: 'bench-flat', x: 100, w: 90 }],
    secondsPerCycle: 3, arrow: 'shoulder',
  },
  'push-up': {
    keyPoses: [
      plantHands(place(a(plankLine(20)), 'ankleL', [30, FLOOR_Y - 10]), [136, FLOOR_Y]),
      plantHands(place(a({ ...plankLine(11), neck: 16 }), 'ankleL', [30, FLOOR_Y - 10]), [136, FLOOR_Y]),
    ],
    props: [],
    secondsPerCycle: 3, arrow: 'shoulder',
  },
  'decline-push-up': {
    keyPoses: [
      plantHands(place(a(plankLine(1)), 'ankleL', [28, BENCH_TOP - 12]), [140, FLOOR_Y]),
      plantHands(place(a({ ...plankLine(-6), neck: 2 }), 'ankleL', [28, BENCH_TOP - 12]), [140, FLOOR_Y]),
    ],
    props: [{ kind: 'bench-flat', x: 6, w: 50 }],
    secondsPerCycle: 3, arrow: 'shoulder',
  },
  'db-bench-press': {
    keyPoses: [
      place(a({ torso: 180, neck: 180, ...arms(90, 90), ...legs(-14, -90) }), 'hip', [112, BENCH_TOP - 10]),
      place(a({ torso: 180, neck: 180, ...arms(-75, 95), ...legs(-14, -90) }), 'hip', [112, BENCH_TOP - 10]),
    ],
    props: [{ kind: 'bench-flat', x: 50, w: 85 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'db-incline-press': {
    keyPoses: [seated({ neck: 120, ...arms(80, 80) }, 140), seated({ neck: 120, ...arms(-95, 85) }, 140)],
    props: [{ kind: 'bench-incline', x: 74, angle: 140 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'db-shoulder-press': {
    keyPoses: [seated({ ...arms(90, 90) }), seated({ ...arms(-20, 90) })],
    props: [{ kind: 'bench-incline', x: 76, angle: 95 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'bench-dip': {
    keyPoses: [
      place(a({ torso: 92, neck: 90, ...arms(-100, -88), ...legs(-4, -50) }), 'handL', [70, BENCH_TOP - 3]),
      place(a({ torso: 96, neck: 95, ...arms(-160, -80), ...legs(16, -34) }), 'handL', [70, BENCH_TOP - 3]),
    ],
    props: [{ kind: 'bench-flat', x: 10, w: 64 }],
    secondsPerCycle: 3, arrow: 'shoulder',
  },

  // Pull
  'bent-over-row': {
    keyPoses: [bentOver(arms(-90, -90)), bentOver(arms(-172, -92))],
    props: [DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'seated-reverse-fly': {
    keyPoses: [seatedLean(arms(-90, -90)), seatedLean({ shoulderR: -155, elbowR: -165, shoulderL: 12, elbowL: 22 })],
    props: [{ kind: 'bench-flat', x: 30, w: 66 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'chest-supported-row': {
    keyPoses: [proneIncline(arms(-90, -90)), proneIncline(arms(-170, -95))],
    props: [{ kind: 'bench-incline', x: 70, angle: 38 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'one-arm-row': {
    keyPoses: [oneArmRow({ shoulderR: -88, elbowR: -90 }), oneArmRow({ shoulderR: -165, elbowR: -95 })],
    props: [{ kind: 'bench-flat', x: 25, w: 110 }, { kind: 'dumbbell-one' }],
    lacesDown: true,
    secondsPerCycle: 3, arrow: 'handR',
  },
  'incline-reverse-fly': {
    keyPoses: [proneIncline(arms(-92, -92)), proneIncline({ shoulderR: -155, elbowR: -165, shoulderL: 12, elbowL: 22 })],
    props: [{ kind: 'bench-incline', x: 70, angle: 38 }, DB],
    secondsPerCycle: 3, arrow: 'handR',
  },
  'db-curl': { keyPoses: [standing(arms(-90, -88)), standing(arms(-82, 75))], props: [DB], secondsPerCycle: 3, arrow: 'handR' },
  'hammer-curl': { keyPoses: [standing(arms(-92, -90)), standing(arms(-85, 80))], props: [DB], secondsPerCycle: 3, arrow: 'handR' },

  // Legs
  'bodyweight-squat': { keyPoses: [standing(arms(-10, -10)), standing({ ...squatBottom, ...arms(5, 5) })], props: [], secondsPerCycle: 3, arrow: 'hip' },
  'goblet-squat': {
    keyPoses: [standing(arms(-100, 40)), standing({ ...squatBottom, ...arms(-100, 30) })],
    props: [{ kind: 'dumbbell-one' }],
    secondsPerCycle: 3, arrow: 'hip',
  },
  'split-squat': {
    keyPoses: [
      place(a({ hipR: -72, kneeR: -95, hipL: -112, kneeL: -115 }), 'ankleR', [130, FLOOR_Y]),
      place(a({ hipR: -8, kneeR: -95, hipL: -95, kneeL: -182 }), 'ankleR', [130, FLOOR_Y]),
    ],
    props: [DB],
    secondsPerCycle: 3, arrow: 'hip',
  },
  'rfe-split-squat': {
    keyPoses: [
      place(a({ hipR: -78, kneeR: -92, hipL: -125, kneeL: 175 }), 'ankleR', [140, FLOOR_Y]),
      place(a({ hipR: -10, kneeR: -96, hipL: -100, kneeL: 160 }), 'ankleR', [140, FLOOR_Y]),
    ],
    props: [{ kind: 'bench-flat', x: 15, w: 50 }, DB],
    lacesDown: true,
    secondsPerCycle: 3, arrow: 'hip',
  },
  'step-up': {
    keyPoses: [
      place(a({ hipL: -95, kneeL: -95, hipR: 0, kneeR: -95, ...arms(-80, -70) }), 'ankleL', [102, FLOOR_Y]),
      place(a({ hipL: -80, kneeL: -110, ...arms(-90, -90) }), 'ankleR', [139, BENCH_TOP - 2]),
    ],
    props: [{ kind: 'bench-flat', x: 120, w: 70 }],
    secondsPerCycle: 3, arrow: 'hip',
  },
  'glute-bridge': { keyPoses: [bridge(false), bridge(true)], props: [], secondsPerCycle: 3, arrow: 'hip' },
  'single-leg-glute-bridge': { keyPoses: [bridge(false, [25, 25]), bridge(true, [8, 8])], props: [], secondsPerCycle: 3, arrow: 'hip' },
  'db-rdl': {
    keyPoses: [standing(arms(-90, -90)), standing({ torso: 22, neck: 30, ...arms(-92, -92), ...legs(-78, -96) })],
    props: [DB],
    secondsPerCycle: 4, arrow: 'shoulder',
  },

  // Core
  plank: {
    keyPoses: [
      place(a({ ...plankLine(8), ...arms(-90, 0) }), 'ankleL', [40, FLOOR_Y - 10]),
      place(a({ ...plankLine(9), neck: 6, ...arms(-90, 0) }), 'ankleL', [40, FLOOR_Y - 10]),
    ],
    props: [],
    secondsPerCycle: 4,
  },
  'side-plank': {
    keyPoses: [
      place(a({ ...plankLine(14), shoulderL: -90, elbowL: 0, shoulderR: 95, elbowR: 95 }), 'ankleL', [40, FLOOR_Y - 2]),
      place(a({ ...plankLine(15), shoulderL: -90, elbowL: 0, shoulderR: 85, elbowR: 85 }), 'ankleL', [40, FLOOR_Y - 2]),
    ],
    props: [],
    secondsPerCycle: 4,
  },
  'dead-bug': {
    keyPoses: [
      supine({ ...arms(90, 90), ...legs(90, 0) }),
      supine({ shoulderL: 170, elbowL: 172, shoulderR: 90, elbowR: 90, hipL: 90, kneeL: 0, hipR: 8, kneeR: 6 }),
    ],
    props: [],
    secondsPerCycle: 4, arrow: 'handL',
  },
  'bird-dog': {
    keyPoses: [quad({}), quad({ shoulderR: 5, elbowR: 5, hipL: -182, kneeL: 178, neck: 15 }, 'kneeR')],
    props: [],
    secondsPerCycle: 4, arrow: 'handR',
  },
  'russian-twist': {
    keyPoses: [
      place(a({ torso: 115, neck: 100, ...arms(-20, 20), ...legs(40, -50) }), 'hip', [90, FLOOR_Y - 6]),
      place(a({ torso: 115, neck: 100, ...arms(-55, -15), ...legs(40, -50) }), 'hip', [90, FLOOR_Y - 6]),
    ],
    props: [{ kind: 'dumbbell-one' }],
    secondsPerCycle: 2, arrow: 'handR',
  },
  'toe-tap': {
    keyPoses: [supine(legs(90, 0)), supine({ hipL: 90, kneeL: 0, hipR: 50, kneeR: -66 })],
    props: [],
    secondsPerCycle: 3, arrow: 'ankleR',
  },
  'reverse-crunch': {
    keyPoses: [
      place(a({ torso: 180, neck: 180, ...arms(-2, -2), ...legs(90, 0) }), 'shoulder', [58, FLOOR_Y - 6]),
      place(a({ torso: 205, neck: 180, ...arms(-2, -2), ...legs(138, 40) }), 'shoulder', [58, FLOOR_Y - 6]),
    ],
    props: [],
    secondsPerCycle: 3, arrow: 'kneeR',
  },
  'mountain-climber': {
    keyPoses: [climber({ hipR: 335, kneeR: 225 }), climber(), climber({ hipL: 335, kneeL: 225 })],
    props: [{ kind: 'bench-flat', x: 100, w: 90 }],
    secondsPerCycle: 6, arrow: 'kneeR',
  },
  'suitcase-march': {
    keyPoses: [
      standing({ hipR: -8, kneeR: -95 }),
      standing(),
      place(a({ hipL: -8, kneeL: -95 }), 'ankleR', FOOT),
    ],
    props: [{ kind: 'dumbbell-one' }],
    secondsPerCycle: 4,
  },
};
