/**
 * Side-view stick-figure rig. All angles are ABSOLUTE segment directions in
 * degrees: 0 = pointing right (the way the figure faces), 90 = up, -90 = down,
 * 180 = left. Coordinates live in a 200×200 viewBox with y pointing down.
 */
export type Vec = [number, number];

export interface Pose {
  hip: Vec;
  torso: number; // hip → shoulder
  neck: number; // shoulder → head
  shoulderL: number; // shoulder → elbow (far arm)
  elbowL: number; // elbow → hand
  shoulderR: number; // near arm
  elbowR: number;
  hipL: number; // hip → knee (far leg)
  kneeL: number; // knee → ankle
  hipR: number; // near leg
  kneeR: number;
}

export const LEN = { torso: 46, neck: 6, headR: 9, upperArm: 26, forearm: 24, thigh: 36, shin: 36 } as const;

export function vec(angleDeg: number, len: number): Vec {
  const a = (angleDeg * Math.PI) / 180;
  return [len * Math.cos(a), -len * Math.sin(a)];
}

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

export interface Joints {
  hip: Vec;
  shoulder: Vec;
  neckTop: Vec;
  head: Vec;
  elbowL: Vec;
  handL: Vec;
  elbowR: Vec;
  handR: Vec;
  kneeL: Vec;
  ankleL: Vec;
  kneeR: Vec;
  ankleR: Vec;
}

export function joints(p: Pose): Joints {
  const shoulder = add(p.hip, vec(p.torso, LEN.torso));
  const elbowL = add(shoulder, vec(p.shoulderL, LEN.upperArm));
  const elbowR = add(shoulder, vec(p.shoulderR, LEN.upperArm));
  const kneeL = add(p.hip, vec(p.hipL, LEN.thigh));
  const kneeR = add(p.hip, vec(p.hipR, LEN.thigh));
  return {
    hip: p.hip,
    shoulder,
    neckTop: add(shoulder, vec(p.neck, LEN.neck)),
    head: add(shoulder, vec(p.neck, LEN.neck + LEN.headR)),
    elbowL,
    handL: add(elbowL, vec(p.elbowL, LEN.forearm)),
    elbowR,
    handR: add(elbowR, vec(p.elbowR, LEN.forearm)),
    kneeL,
    ankleL: add(kneeL, vec(p.kneeL, LEN.shin)),
    kneeR,
    ankleR: add(kneeR, vec(p.kneeR, LEN.shin)),
  };
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  part: string;
}

export function poseToSegments(p: Pose): Segment[] {
  const j = joints(p);
  const seg = (part: string, a: Vec, b: Vec): Segment => ({ part, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
  return [
    seg('thighL', j.hip, j.kneeL),
    seg('shinL', j.kneeL, j.ankleL),
    seg('upperArmL', j.shoulder, j.elbowL),
    seg('forearmL', j.elbowL, j.handL),
    seg('torso', j.hip, j.shoulder),
    seg('neck', j.shoulder, j.neckTop),
    seg('thighR', j.hip, j.kneeR),
    seg('shinR', j.kneeR, j.ankleR),
    seg('upperArmR', j.shoulder, j.elbowR),
    seg('forearmR', j.elbowR, j.handR),
  ];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function interpolatePose(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = { hip: [lerp(a.hip[0], b.hip[0], t), lerp(a.hip[1], b.hip[1], t)] } as Pose;
  for (const k of Object.keys(a) as (keyof Pose)[]) {
    if (k === 'hip') continue;
    (out[k] as number) = lerp(a[k] as number, b[k] as number, t);
  }
  return out;
}

export type JointName = Exclude<keyof Joints, never>;

/** Build a pose from angles, shifting it so the named joint lands on `at`. */
export function place(angles: Omit<Pose, 'hip'>, anchor: JointName, at: Vec): Pose {
  const trial: Pose = { ...angles, hip: [0, 0] };
  const j = joints(trial)[anchor];
  return { ...angles, hip: [at[0] - j[0], at[1] - j[1]] };
}

/** Bend both arms so the hands land on `hand`, elbows pointing back towards the feet. */
export function plantHands(p: Pose, hand: Vec): Pose {
  const [sx, sy] = joints(p).shoulder;
  const dx = hand[0] - sx;
  const dy = sy - hand[1];
  const { upperArm: u, forearm: f } = LEN;
  const d = Math.min(Math.hypot(dx, dy), u + f - 0.01);
  const deg = (r: number) => (r * 180) / Math.PI;
  const line = deg(Math.atan2(dy, dx));
  const upper = line - deg(Math.acos((u * u + d * d - f * f) / (2 * u * d)));
  const fore = line + deg(Math.acos((f * f + d * d - u * u) / (2 * f * d)));
  return { ...p, shoulderL: upper, shoulderR: upper, elbowL: fore, elbowR: fore };
}
