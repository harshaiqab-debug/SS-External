/**
 * Minimal FIT (Flexible and Interoperable Data Transfer) activity writer for
 * Garmin Connect, written from the published FIT protocol. Garmin's own SDK is
 * used only in tests to decode and verify these files; it is not shipped.
 */
import { logKcal, logSeconds } from './calories';
import { LADDERS, VARIATIONS } from './library';
import type { SessionLog } from './types';

const FIT_EPOCH_OFFSET_S = 631_065_600; // 1989-12-31T00:00:00Z
const DUMBBELL_KG = 7.5;
const SECONDS_PER_REP = { normal: 3, slow: 5 } as const;
const REST_SECONDS = 40;
const WARMUP_SECONDS = 60;

/**
 * Variation → [FIT exercise_category, exercise name within that category].
 * Where Garmin has no exact match this is the closest exercise, as in GARMIN_KEY.
 */
export const GARMIN_EXERCISE: Record<string, [category: number, name?: number]> = {
  'incline-push-up': [22, 27], 'push-up': [22, 77], 'decline-push-up': [22, 13], // push_up
  'db-bench-press': [0, 6], 'db-incline-press': [0, 9], // bench_press: dumbbell / incline dumbbell
  'db-shoulder-press': [24, 17], // shoulder_press: seated dumbbell
  'bench-dip': [30, 0], // triceps_extension: bench dip
  'bent-over-row': [23, 47], 'chest-supported-row': [23, 40], 'one-arm-row': [23, 13], // row
  'seated-reverse-fly': [14, 25], // lateral_raise: seated rear lateral raise
  'incline-reverse-fly': [9, 11], // flye: incline reverse flye
  'db-curl': [7, 46], 'hammer-curl': [7, 16], // curl
  'bodyweight-squat': [28, 100], 'goblet-squat': [28, 37], // squat: air squat / goblet
  'split-squat': [28, 28], 'step-up': [28, 66], // squat: dumbbell split squat / step-up
  'rfe-split-squat': [17, 5], // lunge
  'glute-bridge': [10, 11], 'single-leg-glute-bridge': [10, 30], // hip_raise
  'db-rdl': [8, 23], // deadlift: romanian
  plank: [19, 43], 'side-plank': [19, 66], // plank
  'dead-bug': [11, 1], 'bird-dog': [11, 19], // hip_stability: dead bug / quadruped with leg lift
  'russian-twist': [5, 46], // core
  'toe-tap': [16, 17], // leg_raise: single-leg lowering drill
  'reverse-crunch': [6, 46], // crunch
  'mountain-climber': [19, 40], // plank: mountain climber with hands on bench
  'suitcase-march': [3, 7], // carry: farmer's carry
};

// Base types (FIT protocol)
const ENUM = 0x00, UINT8 = 0x02, UINT16 = 0x84, UINT32 = 0x86, UINT32Z = 0x8c;
const SIZE: Record<number, number> = { [ENUM]: 1, [UINT8]: 1, [UINT16]: 2, [UINT32]: 4, [UINT32Z]: 4 };
const INVALID: Record<number, number> = { [ENUM]: 0xff, [UINT8]: 0xff, [UINT16]: 0xffff, [UINT32]: 0xffffffff, [UINT32Z]: 0 };

type Field = [num: number, baseType: number];
interface MesgDef {
  local: number;
  global: number;
  fields: Field[];
}

const DEFS = {
  fileId: { local: 0, global: 0, fields: [[0, ENUM], [1, UINT16], [2, UINT16], [3, UINT32Z], [4, UINT32]] },
  event: { local: 1, global: 21, fields: [[253, UINT32], [0, ENUM], [1, ENUM]] },
  set: { local: 2, global: 225, fields: [[254, UINT32], [0, UINT32], [3, UINT16], [4, UINT16], [5, UINT8], [6, UINT32], [7, UINT16], [8, UINT16], [10, UINT16]] },
  lap: { local: 3, global: 19, fields: [[253, UINT32], [0, ENUM], [1, ENUM], [2, UINT32], [7, UINT32], [8, UINT32], [11, UINT16], [25, ENUM]] },
  session: { local: 4, global: 18, fields: [[253, UINT32], [0, ENUM], [1, ENUM], [2, UINT32], [5, ENUM], [6, ENUM], [7, UINT32], [8, UINT32], [11, UINT16], [25, UINT16], [26, UINT16]] },
  activity: { local: 5, global: 34, fields: [[253, UINT32], [0, UINT32], [1, UINT16], [2, ENUM], [3, ENUM], [4, ENUM], [5, UINT32]] },
} satisfies Record<string, MesgDef>;

const CRC_TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
function crc16(bytes: number[], crc = 0): number {
  for (const b of bytes) {
    let tmp = CRC_TABLE[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ CRC_TABLE[b & 0xf];
    tmp = CRC_TABLE[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ CRC_TABLE[(b >> 4) & 0xf];
  }
  return crc;
}

class Writer {
  bytes: number[] = [];
  private defined = new Set<number>();
  int(v: number, size: number) {
    for (let i = 0; i < size; i++) this.bytes.push(Math.floor(v / 2 ** (8 * i)) & 0xff);
  }
  mesg(def: MesgDef, values: Record<number, number | undefined>) {
    if (!this.defined.has(def.local)) {
      this.bytes.push(0x40 | def.local, 0, 0);
      this.int(def.global, 2);
      this.bytes.push(def.fields.length);
      for (const [num, type] of def.fields) this.bytes.push(num, SIZE[type], type);
      this.defined.add(def.local);
    }
    this.bytes.push(def.local);
    for (const [num, type] of def.fields) {
      const v = values[num];
      this.int(v === undefined || !Number.isFinite(v) ? INVALID[type] : Math.round(v), SIZE[type]);
    }
  }
}

const fitTime = (ms: number) => Math.floor(ms / 1000) - FIT_EPOCH_OFFSET_S;

export interface Segment {
  kind: 'active' | 'rest' | 'gap';
  variationId?: string;
  est: number;
  reps?: number;
  category?: number;
  name?: number;
  weightKg?: number;
}

export function segments(log: SessionLog): Segment[] {
  const out: Segment[] = [{ kind: 'gap', est: WARMUP_SECONDS }];
  for (const e of log.exercises) {
    const step = LADDERS[e.ladderId]?.steps[e.stepIndex];
    const v = step && VARIATIONS[step.variationId];
    if (!step || !v || e.setsDone <= 0) continue;
    const sides = v.perSide ? 2 : 1;
    const work =
      step.target.kind === 'reps' ? step.target.reps * SECONDS_PER_REP[step.tempo] * sides : step.target.seconds * sides;
    for (let i = 0; i < e.setsDone; i++) {
      if (out.length > 1) out.push({ kind: 'rest', est: REST_SECONDS });
      out.push({
        kind: 'active',
        variationId: v.id,
        est: work,
        reps: step.target.kind === 'reps' ? step.target.reps * sides : undefined,
        category: GARMIN_EXERCISE[v.id]?.[0],
        name: GARMIN_EXERCISE[v.id]?.[1],
        weightKg: v.equipment.includes('dumbbells') ? DUMBBELL_KG : undefined,
      });
    }
  }
  return out;
}

export function encodeWorkoutFit(log: SessionLog, opts: { weightKg?: number } = {}): Uint8Array {
  const totalS = logSeconds(log);
  const kcal = logKcal(log, opts.weightKg);
  const start = log.startedAt;
  const end = start + totalS * 1000;
  const segs = segments(log);
  // Spread the real duration over the sets. If there's more time than estimated,
  // sets stretch at most 1.5× and the rest goes into rests and the warm-up gap.
  const activeEst = segs.filter((x) => x.kind === 'active').reduce((s, x) => s + x.est, 0);
  const otherEst = segs.filter((x) => x.kind !== 'active').reduce((s, x) => s + x.est, 0);
  const fit = (totalS * 1000) / (activeEst + otherEst);
  const activeScale = fit <= 1000 ? fit : Math.min(fit, 1500); // milliseconds per estimated second
  const otherScale = fit <= 1000 ? fit : (totalS * 1000 - activeEst * activeScale) / otherEst;

  const w = new Writer();
  w.mesg(DEFS.fileId, { 0: 4, 1: 255, 2: 0, 3: 1, 4: fitTime(start) });
  w.mesg(DEFS.event, { 253: fitTime(start), 0: 0, 1: 0 }); // timer start

  let t = start;
  let index = 0;
  for (const seg of segs) {
    const ms = Math.round(seg.est * (seg.kind === 'active' ? activeScale : otherScale));
    if (seg.kind !== 'gap')
      w.mesg(DEFS.set, {
        254: fitTime(t + ms),
        0: ms,
        3: seg.reps,
        4: seg.weightKg !== undefined ? seg.weightKg * 16 : undefined,
        5: seg.kind === 'active' ? 1 : 0,
        6: fitTime(t),
        7: seg.category,
        8: seg.name,
        10: index++,
      });
    t += ms;
  }

  const totalMs = totalS * 1000;
  w.mesg(DEFS.event, { 253: fitTime(end), 0: 0, 1: 4 }); // timer stop_all
  w.mesg(DEFS.lap, { 253: fitTime(end), 0: 9, 1: 1, 2: fitTime(start), 7: totalMs, 8: totalMs, 11: kcal, 25: 10 });
  w.mesg(DEFS.session, { 253: fitTime(end), 0: 8, 1: 1, 2: fitTime(start), 5: 10, 6: 20, 7: totalMs, 8: totalMs, 11: kcal, 25: 0, 26: 1 });
  const tzOffsetS = -new Date(start).getTimezoneOffset() * 60;
  w.mesg(DEFS.activity, { 253: fitTime(end), 0: totalMs, 1: 1, 2: 0, 3: 26, 4: 1, 5: fitTime(end) + tzOffsetS });

  const data = w.bytes;
  const header: number[] = [14, 0x20];
  const put = (v: number, size: number) => {
    for (let i = 0; i < size; i++) header.push(Math.floor(v / 2 ** (8 * i)) & 0xff);
  };
  put(21222, 2);
  put(data.length, 4);
  header.push(...'.FIT'.split('').map((c) => c.charCodeAt(0)));
  put(crc16(header), 2);
  const all = [...header, ...data];
  const crc = crc16(all);
  all.push(crc & 0xff, (crc >> 8) & 0xff);
  return Uint8Array.from(all);
}

export function fitFileName(log: SessionLog): string {
  return `strength-${log.date}-${log.dayType}.fit`;
}
