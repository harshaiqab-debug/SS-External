import type { Body, Frame, JointName, Point } from './types';

type P = { x: number; y: number };
const DEG = 180 / Math.PI;

export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);

/** Angle at b, 0–180. Null when a point is hidden. */
export function angle(a: P | null, b: P | null, c: P | null): number | null {
  if (!a || !b || !c) return null;
  const d = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * DEG;
  return d > 180 ? 360 - d : d;
}

/** How far the line from → to is above horizontal: 90 = straight up, 0 = level, negative = pointing down. */
export function rise(from: P | null, to: P | null): number | null {
  if (!from || !to) return null;
  return Math.atan2(from.y - to.y, Math.abs(to.x - from.x)) * DEG;
}

/** Lean of hip → shoulder from vertical; positive = forwards, the way the person faces. */
export function lean(b: Body, facing: 1 | -1): number | null {
  if (!b.hip || !b.shoulder) return null;
  return Math.atan2((b.shoulder.x - b.hip.x) * facing, b.hip.y - b.shoulder.y) * DEG;
}

/** Vertical distance of the hip from the shoulder–ankle line, measured square to it: positive = sagging. */
export function hipSag(b: Body): number | null {
  const { shoulder: s, ankle: a, hip: h } = b;
  if (!s || !a || !h) return null;
  const len = dist(s, a);
  if (len === 0 || s.x === a.x) return null;
  const cross = ((a.x - s.x) * (h.y - s.y) - (a.y - s.y) * (h.x - s.x)) / len;
  return a.x > s.x ? cross : -cross;
}

export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
export const median = (values: number[]) => percentile(values, 0.5);

/** The tracker's point numbers: [left, right]. */
const LANDMARK: Record<JointName, [number, number]> = {
  ear: [7, 8],
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  toe: [31, 32],
};
const JOINTS = Object.keys(LANDMARK) as JointName[];
const MIN_VISIBILITY = 0.5;

/** 0 = left side nearest the camera, 1 = right side. */
export function nearSide(frames: Frame[]): 0 | 1 {
  const seen = [0, 0];
  for (const f of frames) {
    if (!f.points) continue;
    for (const j of JOINTS) for (const s of [0, 1]) seen[s] += f.points[LANDMARK[j][s]].v;
  }
  return seen[1] > seen[0] ? 1 : 0;
}

/** Shoulder width against torso length: near 0 from the side, about 0.75 from the front. */
export function sideOnRatio(frames: Frame[]): number {
  const ratios: number[] = [];
  for (const { points: p } of frames) {
    if (!p) continue;
    const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const torso = dist(mid(p[11], p[12]), mid(p[23], p[24]));
    if (torso > 0) ratios.push(dist(p[11], p[12]) / torso);
  }
  return ratios.length ? median(ratios) : 0;
}

/** Near-side joints for every frame, with hidden points dropped and jitter smoothed out. */
export function toBodies(frames: Frame[], side: 0 | 1): Body[] {
  const raw = frames.map((f) => {
    const b = { t: f.t } as Body;
    for (const j of JOINTS) {
      const p = f.points?.[LANDMARK[j][side]];
      b[j] = p && p.v >= MIN_VISIBILITY ? p : null;
    }
    return b;
  });
  const smooth = (j: JointName, i: number): Point | null => {
    const here = raw[i][j];
    if (!here) return null;
    // median of 3 drops one-frame jumps; the average of those medians removes shake
    const med = (k: number, axis: 'x' | 'y') => {
      const near = [raw[k - 1]?.[j], raw[k]?.[j], raw[k + 1]?.[j]].filter((p): p is Point => !!p);
      return near.length ? median(near.map((p) => p[axis])) : here[axis];
    };
    const avg = (axis: 'x' | 'y') => {
      const w = [i - 1, i, i + 1].filter((k) => raw[k]?.[j]);
      let sum = 0;
      let weight = 0;
      for (const k of w) {
        const by = k === i ? 2 : 1;
        sum += med(k, axis) * by;
        weight += by;
      }
      return sum / weight;
    };
    return { x: avg('x'), y: avg('y'), v: here.v };
  };
  return raw.map((b, i) => {
    const out = { t: b.t } as Body;
    for (const j of JOINTS) out[j] = smooth(j, i);
    return out;
  });
}

/** The ear sits at about 92% of a person's height above the heel point. */
const EAR_HEIGHT = 0.92;
const STANDING_WINDOW = 5;

/** Centimetres per pixel, from the second of standing tall at the start of the clip. */
export function scaleFrom(bodies: Body[], heightCm: number | undefined): number | null {
  if (!heightCm) return null;
  const t0 = bodies[0]?.t ?? 0;
  const heights: number[] = [];
  for (const b of bodies) {
    if (b.t - t0 > STANDING_WINDOW) break;
    const straight = angle(b.shoulder, b.hip, b.ankle);
    const up = rise(b.ankle, b.shoulder);
    if (straight === null || up === null || straight < 165 || up < 78 || !b.ear || !b.heel) continue;
    heights.push(b.heel.y - b.ear.y);
  }
  if (heights.length < 4) return null;
  const px = median(heights);
  return px > 0 ? (heightCm * EAR_HEIGHT) / px : null;
}

/** Which way the person faces: toes ahead of heels when upright, head ahead of feet when lying. */
export function facingOf(bodies: Body[]): 1 | -1 {
  let sum = 0;
  for (const b of bodies) {
    if (b.shoulder && b.ankle && Math.abs(rise(b.ankle, b.shoulder)!) < 45) sum += Math.sign(b.shoulder.x - b.ankle.x);
    else if (b.heel && b.toe) sum += Math.sign(b.toe.x - b.heel.x);
  }
  return sum < 0 ? -1 : 1;
}
