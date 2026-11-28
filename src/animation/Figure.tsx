import './figure.css';
import { useEffect, useRef, useState } from 'react';
import { VARIATIONS } from '../domain/library';
import { BENCH_TOP, FLOOR_Y, POSES, type Prop } from './poses';
import { interpolatePose, joints, poseToSegments, LEN, type Pose, type Vec } from './rig';

interface FigureProps {
  variationId: string;
  playing: boolean;
  size?: number;
  /** decorative thumbnails have no accessible name */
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
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

function Dumbbell({ at }: { at: Vec }) {
  return (
    <g className="fig-dumbbell">
      <rect x={at[0] - 7} y={at[1] - 2} width={14} height={4} rx={1.5} />
      <rect x={at[0] - 9} y={at[1] - 5} width={4} height={10} rx={1.5} />
      <rect x={at[0] + 5} y={at[1] - 5} width={4} height={10} rx={1.5} />
    </g>
  );
}

function Furniture({ prop }: { prop: Prop }) {
  const x = prop.x ?? 60;
  const w = prop.w ?? 80;
  switch (prop.kind) {
    case 'bench-flat':
      return (
        <g className="fig-prop">
          <rect x={x} y={BENCH_TOP} width={w} height={7} rx={3} />
          <rect x={x + 6} y={BENCH_TOP + 7} width={5} height={FLOOR_Y - BENCH_TOP - 7} />
          <rect x={x + w - 11} y={BENCH_TOP + 7} width={5} height={FLOOR_Y - BENCH_TOP - 7} />
        </g>
      );
    case 'bench-incline': {
      const ang = ((prop.angle ?? 45) * Math.PI) / 180;
      const len = 62;
      const x2 = x + len * Math.cos(ang);
      const y2 = BENCH_TOP - len * Math.sin(ang);
      const seatX = Math.cos(ang) >= 0 ? x - 34 : x;
      return (
        <g className="fig-prop">
          <rect x={seatX} y={BENCH_TOP} width={34} height={7} rx={3} />
          <line x1={x} y1={BENCH_TOP + 3} x2={x2} y2={y2} strokeWidth={7} strokeLinecap="round" />
          <rect x={seatX + 14} y={BENCH_TOP + 7} width={5} height={FLOOR_Y - BENCH_TOP - 7} />
        </g>
      );
    }
    case 'chair':
      return (
        <g className="fig-prop">
          <rect x={x} y={BENCH_TOP} width={40} height={5} rx={2} />
          <rect x={x} y={BENCH_TOP - 40} width={5} height={FLOOR_Y - BENCH_TOP + 40} />
          <rect x={x + 35} y={BENCH_TOP} width={5} height={FLOOR_Y - BENCH_TOP} />
        </g>
      );
    default:
      return null;
  }
}

function Frame({ pose, props, title }: { pose: Pose; props: Prop[]; title?: string }) {
  const j = joints(pose);
  const segs = poseToSegments(pose);
  return (
    <svg viewBox="0 0 200 200" className="figure-svg" {...(title ? { role: 'img' } : { 'aria-hidden': true })}>
      {title && <title>{title}</title>}
      <line className="fig-floor" x1={0} y1={FLOOR_Y + 1} x2={200} y2={FLOOR_Y + 1} />
      {props.map((p, i) => (
        <Furniture key={i} prop={p} />
      ))}
      {segs.map((s) => (
        <line
          key={s.part}
          data-part={s.part}
          className={s.part.endsWith('L') ? 'fig-limb fig-far' : 'fig-limb'}
          x1={s.x1}
          y1={s.y1}
          x2={s.x2}
          y2={s.y2}
        />
      ))}
      <circle className="fig-head" cx={j.head[0]} cy={j.head[1]} r={LEN.headR} />
      {props.some((p) => p.kind === 'dumbbell-hands') && (
        <>
          <Dumbbell at={j.handL} />
          <Dumbbell at={j.handR} />
        </>
      )}
      {props.some((p) => p.kind === 'dumbbell-one') && <Dumbbell at={j.handR} />}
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

  if (reduced) {
    const last = anim.keyPoses[anim.keyPoses.length - 1];
    return (
      <div className="figure figure-pair" style={style}>
        <Frame pose={anim.keyPoses[0]} props={anim.props} title={title && `${title} – start`} />
        <Frame pose={last} props={anim.props} title={title && `${title} – end`} />
      </div>
    );
  }

  return (
    <div className="figure" style={style}>
      <Frame pose={poseAt(anim.keyPoses, phase)} props={anim.props} title={title} />
    </div>
  );
}
