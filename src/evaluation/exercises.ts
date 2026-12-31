import { angle, hipSag, lean, percentile, rise } from './geometry';
import type { Body, CheckSpec, ExerciseSpec, RepContext } from './types';

/** Most of a rep's frames must show the joints, or the check is left out. */
const MIN_SEEN = 0.6;

/** A percentile of something measured in every frame: near 0 or 1 = the worst moment, without one-frame spikes. */
function over(c: RepContext, f: (b: Body) => number | null, p: number): number | null {
  const values = c.frames.map(f).filter((v): v is number => v !== null);
  return values.length >= Math.max(2, c.frames.length * MIN_SEEN) ? percentile(values, p) : null;
}
const inCm = (c: RepContext, px: number | null) => (px === null || c.cm === null ? null : px * c.cm);
const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

const elbow = (b: Body) => angle(b.shoulder, b.elbow, b.wrist);
const knee = (b: Body) => angle(b.hip, b.knee, b.ankle);
const bodyLine = (b: Body) => angle(b.shoulder, b.hip, b.ankle);
const headLine = (b: Body) => angle(b.ear, b.shoulder, b.hip);
const flip = (v: number | null) => (v === null ? null : 180 - v);
/** The straightest moment at either end of the rep. */
const straightest = (c: RepContext, f: (b: Body) => number | null) => over(c, f, 0.97);

const lyingLong = (b: Body) => {
  const r = rise(b.ankle, b.shoulder);
  const line = bodyLine(b);
  return r !== null && line !== null && Math.abs(r) < 40 && line > 120;
};

function loweringCheck(good: number, bad: number): CheckSpec {
  return {
    id: 'lowering', label: 'Lowering speed', found: 'You took {v} on the way down', unit: 's', parts: [],
    measure: (c) => c.rep.lowering,
    limit: { kind: 'atLeast', good, bad },
    fix: { title: 'Lower more slowly.', cue: 'Control the way down instead of dropping.' },
  };
}

const lineChecks: CheckSpec[] = [
  {
    id: 'body-straight', label: 'Body straight', found: 'Your body made a {v} line, where 180° is straight', unit: 'deg', parts: ['torso', 'thigh', 'shin'], group: 'line',
    measure: (c) => over(c, bodyLine, 0.15),
    limit: { kind: 'atLeast', good: 165, bad: 155 },
    fix: { title: 'Keep your body in one straight line.', cue: 'Tighten your stomach and squeeze your bottom.' },
  },
  {
    id: 'hips-in-line', label: 'Hips in line', found: 'Your hips were {v} off the line from shoulders to ankles', unit: 'cm', parts: ['torso', 'thigh'], needsScale: true, group: 'line',
    // signed, so the fix can say which way; the limit works on the distance either way
    measure: (c) => {
      const down = over(c, hipSag, 0.85);
      const up = over(c, hipSag, 0.15);
      return down === null || up === null ? null : inCm(c, Math.abs(up) > Math.abs(down) ? up : down);
    },
    limit: { kind: 'between', range: [-8, -4, 4, 8] },
    fix: (v) =>
      v > 0
        ? { title: 'Lift your hips.', cue: 'They sag below the line. Squeeze your stomach and bottom.' }
        : { title: 'Lower your hips.', cue: 'They stick up above the line. Aim for one straight line.' },
  },
  {
    id: 'head-in-line', label: 'Head in line', found: 'Your head and back made a {v} line, where 180° is straight', unit: 'deg', parts: ['head'],
    measure: (c) => over(c, headLine, 0.2),
    limit: { kind: 'atLeast', good: 150, bad: 140 },
    fix: { title: 'Keep your head in line with your back.', cue: 'Look at the floor just ahead of your hands.' },
  },
];

const pushUp: ExerciseSpec = {
  id: 'push-up', kind: 'reps', firstPhase: 'lower', minMovement: 25,
  tips: ['Put the phone on the floor, or low down, so it sees you from head to feet.'],
  notChecked: ['Elbows flaring out. That needs a clip from the front.'],
  inPosition: lyingLong,
  effort: (b) => flip(elbow(b)),
  checks: [
    {
      id: 'depth', label: 'Depth: elbow at the bottom', found: 'Your elbows bent to {v} at the lowest point', unit: 'deg', parts: ['arm'],
      measure: (c) => elbow(c.peak),
      limit: { kind: 'atMost', good: 90, bad: 105 },
      fix: { title: 'Go lower.', cue: 'Bring your chest to just above the floor.' },
    },
    {
      id: 'arms-straight', label: 'Arms straight at the top', found: 'Your arms reached {v} at the top', unit: 'deg', parts: ['arm'],
      measure: (c) => straightest(c, elbow),
      limit: { kind: 'atLeast', good: 160, bad: 150 },
      fix: { title: 'Straighten your arms at the top.', cue: 'Push the floor away until your elbows are nearly locked.' },
    },
    ...lineChecks,
    loweringCheck(1, 0.6),
  ],
};

const torsoRise = (b: Body) => rise(b.hip, b.shoulder);

const row: ExerciseSpec = {
  id: 'bent-over-row', kind: 'reps', firstPhase: 'lift', minMovement: 25,
  tips: ['Bend forward and let your arms hang straight before the first pull.'],
  notChecked: ['A rounded back. The tracking sees your shoulders and hips, not your spine.', 'Your shoulder blade squeeze.'],
  inPosition: (b) => {
    const r = torsoRise(b);
    return r !== null && r < 58;
  },
  effort: (b) => flip(elbow(b)),
  checks: [
    {
      id: 'stretch', label: 'Full stretch: elbow at the bottom', found: 'Your arms opened to {v} at the bottom', unit: 'deg', parts: ['arm'],
      measure: (c) => straightest(c, elbow),
      limit: { kind: 'atLeast', good: 155, bad: 140 },
      fix: { title: 'Let your arms hang straight.', cue: 'Lower the dumbbells all the way before the next pull.' },
    },
    {
      id: 'elbow-top', label: 'Elbow bent at the top', found: 'Your elbows bent to {v} at the top', unit: 'deg', parts: ['arm'], group: 'pull',
      measure: (c) => elbow(c.peak),
      limit: { kind: 'atMost', good: 90, bad: 105 },
      fix: { title: 'Pull higher.', cue: 'Drive your elbows up past your ribs.' },
    },
    {
      id: 'hands-to-hip', label: 'Hands reach the hip', found: 'Your hands stopped {v} below your hips', unit: 'cm', parts: ['arm'], needsScale: true, group: 'pull',
      measure: (c) => (c.peak.wrist && c.peak.hip ? inCm(c, Math.max(0, c.peak.wrist.y - c.peak.hip.y)) : null),
      limit: { kind: 'atMost', good: 4, bad: 10 },
      fix: { title: 'Pull all the way to your waist.', cue: 'Bring the dumbbells up level with your hips.' },
    },
    {
      id: 'body-still', label: 'Body still', found: 'Your upper body rose {v} as you pulled', unit: 'deg', parts: ['torso'],
      measure: (c) => {
        const by = minus(over(c, torsoRise, 0.95), torsoRise(c.start));
        return by === null ? null : Math.max(0, by);
      },
      limit: { kind: 'atMost', good: 10, bad: 18 },
      fix: { title: 'Keep your body still.', cue: 'Stay bent over and let only your arms move.' },
    },
    {
      id: 'hips-still', label: 'Hips still', found: 'Your hips moved {v}', unit: 'cm', parts: ['thigh'], needsScale: true,
      measure: (c) => {
        const from = c.start.hip;
        return from ? inCm(c, over(c, (b) => (b.hip ? Math.hypot(b.hip.x - from.x, b.hip.y - from.y) : null), 0.95)) : null;
      },
      limit: { kind: 'atMost', good: 6, bad: 9 },
      fix: { title: 'Keep your hips still.', cue: 'Set your legs, then pull without rocking.' },
    },
    {
      id: 'squeeze', label: 'Squeeze at the top', found: 'You paused {v} at the top', unit: 's', parts: [],
      measure: (c) => c.rep.squeeze,
      limit: { kind: 'atLeast', good: 0.4, bad: 0.2 },
      fix: { title: 'Pause at the top.', cue: 'Squeeze your shoulder blades for a moment before lowering.' },
    },
    loweringCheck(1.5, 1),
  ],
};

const squat: ExerciseSpec = {
  id: 'goblet-squat', kind: 'reps', firstPhase: 'lower', minMovement: 30,
  tips: ['Hold the dumbbell from the start, and stop filming before you put it down.'],
  notChecked: ['Knees caving inwards. That needs a clip from the front.'],
  effort: (b) => flip(knee(b)),
  checks: [
    {
      id: 'depth', label: 'Depth: thighs level', found: 'Your thighs stopped {v} above level', unit: 'deg', parts: ['thigh'],
      measure: (c) => {
        const up = rise(c.peak.knee, c.peak.hip);
        return up === null ? null : Math.max(0, up);
      },
      limit: { kind: 'atMost', good: 0, bad: 10 }, target: 'level or below',
      fix: { title: 'Go a little lower.', cue: 'Sit down between your heels until your thighs are level.' },
    },
    {
      id: 'lean', label: 'Forward lean', found: 'You leaned forward {v}', unit: 'deg', parts: ['torso'],
      measure: (c) => over(c, (b) => lean(b, c.facing), 0.95),
      limit: { kind: 'atMost', good: 45, bad: 55 },
      fix: { title: 'Keep your chest up.', cue: 'Hold the dumbbell close and stay tall as you sit down.' },
    },
    {
      id: 'heels', label: 'Heels down', found: 'Your heels lifted {v}', unit: 'cm', parts: ['foot'], needsScale: true,
      // against the toes, so a small camera wobble does not count as a lift
      measure: (c) => {
        const gap = (b: Body) => (b.heel && b.toe ? b.toe.y - b.heel.y : null);
        const by = inCm(c, minus(over(c, gap, 0.95), gap(c.start)));
        return by === null ? null : Math.max(0, by);
      },
      // the plan said 1.5 and 3 cm, but flat heels read as up to 2.5 cm in a test clip
      limit: { kind: 'atMost', good: 3, bad: 5 },
      fix: { title: 'Keep your heels down.', cue: 'Push through your whole foot.' },
    },
    {
      id: 'stand-tall', label: 'Legs straight at the top', found: 'Your legs reached {v} at the top', unit: 'deg', parts: ['thigh', 'shin'],
      measure: (c) => straightest(c, knee),
      limit: { kind: 'atLeast', good: 165, bad: 155 },
      fix: { title: 'Stand all the way up.', cue: 'Straighten your legs before the next rep.' },
    },
    loweringCheck(1, 0.6),
  ],
};

/** How far the hand is in front of the leg at the hand's own height. */
function handFromLeg(b: Body): number | null {
  const { wrist: w, hip: h, knee: k, ankle: a } = b;
  if (!w || !h || !k || !a) return null;
  const [p, q] = w.y < k.y ? [h, k] : [k, a];
  const t = q.y === p.y ? 0 : Math.max(0, Math.min(1, (w.y - p.y) / (q.y - p.y)));
  return Math.abs(w.x - (p.x + (q.x - p.x) * t));
}

const deadlift: ExerciseSpec = {
  id: 'db-rdl', kind: 'reps', firstPhase: 'lower', minMovement: 25,
  tips: ['Hold the dumbbells from the start, and stop filming before you put them down.'],
  notChecked: ['A rounded back. The tracking sees your shoulders and hips, not your spine.'],
  effort: (b) => {
    const r = torsoRise(b);
    return r === null ? null : 90 - r;
  },
  checks: [
    {
      id: 'knees-soft', label: 'Knees soft at the bottom', found: 'Your knees were at {v} at the bottom', unit: 'deg', parts: ['thigh', 'shin'],
      measure: (c) => knee(c.peak),
      limit: { kind: 'between', range: [130, 145, 170, 176] },
      fix: (v) =>
        v > 160
          ? { title: 'Soften your knees.', cue: 'Keep a small bend instead of locking them.' }
          : { title: 'Bend your knees less.', cue: 'Push your hips back instead of squatting down.' },
    },
    {
      id: 'hands-low', label: 'Hands go below the knee', found: 'Your hands stopped {v} above your knees', unit: 'cm', parts: ['arm'], needsScale: true,
      measure: (c) => (c.peak.wrist && c.peak.knee ? inCm(c, Math.max(0, c.peak.knee.y - c.peak.wrist.y)) : null),
      limit: { kind: 'atMost', good: 0, bad: 0 }, target: 'below the knee',
      fix: { title: 'Go a little lower.', cue: 'Push your hips back until the dumbbells pass your knees. Keep your back flat.' },
    },
    {
      id: 'hands-close', label: 'Hands stay close', found: 'Your hands drifted {v} from your legs', unit: 'cm', parts: ['arm'], needsScale: true,
      // measured from where the hands hang when standing, so thick thighs or dumbbells
      // are not a fault; the middle value, because hands pass a little further out around the knees
      measure: (c) => {
        const by = inCm(c, minus(over(c, handFromLeg, 0.5), handFromLeg(c.start)));
        return by === null ? null : Math.max(0, by);
      },
      limit: { kind: 'atMost', good: 8, bad: 14 },
      fix: { title: 'Keep the dumbbells close.', cue: 'Slide them down your legs.' },
    },
    {
      id: 'stand-tall', label: 'Standing tall at the top', found: 'Your body reached {v} at the top, where 180° is straight', unit: 'deg', parts: ['torso', 'thigh'],
      measure: (c) => straightest(c, bodyLine),
      limit: { kind: 'atLeast', good: 170, bad: 160 },
      fix: { title: 'Stand all the way up.', cue: 'Push your hips forward to finish each rep.' },
    },
    {
      id: 'lean-back', label: 'No lean back at the top', found: 'You leaned back {v} at the top', unit: 'deg', parts: ['torso'],
      measure: (c) => {
        const l = over(c, (b) => lean(b, c.facing), 0.03);
        return l === null ? null : Math.max(0, -l);
      },
      limit: { kind: 'atMost', good: 8, bad: 15 },
      fix: { title: 'Don’t lean back at the top.', cue: 'Stop when you are standing straight.' },
    },
    loweringCheck(1.5, 1),
  ],
};

export const HOLD_TARGETS = [20, 30, 40, 45];

const plank: ExerciseSpec = {
  id: 'plank', kind: 'hold', firstPhase: 'lower', minMovement: 0,
  tips: ['Put the phone on the floor, or low down, so it sees you from head to feet.'],
  notChecked: ['Your breathing.'],
  inPosition: lyingLong,
  checks: [
    ...lineChecks,
    {
      id: 'elbow-under', label: 'Elbow under shoulder', found: 'Your elbows were {v} away from under your shoulders', unit: 'cm', parts: ['arm'], needsScale: true,
      measure: (c) => inCm(c, over(c, (b) => (b.elbow && b.shoulder ? Math.abs(b.elbow.x - b.shoulder.x) : null), 0.5)),
      limit: { kind: 'atMost', good: 5, bad: 10 },
      fix: { title: 'Put your elbows under your shoulders.', cue: 'Move them so your upper arms are vertical.' },
    },
    {
      id: 'hold-time', label: 'Hold time', found: 'You held for {v}', unit: 's', parts: [],
      measure: (c) => c.heldSeconds,
      limit: { kind: 'atLeast', good: HOLD_TARGETS[0], bad: HOLD_TARGETS[0] * 0.75 },
      fix: { title: 'Hold for longer.', cue: 'Stop when your hips start to sag, and add a few seconds each time.' },
    },
  ],
};

export const EVALUATIONS: ExerciseSpec[] = [pushUp, row, squat, deadlift, plank];
export const evaluationFor = (id: string) => EVALUATIONS.find((e) => e.id === id);
