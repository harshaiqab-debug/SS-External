import './figure.css';
import { useEffect, useId, useRef, useState } from 'react';
import { VARIATIONS } from '../domain/library';
import { MUSCLES, type Muscle, type MusclesWorked } from '../domain/muscles';
import { EAR, FOREARM, GLUTES, HEAD, NECK, PELVIS, SHIN, SHOE, SHORTS_LEG, SOLE, THIGH, TORSO, UPPER_ARM, type PartShape } from './anatomy';
import { BENCH_TOP, FLOOR_Y, POSES, type ExerciseAnimation, type Prop } from './poses';
import { interpolatePose, joints, vec, type Pose, type Vec } from './rig';

interface FigureProps {
  variationId: string;
  playing: boolean;
  size?: number;
  /** decorative thumbnails have no accessible name and no arrow */
  decorative?: boolean;
}

const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);

/** Ping-pong through key poses: 0 → 1 → … → n-1 → … → 1 → 0, eased per leg. */
export function poseAt(keyPoses: Pose[], phase: number): Pose {
  if (keyPoses.length === 1) return keyPoses[0];
  const seq = [...keyPoses.map((_, i) => i), ...keyPoses.map((_, i) => i).slice(1, -1).reverse()];
  const legs = seq.length;
  const x = (((phase % 1) + 1) % 1) * legs;
  const i = Math.floor(x);
  return interpolatePose(keyPoses[seq[i]], keyPoses[seq[(i + 1) % legs]], ease(x - i));
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];

/** the floor line: shoes and mats sit just below the ankle joint */
const GROUND = FLOOR_Y + 5;
/** the far arm and leg sit slightly up and forward, so both sides can be seen */
const FAR_OFFSET: Vec = [4, -3];
const DUMBBELL_ANGLE = -8;

const FOOT_LEN = 14;

type Tone = 'near' | 'far';

function Dumbbell({ at }: { at: Vec }) {
  return (
    <g className="fig-dumbbell" data-prop="dumbbell" transform={`translate(${at[0]} ${at[1]}) rotate(${DUMBBELL_ANGLE})`}>
      <rect className="db-handle" x={-9} y={-2} width={18} height={4} rx={1.5} />
      {[-17, 8].map((x) => (
        <g key={x}>
          <rect className="db-plate" x={x} y={-8.5} width={9} height={17} rx={2.6} />
          <rect className="db-shine" x={x + 1.6} y={-6.5} width={1.8} height={13} rx={0.9} />
        </g>
      ))}
    </g>
  );
}

function Furniture({ prop }: { prop: Prop }) {
  const x = prop.x ?? 60;
  const w = prop.w ?? 80;
  const legH = GROUND - BENCH_TOP - 9;
  switch (prop.kind) {
    case 'bench-flat':
      return (
        <g className="fig-prop" data-prop="bench">
          <rect className="frame" x={x + 8} y={BENCH_TOP + 8} width={4} height={legH} />
          <rect className="frame" x={x + w - 12} y={BENCH_TOP + 8} width={4} height={legH} />
          <rect className="frame" x={x + 2} y={GROUND - 4} width={16} height={4} rx={2} />
          <rect className="frame" x={x + w - 18} y={GROUND - 4} width={16} height={4} rx={2} />
          <rect className="pad" x={x} y={BENCH_TOP} width={w} height={10} rx={4} />
        </g>
      );
    case 'bench-incline': {
      const ang = ((prop.angle ?? 45) * Math.PI) / 180;
      const len = 64;
      const x2 = x + len * Math.cos(ang);
      const y2 = BENCH_TOP - len * Math.sin(ang);
      const seatX = Math.cos(ang) >= 0 ? x - 36 : x;
      return (
        <g className="fig-prop" data-prop="bench">
          <rect className="frame" x={seatX + 16} y={BENCH_TOP + 8} width={4} height={legH} />
          <rect className="frame" x={seatX + 6} y={GROUND - 4} width={24} height={4} rx={2} />
          <line className="frame-line" x1={x} y1={BENCH_TOP + 6} x2={(x + x2) / 2} y2={GROUND - 2} />
          <rect className="pad" x={seatX} y={BENCH_TOP} width={36} height={10} rx={4} />
          <line className="pad-line" x1={x} y1={BENCH_TOP + 4} x2={x2} y2={y2} />
        </g>
      );
    }
    case 'chair':
      return (
        <g className="fig-prop" data-prop="chair">
          <rect className="frame" x={x} y={BENCH_TOP - 40} width={4} height={GROUND - BENCH_TOP + 40} />
          <rect className="frame" x={x + 36} y={BENCH_TOP} width={4} height={GROUND - BENCH_TOP} />
          <rect className="pad" x={x} y={BENCH_TOP} width={40} height={6} rx={2} />
        </g>
      );
    default:
      return null;
  }
}

/** Muscles to light up on one frame, with the gradient ids shared by its parts. */
interface Paint {
  uid: string;
  main: Muscle[];
  helping: Muscle[];
}

function MuscleShape({ d, muscle, paint, tone }: { d: string; muscle: Muscle; paint: Paint; tone: Tone }) {
  const main = paint.main.includes(muscle);
  if (!main && !paint.helping.includes(muscle)) return null;
  return (
    <g data-highlight={muscle} className={`fig-muscle ${main ? 'main' : 'helping'} ${tone}`}>
      <path className="glow" d={d} />
      <path className="fill" d={d} />
    </g>
  );
}

/** Places a part's own frame on the body: origin at `at`, x axis along `angle`. */
const frameAt = (at: Vec, angle: number) => `translate(${at[0]} ${at[1]}) rotate(${-angle})`;

function Part({ name, shape, at, angle, tone, paint }: { name: string; shape: PartShape; at: Vec; angle: number; tone: Tone; paint: Paint }) {
  return (
    <g data-part={name} transform={frameAt(at, angle)}>
      <path className="fig-skin" d={shape.outline} fill={`url(#${paint.uid}-${tone}-${shape.half})`} />
      {shape.lines && <path className="fig-line" d={shape.lines} />}
      {(Object.entries(shape.muscles) as [Muscle, string][]).map(([m, d]) => (
        <MuscleShape key={m} d={d} muscle={m} paint={paint} tone={tone} />
      ))}
    </g>
  );
}

/** Feet point forward from the shin, lie flat when standing on the floor, and never go through it. */
export function footAngle(ankle: Vec, shin: number): number {
  const free = shin + 90;
  // flat on the floor; from 30° to 40° the toes lift smoothly on to the heel
  if (ankle[1] >= FLOOR_Y - 4 && free > -45 && free < 40) return free > 30 ? (free * (free - 30)) / 10 : 0;
  let turn = 90;
  while (turn > 0 && add(ankle, vec(shin + turn, FOOT_LEN))[1] > FLOOR_Y + 2) turn -= 5;
  return shin + turn;
}

function Leg({ p, side, tone, paint, lacesDown }: { p: Pose; side: 'L' | 'R'; tone: Tone; paint: Paint; lacesDown?: boolean }) {
  const j = joints(p);
  const [thigh, shin] = side === 'L' ? [p.hipL, p.kneeL] : [p.hipR, p.kneeR];
  const [knee, ankle] = side === 'L' ? [j.kneeL, j.ankleL] : [j.kneeR, j.ankleR];
  return (
    <>
      <g data-part={`foot${side}`} transform={frameAt(ankle, lacesDown ? shin : footAngle(ankle, shin))}>
        <path className={`fig-shoe ${tone}`} d={SHOE} />
        <path className="fig-sole" d={SOLE} />
      </g>
      <Part name={`shin${side}`} shape={SHIN} at={knee} angle={shin} tone={tone} paint={paint} />
      <Part name={`thigh${side}`} shape={THIGH} at={j.hip} angle={thigh} tone={tone} paint={paint} />
      <g transform={frameAt(j.hip, thigh)}>
        <path className={`fig-shorts ${tone}`} d={SHORTS_LEG} />
        <MuscleShape d={GLUTES} muscle="glutes" paint={paint} tone={tone} />
      </g>
    </>
  );
}

function Arm({ p, side, tone, paint }: { p: Pose; side: 'L' | 'R'; tone: Tone; paint: Paint }) {
  const j = joints(p);
  const [upper, fore] = side === 'L' ? [p.shoulderL, p.elbowL] : [p.shoulderR, p.elbowR];
  const [elbow, hand] = side === 'L' ? [j.elbowL, j.handL] : [j.elbowR, j.handR];
  return (
    <>
      <Part name={`forearm${side}`} shape={FOREARM} at={elbow} angle={fore} tone={tone} paint={paint} />
      <Part name={`upperArm${side}`} shape={UPPER_ARM} at={j.shoulder} angle={upper} tone={tone} paint={paint} />
      <circle className={`fig-hand ${tone}`} cx={hand[0]} cy={hand[1]} r={4.4} />
    </>
  );
}

/** Rounded shading across each part: dark edges, light centre. */
function Shading({ uid }: { uid: string }) {
  const halves = [...new Set([TORSO, UPPER_ARM, FOREARM, THIGH, SHIN].map((s) => s.half))];
  return (
    <defs>
      {(['near', 'far'] as const).flatMap((tone) =>
        halves.map((h) => (
          <linearGradient key={`${tone}${h}`} id={`${uid}-${tone}-${h}`} gradientUnits="userSpaceOnUse" x1={0} y1={-h} x2={0} y2={h}>
            <stop offset="0" className={`skin-edge ${tone}`} />
            <stop offset="0.42" className={`skin-mid ${tone}`} />
            <stop offset="1" className={`skin-edge ${tone}`} />
          </linearGradient>
        )),
      )}
    </defs>
  );
}

interface Line {
  from: Vec;
  to: Vec;
}

/** The two-way movement arrow, beside the path of the moving joint so it doesn't sit on the body. */
function arrowLine(anim: ExerciseAnimation): Line | null {
  if (!anim.arrow) return null;
  const j0 = joints(anim.keyPoses[0]);
  const from = j0[anim.arrow];
  const to = joints(anim.keyPoses[anim.keyPoses.length - 1])[anim.arrow];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (len < 10) return null;
  const centre: Vec = [(j0.hip[0] + j0.shoulder[0]) / 2, (j0.hip[1] + j0.shoulder[1]) / 2];
  let n: Vec = [-dy / len, dx / len];
  const mid: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  if ((mid[0] - centre[0]) * n[0] + (mid[1] - centre[1]) * n[1] < 0) n = [-n[0], -n[1]];
  // squats: the space behind the hips is clear, in front are the knees
  if (anim.arrow === 'hip' && anim.keyPoses[0].torso === 90 && dy > 0 && n[0] > 0) n = [-n[0], -n[1]];
  const off = anim.arrow.startsWith('hand') ? 24 : 34;
  const shift: Vec = [n[0] * off, n[1] * off];
  return { from: add(from, shift), to: add(to, shift) };
}

/** Square crop [x, y, size] around the whole movement and its equipment, so the body fills the picture. */
export function viewBoxFor(anim: ExerciseAnimation): [number, number, number] {
  const boxes: [number, number, number, number][] = [];
  const around = ([x, y]: Vec, r: number) => boxes.push([x - r, y - r, x + r, y + r]);
  const holds = anim.props.some((p) => p.kind.startsWith('dumbbell'));
  for (const pose of anim.keyPoses) {
    const j = joints(pose);
    around(j.head, 15);
    around(j.hip, 14);
    [j.kneeL, j.kneeR, j.elbowL, j.elbowR].forEach((v) => around(v, 9));
    [j.ankleL, j.ankleR].forEach((v) => around(v, 17));
    [j.handL, j.handR].forEach((v) => around(v, holds ? 22 : 9));
  }
  for (const p of anim.props) if (p.kind.startsWith('bench')) boxes.push([(p.x ?? 60) - (p.kind === 'bench-incline' && (p.angle ?? 45) < 90 ? 36 : 0), BENCH_TOP, (p.x ?? 60) + (p.w ?? 40), GROUND]);
  const arrow = arrowLine(anim);
  if (arrow) [arrow.from, arrow.to].forEach((v) => around(v, 6));
  const x1 = Math.min(...boxes.map((b) => b[0]));
  const y1 = Math.min(...boxes.map((b) => b[1]));
  const x2 = Math.max(...boxes.map((b) => b[2]));
  const height = GROUND + 10 - y1;
  const size = Math.max(x2 - x1 + 10, height, 140);
  // low, wide moves: lift the floor a little so the body isn't stuck to the bottom edge
  const bottom = GROUND + 10 + (size - height) * 0.35;
  return [(x1 + x2 - size) / 2, bottom - size, size];
}

const VIEW_BOX = new Map(Object.values(POSES).map((anim) => [anim, viewBoxFor(anim)]));

function Arrow({ anim, id }: { anim: ExerciseAnimation; id: string }) {
  const line = arrowLine(anim);
  if (!line) return null;
  return (
    <g data-arrow={anim.arrow} className="fig-arrow">
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" />
        </marker>
      </defs>
      <line x1={line.from[0]} y1={line.from[1]} x2={line.to[0]} y2={line.to[1]} markerStart={`url(#${id})`} markerEnd={`url(#${id})`} />
    </g>
  );
}

function Frame({ pose, anim, muscles, title, showArrow }: { pose: Pose; anim: ExerciseAnimation; muscles?: MusclesWorked; title?: string; showArrow: boolean }) {
  const uid = useId().replace(/:/g, '');
  const [x, y, size] = VIEW_BOX.get(anim) ?? viewBoxFor(anim);
  const j = joints(pose);
  const groundX = (j.ankleL[0] + j.ankleR[0] + j.hip[0]) / 3;
  const paint: Paint = { uid, main: muscles?.main ?? [], helping: muscles?.helping ?? [] };
  const bothHands = anim.props.some((p) => p.kind === 'dumbbell-hands');

  return (
    <svg viewBox={`${x} ${y} ${size} ${size}`} className="figure-svg" {...(title ? { role: 'img' } : { 'aria-hidden': true })}>
      {title && <title>{title}</title>}
      <Shading uid={uid} />
      <rect className="fig-ground" x={x} y={GROUND} width={size} height={y + size - GROUND} />
      <ellipse className="fig-shadow" cx={groundX} cy={GROUND + 1} rx={48} ry={3.5} />
      {anim.props.map((p, i) => (
        <Furniture key={i} prop={p} />
      ))}

      <g transform={`translate(${FAR_OFFSET[0]} ${FAR_OFFSET[1]})`}>
        <Leg p={pose} side="L" tone="far" paint={paint} lacesDown={anim.lacesDown} />
        <Arm p={pose} side="L" tone="far" paint={paint} />
        {bothHands && <Dumbbell at={j.handL} />}
      </g>

      <g data-part="neck" transform={frameAt(j.shoulder, pose.neck)}>
        <path className="fig-skin" d={NECK} fill={`url(#${uid}-near-${UPPER_ARM.half})`} />
        <path className="fig-skin" d={HEAD} fill={`url(#${uid}-near-${THIGH.half})`} />
        <path className="fig-line" d={EAR} />
      </g>
      <Part name="torso" shape={TORSO} at={j.hip} angle={pose.torso} tone="near" paint={paint} />
      <path className="fig-shorts near" d={PELVIS} transform={frameAt(j.hip, pose.torso)} />

      <Leg p={pose} side="R" tone="near" paint={paint} />
      <Arm p={pose} side="R" tone="near" paint={paint} />
      {(bothHands || anim.props.some((p) => p.kind === 'dumbbell-one')) && <Dumbbell at={j.handR} />}

      {showArrow && <Arrow anim={anim} id={`arrow-${uid}`} />}
    </svg>
  );
}

/** Still pictures of the first and last position. Holds have only one position, so they get none. */
export function FigureSteps({ variationId }: { variationId: string }) {
  const anim = POSES[variationId];
  if (!anim?.arrow) return null;
  const poses = [anim.keyPoses[0], anim.keyPoses[anim.keyPoses.length - 1]];
  return (
    <div className="figure-steps">
      {poses.map((pose, i) => (
        <figure key={i}>
          <div className="figure">
            <Frame pose={pose} anim={anim} muscles={MUSCLES[variationId]} showArrow={false} />
          </div>
          <figcaption>{i === 0 ? 'Start' : 'Finish'}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function Figure({ variationId, playing, size, decorative = false }: FigureProps) {
  const anim = POSES[variationId];
  const title = decorative ? undefined : (VARIATIONS[variationId]?.name ?? variationId);
  const reduced = usePrefersReducedMotion();
  const [phase, setPhase] = useState(0);
  const start = useRef<number | null>(null);

  useEffect(() => {
    if (!playing || reduced || !anim || typeof requestAnimationFrame !== 'function') return;
    let raf = 0;
    const loop = (now: number) => {
      if (start.current === null) start.current = now;
      setPhase(((now - start.current) / 1000 / anim.secondsPerCycle) % 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, reduced, anim]);

  if (!anim) return null;
  const style = size ? { width: size, height: size } : undefined;

  if (reduced && !decorative) {
    const last = anim.keyPoses[anim.keyPoses.length - 1];
    return (
      <div className="figure figure-pair" style={style}>
        <Frame pose={anim.keyPoses[0]} anim={anim} muscles={MUSCLES[variationId]} title={title && `${title} – start`} showArrow />
        <Frame pose={last} anim={anim} muscles={MUSCLES[variationId]} title={title && `${title} – end`} showArrow={false} />
      </div>
    );
  }

  return (
    <div className="figure" style={style}>
      <Frame pose={poseAt(anim.keyPoses, phase)} anim={anim} muscles={MUSCLES[variationId]} title={title} showArrow={!decorative} />
    </div>
  );
}
