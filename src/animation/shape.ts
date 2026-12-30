import type { Vec } from './rig';

const n = (v: number) => Math.round(v * 100) / 100;

/** A closed, smooth path through the points (Catmull-Rom as cubic Béziers). */
export function smooth(pts: Vec[]): string {
  const at = (i: number) => pts[(i + pts.length) % pts.length];
  let d = `M${n(pts[0][0])},${n(pts[0][1])}`;
  for (let i = 0; i < pts.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n(p1[0] + (p2[0] - p0[0]) / 6)},${n(p1[1] + (p2[1] - p0[1]) / 6)} ${n(p2[0] - (p3[0] - p1[0]) / 6)},${n(p2[1] - (p3[1] - p1[1]) / 6)} ${n(p2[0])},${n(p2[1])}`;
  }
  return `${d}Z`;
}
