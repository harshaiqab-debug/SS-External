import { EVALUATIONS } from './exercises';
import { facingOf, median, nearSide, scaleFrom, sideOnRatio, toBodies } from './geometry';
import { findHold, findReps } from './reps';
import type {
  CheckResult, CheckSpec, CheckSummary, Evaluation, EvaluationOptions, EvaluationOutcome, ExerciseSpec, Fix, Frame, RepContext,
  RepResult, Status, Unit,
} from './types';

export const POINTS_OFF: Record<Status, number> = { good: 0, slight: 4, bad: 8 };
const MAX_FIXES = 3;
/** Above this the clip was filmed from the front or a wide angle. */
const NOT_SIDE_ON = 0.55;
const OFF_ANGLE = 0.38;

type Limit = CheckSpec['limit'];

export function judge(value: number, limit: Limit): Status {
  if (limit.kind === 'between') {
    const [badLow, goodLow, goodHigh, badHigh] = limit.range;
    if (value >= goodLow && value <= goodHigh) return 'good';
    return value < badLow || value > badHigh ? 'bad' : 'slight';
  }
  if (limit.kind === 'atLeast') return value >= limit.good ? 'good' : value < limit.bad ? 'bad' : 'slight';
  return value <= limit.good ? 'good' : value > limit.bad ? 'bad' : 'slight';
}

/** The limit for this set: slow sets lower for 3 seconds, holds use the chosen time. */
export function limitFor(check: CheckSpec, o: EvaluationOptions): Limit {
  if (check.id === 'lowering' && o.slow) return { kind: 'atLeast', good: 3, bad: 2 };
  if (check.id === 'hold-time' && o.holdSeconds) return { kind: 'atLeast', good: o.holdSeconds, bad: o.holdSeconds * 0.75 };
  return check.limit;
}

export function formatValue(v: number, unit: Unit): string {
  if (unit === 'deg') return `${Math.round(v)}°`;
  if (unit === 's') return `${v >= 10 ? Math.round(v) : v.toFixed(1)} s`;
  return `${Math.abs(v) < 10 ? Math.abs(v).toFixed(1) : Math.round(Math.abs(v))} cm`;
}

function targetText(limit: Limit, unit: Unit): string {
  const f = (v: number) => (unit === 's' ? `${v} s` : unit === 'cm' ? `${Math.abs(v)} cm` : `${v}°`);
  if (limit.kind === 'between') {
    const [, lo, hi] = limit.range;
    return lo < 0 ? `within ${f(hi)}` : `${lo}° to ${hi}°`;
  }
  return `${f(limit.good)} or ${limit.kind === 'atLeast' ? 'more' : 'less'}`;
}

export function evaluate(frames: Frame[], exerciseId: string, options: EvaluationOptions = {}): EvaluationOutcome {
  const spec = EVALUATIONS.find((e) => e.id === exerciseId);
  if (!spec) throw new Error(`No evaluation for ${exerciseId}`);
  const seen = frames.filter((f) => f.points);
  if (seen.length < 5 || seen.length < frames.length * 0.3) return { ok: false, problem: 'no-person' };

  const bodies = toBodies(frames, nearSide(frames));
  const found = spec.kind === 'hold' ? null : findReps(bodies, spec);
  const hold = spec.kind === 'hold' ? findHold(bodies, spec) : null;
  const moves = found?.reps ?? hold!.slices;

  // judge the camera angle on the exercise itself, not on walking into place
  const working = moves.length ? moves.flatMap((r) => frames.slice(r.start, r.end + 1)) : frames;
  const angleOff = sideOnRatio(working);
  if (angleOff > NOT_SIDE_ON) return { ok: false, problem: 'not-side-on' };
  if (!moves.length) return { ok: false, problem: 'no-reps' };

  const cm = scaleFrom(bodies, options.heightCm);
  const facing = facingOf(moves.flatMap((r) => bodies.slice(r.start, r.end + 1)));
  const heldSeconds = hold?.held ?? 0;

  const reps: RepResult[] = moves.map((rep) => {
    const c: RepContext = {
      rep, cm, facing, heldSeconds, options,
      frames: bodies.slice(rep.start, rep.end + 1),
      peak: bodies[rep.peak],
      start: bodies[rep.start],
    };
    const checks: CheckResult[] = [];
    for (const check of spec.checks) {
      const value = check.measure(c);
      if (value !== null && Number.isFinite(value)) {
        checks.push({ id: check.id, value, status: judge(value, limitFor(check, options)) });
      }
    }
    return { ...rep, checks, score: 100 - checks.reduce((sum, x) => sum + POINTS_OFF[x.status], 0) };
  });

  const checks = summarise(spec, reps, options, cm);
  const judged = checks.filter((c) => c.typical !== null);
  if (judged.length < spec.checks.length / 2) return { ok: false, problem: 'too-hidden' };

  const evaluation: Evaluation = {
    exerciseId, kind: spec.kind, reps, heldSeconds, checks, bodies, facing,
    score: Math.round(reps.reduce((s, r) => s + r.score, 0) / reps.length),
    failedChecks: judged.filter((c) => c.slight + c.bad > 0).length,
    judgedChecks: judged.length,
    fixes: pickFixes(spec, checks, reps.length),
    effort: found?.effort ?? bodies.map(() => null),
    offAngle: angleOff > OFF_ANGLE,
  };
  return { ok: true, evaluation };
}

function summarise(spec: ExerciseSpec, reps: RepResult[], options: EvaluationOptions, cm: number | null): CheckSummary[] {
  return spec.checks.map((check) => {
    const results = reps.flatMap((r) => r.checks.filter((c) => c.id === check.id));
    const count = (s: Status) => results.filter((r) => r.status === s).length;
    // describe the reps that went wrong, when any did
    const off = results.filter((r) => r.status !== 'good');
    const shown = off.length ? off : results;
    return {
      id: check.id,
      label: check.label,
      unit: check.unit,
      typical: shown.length ? median(shown.map((r) => r.value)) : null,
      target: check.target ?? targetText(limitFor(check, options), check.unit),
      good: count('good'),
      slight: count('slight'),
      bad: count('bad'),
      ...(results.length
        ? {}
        : {
            whyMissing:
              check.needsScale && cm === null
                ? options.heightCm
                  ? 'needs a second of standing tall at the start'
                  : 'needs your height'
                : 'your joints were hidden',
          }),
    };
  });
}

/** At most three, worst first, and only mistakes that repeat. */
function pickFixes(spec: ExerciseSpec, checks: CheckSummary[], total: number): Fix[] {
  const word = spec.kind === 'hold' ? 'five-second parts' : 'reps';
  const groups = new Set<string>();
  return checks
    .filter((c) => {
      const off = c.bad + c.slight;
      return off > 0 && (total === 1 || c.bad >= 2 || (off >= 2 && off >= (c.good + off) / 2));
    })
    .sort((a, b) => b.bad * 8 + b.slight * 4 - (a.bad * 8 + a.slight * 4))
    .flatMap((c) => {
      const check = spec.checks.find((x) => x.id === c.id)!;
      const group = check.group ?? check.id;
      if (groups.has(group)) return [];
      groups.add(group);
      const { title, cue } = typeof check.fix === 'function' ? check.fix(c.typical!) : check.fix;
      const off = c.bad + c.slight;
      const where = c.id === 'hold-time' ? '' : ` in ${off} of ${off + c.good} ${word}`;
      return [{ id: c.id, title, detail: `${check.found.replace('{v}', formatValue(c.typical!, c.unit))}${where}. Aim for ${c.target}. ${cue}` }];
    })
    .slice(0, MAX_FIXES);
}
