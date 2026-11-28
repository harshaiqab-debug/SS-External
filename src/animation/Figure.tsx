import './figure.css';
import { useEffect, useId, useRef, useState } from 'react';
import { VARIATIONS } from '../domain/library';
import { BENCH_TOP, FLOOR_Y, POSES, type BodyPart, type ExerciseAnimation, type Prop } from './poses';
import { interpolatePose, joints, LEN, vec, type Pose, type Vec } from './rig';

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

/** stroke widths, in viewBox units */
const W = { torso: 21, neck: 8, upperArm: 11, forearm: 9, thigh: 15, shin: 11, foot: 7 } as const;
const FOOT_LEN = 12;

function Dumbbell({ at }: { at: Vec }) {
  return (
    <g className="fig-dumbbell" data-prop="dumbbell">
      <rect className="db-handle" x={at[0] - 9} y={at[1] - 2} width={18} height={4} rx={2} />
      <rect className="db-plate" x={at[0] - 12} y={at[1] - 8} width={6} height={16} rx={2} />
      <rect className="db-plate" x={at[0] + 6} y={at[1] - 8} width={6} height={16} rx={2} />
    </g>
  );
}

function Furniture({ prop }: { prop: Prop }) {
  const x = prop.x ?? 60;
  const w = prop.w ?? 80;
  const legH = FLOOR_Y - BENCH_TOP - 9;
  switch (prop.kind) {
    case 'bench-flat':
      return (
        <g className="fig-prop" data-prop="bench">
          <rect className="frame" x={x + 8} y={BENCH_TOP + 8} width={4} height={legH} />
          <rect className="frame" x={x + w - 12} y={BENCH_TOP + 8} width={4} height={legH} />
          <rect className="frame" x={x + 2} y={FLOOR_Y - 4} width={16} height={4} rx={2} />
          <rect className="frame" x={x + w - 18} y={FLOOR_Y - 4} width={16} height={4} rx={2} />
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
          <rect className="frame" x={seatX + 6} y={FLOOR_Y - 4} width={24} height={4} rx={2} />
          <line className="frame-line" x1={x} y1={BENCH_TOP + 6} x2={(x + x2) / 2} y2={FLOOR_Y - 2} />
          <rect className="pad" x={seatX} y={BENCH_TOP} width={36} height={10} rx={4} />
          <line className="pad-line" x1={x} y1={BENCH_TOP + 4} x2={x2} y2={y2} />
        </g>
      );
    }
    case 'chair':
      return (
        <g className="fig-prop" data-prop="chair">
          <rect className="frame" x={x} y={BENCH_TOP - 40} width={4} height={FLOOR_Y - BENCH_TOP + 40} />
          <rect className="frame" x={x + 36} y={BENCH_TOP} width={4} height={FLOOR_Y - BENCH_TOP} />
          <rect className="pad" x={x} y={BENCH_TOP} width={40} height={6} rx={2} />
        </g>
      );
    default:
      return null;
  }
}

interface Limb {
  part: string;
  generic: BodyPart | 'foot';
  a: Vec;
  b: Vec;
  w: number;
}

function limbs(p: Pose, side: 'L' | 'R'): Limb[] {
  const j = joints(p);
  const elbow = side === 'L' ? j.elbowL : j.elbowR;
  const hand = side === 'L' ? j.handL : j.handR;
  const knee = side === 'L' ? j.kneeL : j.kneeR;
  const ankle = side === 'L' ? j.ankleL : j.ankleR;
  const shinAngle = side === 'L' ? p.kneeL : p.kneeR;
  const toe = add(ankle, vec(shinAngle + 90, FOOT_LEN));
  return [
    { part: `thigh${side}`, generic: 'thigh', a: j.hip, b: knee, w: W.thigh },
    { part: `shin${side}`, generic: 'shin', a: knee, b: ankle, w: W.shin },
    { part: `foot${side}`, generic: 'foot', a: ankle, b: toe, w: W.foot },
    { part: `upperArm${side}`, generic: 'upperArm', a: j.shoulder, b: elbow, w: W.upperArm },
    { part: `forearm${side}`, generic: 'forearm', a: elbow, b: hand, w: W.forearm },
  ];
}

function LimbLines({ items, cls, highlight }: { items: Limb[]; cls: string; highlight: BodyPart[] }) {
  return (
    <>
      {items.map((l) => (
        <line key={l.part} data-part={l.part} className={cls} x1={l.a[0]} y1={l.a[1]} x2={l.b[0]} y2={l.b[1]} strokeWidth={l.w} />
      ))}
      {items
        .filter((l) => l.generic !== 'foot' && highlight.includes(l.generic))
        .map((l) => (
          <line
            key={`hl-${l.part}`}
            data-highlight={l.part}
            className={`${cls}-muscle`}
            x1={l.a[0]}
            y1={l.a[1]}
            x2={l.b[0]}
            y2={l.b[1]}
            strokeWidth={Math.max(3, l.w - 6)}
          />
        ))}
    </>
  );
}

function Arrow({ anim, id }: { anim: ExerciseAnimation; id: string }) {
  if (!anim.arrow) return null;
  const from = joints(anim.keyPoses[0])[anim.arrow];
  const to = joints(anim.keyPoses[anim.keyPoses.length - 1])[anim.arrow];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (len < 10) return null;
  // offset the arrow sideways, away from the body's centre, so it doesn't sit on a limb
  const j0 = joints(anim.keyPoses[0]);
  const centre: Vec = [(j0.hip[0] + j0.shoulder[0]) / 2, (j0.hip[1] + j0.shoulder[1]) / 2];
  let n: Vec = [-dy / len, dx / len];
  const mid: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  if ((mid[0] - centre[0]) * n[0] + (mid[1] - centre[1]) * n[1] < 0) n = [-n[0], -n[1]];
  const off = 18;
  const shrink = Math.min(6, len / 4);
  const ux = dx / len;
  const uy = dy / len;
  const clamp = (v: number) => Math.max(4, Math.min(196, v));
  const x1 = clamp(from[0] + n[0] * off + ux * shrink);
  const y1 = clamp(from[1] + n[1] * off + uy * shrink);
  const x2 = clamp(to[0] + n[0] * off - ux * shrink);
  const y2 = clamp(to[1] + n[1] * off - uy * shrink);
  return (
    <g data-arrow={anim.arrow} className="fig-arrow">
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" />
        </marker>
      </defs>
      <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={`url(#${id})`} markerEnd={`url(#${id})`} />
    </g>
  );
}

function Frame({ pose, anim, title, showArrow }: { pose: Pose; anim: ExerciseAnimation; title?: string; showArrow: boolean }) {
  const arrowId = useId().replace(/:/g, '');
  const j = joints(pose);
  const facing = pose.neck - 90;
  const eye = add(add(j.head, vec(facing, 5)), vec(pose.neck, 2));
  const groundX = (j.ankleL[0] + j.ankleR[0] + j.hip[0]) / 3;
  const hl = anim.highlight;

  return (
    <svg viewBox="0 0 200 200" className="figure-svg" {...(title ? { role: 'img' } : { 'aria-hidden': true })}>
      {title && <title>{title}</title>}
      <rect className="fig-carpet" x={0} y={FLOOR_Y} width={200} height={200 - FLOOR_Y} />
      <line className="fig-floor" x1={0} y1={FLOOR_Y} x2={200} y2={FLOOR_Y} />
      <ellipse className="fig-shadow" cx={groundX} cy={FLOOR_Y + 1} rx={42} ry={4} />
      {anim.props.map((p, i) => (
        <Furniture key={i} prop={p} />
      ))}

      <LimbLines items={limbs(pose, 'L')} cls="fig-far" highlight={hl} />

      <line data-part="torso" className="fig-body" x1={j.hip[0]} y1={j.hip[1]} x2={j.shoulder[0]} y2={j.shoulder[1]} strokeWidth={W.torso} />
      {hl.includes('torso') && (
        <line
          data-highlight="torso"
          className="fig-body-muscle"
          x1={j.hip[0] + (j.shoulder[0] - j.hip[0]) * 0.25}
          y1={j.hip[1] + (j.shoulder[1] - j.hip[1]) * 0.25}
          x2={j.shoulder[0] + (j.hip[0] - j.shoulder[0]) * 0.12}
          y2={j.shoulder[1] + (j.hip[1] - j.shoulder[1]) * 0.12}
          strokeWidth={W.torso - 9}
        />
      )}
      <line data-part="neck" className="fig-body" x1={j.shoulder[0]} y1={j.shoulder[1]} x2={j.neckTop[0]} y2={j.neckTop[1]} strokeWidth={W.neck} />
      <circle className="fig-head" cx={j.head[0]} cy={j.head[1]} r={LEN.headR + 1.5} />
      <circle className="fig-eye" cx={eye[0]} cy={eye[1]} r={1.8} />

      <LimbLines items={limbs(pose, 'R')} cls="fig-near" highlight={hl} />
      <circle className="fig-near-hand" cx={j.handR[0]} cy={j.handR[1]} r={4.5} />

      {anim.props.some((p) => p.kind === 'dumbbell-hands') && (
        <>
          <Dumbbell at={j.handL} />
          <Dumbbell at={j.handR} />
        </>
      )}
      {anim.props.some((p) => p.kind === 'dumbbell-one') && <Dumbbell at={j.handR} />}

      {showArrow && <Arrow anim={anim} id={`arrow-${arrowId}`} />}
    </svg>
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
        <Frame pose={anim.keyPoses[0]} anim={anim} title={title && `${title} – start`} showArrow />
        <Frame pose={last} anim={anim} title={title && `${title} – end`} showArrow={false} />
      </div>
    );
  }

  return (
    <div className="figure" style={style}>
      <Frame pose={poseAt(anim.keyPoses, phase)} anim={anim} title={title} showArrow={!decorative} />
    </div>
  );
}
