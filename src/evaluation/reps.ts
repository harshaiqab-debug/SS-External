import { dist, percentile } from './geometry';
import type { Body, ExerciseSpec, Rep } from './types';

/** Hidden joints for up to this long are bridged; longer gaps split the clip. */
const MAX_GAP = 0.4;
/** Share of the movement that still counts as "at rest" or "at the top". */
const EDGE = 0.05;
/** People ease in and out of a rep, so the part between the edges takes about three quarters of the time. */
const TIMED_SHARE = 0.75;
const SLICE = 5;

/** Keep only the stretch from first to last time the body is in the working position for half a second. */
export function workingRange(bodies: Body[], inPosition?: (b: Body) => boolean): [number, number] | null {
  if (!inPosition) return bodies.length ? [0, bodies.length - 1] : null;
  let first = -1;
  let last = -1;
  let runStart = -1;
  for (let i = 0; i < bodies.length; i++) {
    if (!inPosition(bodies[i])) {
      runStart = -1;
      continue;
    }
    if (runStart < 0) runStart = i;
    if (bodies[i].t - bodies[runStart].t >= 0.5) {
      if (first < 0) first = runStart;
      last = i;
    }
  }
  return first < 0 ? null : [first, last];
}

/** Fill short gaps with a straight line. */
function bridge(e: (number | null)[], bodies: Body[]): (number | null)[] {
  const out = [...e];
  let prev = -1;
  for (let i = 0; i < e.length; i++) {
    if (e[i] === null) continue;
    if (prev >= 0 && i - prev > 1 && bodies[i].t - bodies[prev].t <= MAX_GAP) {
      for (let k = prev + 1; k < i; k++) out[k] = e[prev]! + ((e[i]! - e[prev]!) * (k - prev)) / (i - prev);
    }
    prev = i;
  }
  return out;
}

export function findReps(bodies: Body[], spec: ExerciseSpec): { reps: Rep[]; effort: (number | null)[] } {
  const empty = { reps: [], effort: bodies.map(() => null) };
  const range = workingRange(bodies, spec.inPosition);
  if (!range || !spec.effort) return empty;
  const effort = bridge(
    bodies.map((b, i) => (i < range[0] || i > range[1] ? null : spec.effort!(b))),
    bodies,
  );
  const known = effort.filter((v): v is number => v !== null);
  if (known.length < 5) return empty;
  const rest = percentile(known, 0.1);
  const size = percentile(known, 0.97) - rest;
  if (size < spec.minMovement) return { reps: [], effort };

  const reps: Rep[] = [];
  const high = rest + size * 0.5;
  const low = rest + size * 0.25;
  let i = 0;
  while (i < effort.length) {
    // one unbroken stretch at a time
    if (effort[i] === null) {
      i++;
      continue;
    }
    let stop = i;
    while (stop + 1 < effort.length && effort[stop + 1] !== null) stop++;
    const e = effort as number[];
    let restFrom = -1; // where the current rest began; -1 until the first rest is seen
    let k = i;
    while (k <= stop) {
      if (e[k] <= low) {
        if (restFrom < 0) restFrom = k;
        k++;
        continue;
      }
      if (e[k] < high || restFrom < 0) {
        k++;
        continue;
      }
      let back = k;
      while (back <= stop && e[back] > low) back++;
      if (back > stop) break; // never came back to rest: not a whole rep
      let after = back;
      while (after < stop && e[after + 1] <= high) after++;
      const rep = measure(e, bodies, restFrom, k, back, after, size, spec);
      if (rep) reps.push(rep);
      restFrom = back;
      k = back;
    }
    i = stop + 1;
  }
  return { reps, effort };
}

function measure(
  e: number[], bodies: Body[], restFrom: number, up: number, back: number, after: number, size: number, spec: ExerciseSpec,
): Rep | null {
  let peak = up;
  for (let k = up; k <= back; k++) if (e[k] > e[peak]) peak = k;
  const edge = size * EDGE;
  const restBefore = Math.min(...e.slice(restFrom, up + 1));
  const restAfter = Math.min(...e.slice(back, after + 1));
  let start = up;
  while (start > restFrom && e[start] > restBefore + edge) start--;
  let end = back;
  while (end < after && e[end] > restAfter + edge) end++;
  let topFrom = peak;
  while (topFrom > start && e[topFrom - 1] >= e[peak] - edge) topFrom--;
  let topTo = peak;
  while (topTo < end && e[topTo + 1] >= e[peak] - edge) topTo++;

  const total = bodies[end].t - bodies[start].t;
  if (total < 0.5 || total > 15) return null;
  const a = bodies[start];
  const b = bodies[end];
  // walking or shuffling, not a rep
  if (a.ankle && b.ankle && a.shoulder && a.hip && dist(a.ankle, b.ankle) > 0.4 * dist(a.shoulder, a.hip)) return null;

  const first = (bodies[topFrom].t - bodies[start].t) / TIMED_SHARE;
  const second = (bodies[end].t - bodies[topTo].t) / TIMED_SHARE;
  const [lowering, lifting] = spec.firstPhase === 'lower' ? [first, second] : [second, first];
  return { start, peak, end, lowering, lifting, squeeze: bodies[topTo].t - bodies[topFrom].t };
}

/** Cut the longest hold into 5-second slices, leaving out getting into and out of position. */
export function findHold(bodies: Body[], spec: ExerciseSpec): { slices: Rep[]; held: number } {
  let best: [number, number] | null = null;
  let from = -1;
  let last = -1;
  bodies.forEach((b, i) => {
    if (!spec.inPosition?.(b)) return;
    if (from < 0 || b.t - bodies[last].t > MAX_GAP) from = i;
    last = i;
    if (!best || b.t - bodies[from].t > bodies[best[1]].t - bodies[best[0]].t) best = [from, i];
  });
  if (!best) return { slices: [], held: 0 };
  const [a, z] = best as [number, number];
  const held = bodies[z].t - bodies[a].t;
  const t0 = bodies[a].t + 0.7;
  const t1 = bodies[z].t - 0.7;
  if (t1 - t0 < SLICE / 2) return { slices: [], held };
  const slices: Rep[] = [];
  const count = Math.max(1, Math.round((t1 - t0) / SLICE));
  const each = (t1 - t0) / count;
  const at = (t: number) => {
    let i = a;
    while (i < z && bodies[i].t < t) i++;
    return i;
  };
  for (let n = 0; n < count; n++) {
    const start = at(t0 + n * each);
    const end = at(t0 + (n + 1) * each);
    slices.push({ start, peak: Math.round((start + end) / 2), end, lowering: 0, lifting: 0, squeeze: 0 });
  }
  return { slices, held };
}
