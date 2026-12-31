import { interpolatePose, joints, place, type Pose, type Vec } from '../../src/animation/rig';
import { IDEAL } from '../../src/evaluation/ideal';
import type { Frame, Point } from '../../src/evaluation/types';

const PX = 5;
export const FPS = 15;
/** ear to heel on the rig, in its own units, so a "height" can be given that makes 1 unit = 1 cm */
export const RIG_HEIGHT_CM = 133 / 0.92;

const STANDING: Pose = place(
  { torso: 90, neck: 90, shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90, hipL: -90, kneeL: -90, hipR: -90, kneeR: -90 },
  'ankleL', [90, 170],
);

export interface ClipOptions {
  /** share of the full movement, 1 = the good-form outline */
  depth?: number;
  reps?: number;
  down?: number;
  pause?: number;
  up?: number;
  rest?: number;
  ease?: (x: number) => number;
  /** change the pose at each moment; f = 0 at rest, 1 at the hardest point */
  bend?: (p: Pose, f: number) => Pose;
  /** move points after the pose is built */
  shift?: (points: Record<string, Vec>, f: number) => void;
  standing?: boolean;
  flip?: boolean;
  /** distance between left and right joints, in units: 2 = side-on, 36 = front-on */
  width?: number;
  hide?: number[];
  noise?: number;
}

let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;

function frame(t: number, pose: Pose, f: number, o: ClipOptions): Frame {
  const j = joints(pose);
  const p: Record<string, Vec> = {
    head: j.head, shoulder: j.shoulder, elbow: j.elbowR, hand: j.handR, hip: j.hip, knee: j.kneeR, ankle: j.ankleR,
    heel: [j.ankleR[0] - 3, j.ankleR[1]],
    toe: [j.ankleR[0] + 12, j.ankleR[1] + 2],
  };
  o.shift?.(p, f);
  const points: Point[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.1 }));
  const put = (left: number, [x, y]: Vec) => {
    for (const s of [0, 1]) {
      const n = (o.noise ?? 0) * PX;
      const px = (o.flip ? 200 - x : x) + s * (o.width ?? 2);
      points[left + s] = { x: px * PX + random() * n, y: y * PX + random() * n, v: o.hide?.includes(left) ? 0.1 : s ? 0.95 : 0.7 };
    }
  };
  put(7, p.head); put(11, p.shoulder); put(13, p.elbow); put(15, p.hand); put(23, p.hip);
  put(25, p.knee); put(27, p.ankle); put(29, p.heel); put(31, p.toe);
  return { t, points };
}

/** A made-up clip: stand tall for a second, then follow the good-form outline. */
export function clip(id: string, o: ClipOptions = {}): Frame[] {
  const { depth = 1, reps = 5, down = 1.6, pause = 0.6, up = 1.6, rest = 0.5, standing = true, ease = (x) => x } = o;
  const [a, b] = IDEAL[id];
  const frames: Frame[] = [];
  let t = 0;
  const add = (p: Pose, f: number) => {
    frames.push(frame(t, o.bend ? o.bend(p, f) : p, f, o));
    t += 1 / FPS;
  };
  const during = (s: number, f: (x: number) => number) => {
    const n = Math.round(s * FPS);
    for (let i = 0; i < n; i++) add(interpolatePose(a, b, f(i / n) * depth), f(i / n));
  };
  if (standing) for (let i = 0; i < 1.5 * FPS; i++) frames.push(frame(((t += 1 / FPS), t), STANDING, 0, { ...o, shift: undefined }));
  during(rest + 0.5, () => 0);
  for (let r = 0; r < reps; r++) {
    during(down, ease);
    during(pause, () => 1);
    during(up, (x) => 1 - ease(x));
    during(rest, () => 0);
  }
  return frames;
}

/** A plank held for a number of seconds. */
export function hold(seconds: number, o: ClipOptions = {}): Frame[] {
  return clip('plank', { ...o, reps: 0, depth: 0, rest: seconds - 0.5 });
}
