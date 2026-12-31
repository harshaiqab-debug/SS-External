import { interpolatePose, joints, type Joints } from '../animation/rig';
import { evaluationFor } from './exercises';
import { dist, median, percentile } from './geometry';
import { IDEAL } from './ideal';
import type { Body, BodyPart, Evaluation, JointName, RepResult, Status } from './types';

export const STATUS_COLOR: Record<Status, string> = { good: '#4be08a', slight: '#ff9d2e', bad: '#ff5fa2' };

type Bone = [JointName, JointName, BodyPart];
const BONES: Bone[] = [
  ['ear', 'shoulder', 'head'],
  ['shoulder', 'hip', 'torso'],
  ['shoulder', 'elbow', 'arm'],
  ['elbow', 'wrist', 'arm'],
  ['hip', 'knee', 'thigh'],
  ['knee', 'ankle', 'shin'],
  ['heel', 'toe', 'foot'],
];
const WORST: Status[] = ['good', 'slight', 'bad'];

export const repAt = (e: Evaluation, i: number): RepResult | undefined => e.reps.find((r) => i >= r.start && i <= r.end);

/** Each body part takes the colour of its worst check in this rep. */
export function partStatus(e: Evaluation, rep: RepResult): Partial<Record<BodyPart, Status>> {
  const out: Partial<Record<BodyPart, Status>> = {};
  for (const check of evaluationFor(e.exerciseId)!.checks) {
    const r = rep.checks.find((c) => c.id === check.id);
    if (!r) continue;
    for (const part of check.parts) if (WORST.indexOf(r.status) > WORST.indexOf(out[part] ?? 'good') || !out[part]) out[part] = r.status;
  }
  return out;
}

type XY = [number, number];
/** The good-form outline at frame i: ideal joint angles on this person's own limb lengths, standing on their feet. */
export function idealLine(e: Evaluation, i: number): XY[][] | null {
  const foot = e.bodies[i].ankle;
  if (!foot) return null;
  const size = limbs(e);
  if (!size) return null;
  const f = progress(e, i);
  if (f === null) return null;
  const [from, to] = IDEAL[e.exerciseId];
  const j = joints(interpolatePose(from, to, f));
  const step = (at: XY, a: keyof Joints, b: keyof Joints, len: number): XY => {
    const [dx, dy] = [j[b][0] - j[a][0], j[b][1] - j[a][1]];
    const d = Math.hypot(dx, dy) || 1;
    return [at[0] + (dx / d) * len * e.facing, at[1] + (dy / d) * len];
  };
  const ankle: XY = [foot.x, foot.y];
  const knee = step(ankle, 'ankleR', 'kneeR', size.shin);
  const hip = step(knee, 'kneeR', 'hip', size.thigh);
  const shoulder = step(hip, 'hip', 'shoulder', size.torso);
  const elbow = step(shoulder, 'shoulder', 'elbowR', size.upperArm);
  const hand = step(elbow, 'elbowR', 'handR', size.forearm);
  const head = step(shoulder, 'shoulder', 'head', size.neck);
  return [[ankle, knee, hip, shoulder, head], [shoulder, elbow, hand]];
}

/** 0 at rest, 1 at the hardest point of the rep around frame i. */
function progress(e: Evaluation, i: number): number | null {
  if (e.kind === 'hold') return repAt(e, i) ? 0 : null;
  const rep = repAt(e, i);
  const v = e.effort[i];
  if (!rep || v === null) return null;
  const rest = Math.min(e.effort[rep.start] ?? v, e.effort[rep.end] ?? v);
  const top = e.effort[rep.peak] ?? v;
  return top <= rest ? 0 : Math.max(0, Math.min(1, (v - rest) / (top - rest)));
}

const limbCache = new WeakMap<Evaluation, ReturnType<typeof measureLimbs>>();
function limbs(e: Evaluation) {
  if (!limbCache.has(e)) limbCache.set(e, measureLimbs(e.bodies));
  return limbCache.get(e)!;
}
function measureLimbs(bodies: Body[]) {
  const len = (a: JointName, b: JointName) => {
    const d = bodies.flatMap((x) => (x[a] && x[b] ? [dist(x[a]!, x[b]!)] : []));
    return d.length ? median(d) : null;
  };
  const out = {
    shin: len('ankle', 'knee'), thigh: len('knee', 'hip'), torso: len('hip', 'shoulder'),
    upperArm: len('shoulder', 'elbow'), forearm: len('elbow', 'wrist'), neck: len('shoulder', 'ear'),
  };
  return Object.values(out).every((v) => v !== null) ? (out as Record<keyof typeof out, number>) : null;
}

export function drawOverlay(ctx: CanvasRenderingContext2D, e: Evaluation, i: number) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  const body = e.bodies[i];
  if (!body) return;
  const thick = Math.max(4, Math.max(width, height) / 130);
  ctx.lineCap = ctx.lineJoin = 'round';

  const ideal = idealLine(e, i);
  if (ideal) {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = thick * 0.6;
    ctx.setLineDash([thick * 1.2, thick * 1.4]);
    for (const line of ideal) {
      ctx.beginPath();
      line.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const rep = repAt(e, i);
  const status = rep ? partStatus(e, rep) : {};
  for (const [a, b, part] of BONES) {
    const [p, q] = [body[a], body[b]];
    if (!p || !q) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = thick * 1.7;
    ctx.stroke();
    // white = nothing to judge here: between reps, or not checked
    ctx.strokeStyle = status[part] ? STATUS_COLOR[status[part]!] : '#ffffff';
    ctx.lineWidth = thick;
    ctx.stroke();
  }
}

/** Points for the movement chart, 0–1 each way; null breaks the line. */
export function chartLine(e: Evaluation): { t: number; v: number | null }[] {
  const known = e.effort.filter((v): v is number => v !== null);
  if (!known.length) return [];
  const lo = percentile(known, 0.02);
  const hi = Math.max(lo + 1, percentile(known, 0.98));
  return e.effort.map((v, i) => ({ t: e.bodies[i].t, v: v === null ? null : Math.max(0, Math.min(1, (v - lo) / (hi - lo))) }));
}
