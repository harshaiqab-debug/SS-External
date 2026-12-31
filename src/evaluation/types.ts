/** One tracked point, in video pixels, y pointing down. v = how sure the tracker is that it can see it (0–1). */
export interface Point {
  x: number;
  y: number;
  v: number;
}

/** One video frame: the tracker's 33 body points, or null when nobody was found. */
export interface Frame {
  t: number;
  points: Point[] | null;
}

export type JointName = 'ear' | 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle' | 'heel' | 'toe';

/** The side of the body nearest the camera. A joint is null when it was hidden. */
export type Body = { t: number } & Record<JointName, Point | null>;

export type BodyPart = 'head' | 'torso' | 'arm' | 'thigh' | 'shin' | 'foot';
export type Status = 'good' | 'slight' | 'bad';
export type Unit = 'deg' | 'cm' | 's';

export interface EvaluationOptions {
  /** without it, checks measured in centimetres are left out */
  heightCm?: number;
  /** the set was meant to be slow: 3 seconds down */
  slow?: boolean;
  /** hold target in seconds, planks only */
  holdSeconds?: number;
}

/** One rep, or one 5-second slice of a hold. Indexes point into the frames. */
export interface Rep {
  start: number;
  peak: number;
  end: number;
  /** seconds spent lowering, lifting, and squeezed at the hardest point (0 for holds) */
  lowering: number;
  lifting: number;
  squeeze: number;
}

export interface RepContext {
  rep: Rep;
  /** frames of this rep, start to end */
  frames: Body[];
  peak: Body;
  start: Body;
  /** centimetres per pixel; null when the height or the standing second is missing */
  cm: number | null;
  /** 1 when facing right, -1 when facing left */
  facing: 1 | -1;
  /** length of the whole hold, planks only */
  heldSeconds: number;
  options: EvaluationOptions;
}

export interface CheckSpec {
  id: string;
  label: string;
  /** what was measured, as a sentence; {v} is the value */
  found: string;
  unit: Unit;
  parts: BodyPart[];
  /** null = could not be measured, so it is left out of the score */
  measure: (c: RepContext) => number | null;
  /** at least = bigger is better, at most = smaller is better, between = [bad low, good low, good high, bad high] */
  limit:
    | { kind: 'atLeast' | 'atMost'; good: number; bad: number }
    | { kind: 'between'; range: [number, number, number, number] };
  /** the target in words, when the numbers alone read badly */
  target?: string;
  needsScale?: boolean;
  /** checks that catch the same mistake share a group, so only one fix is shown */
  group?: string;
  fix: { title: string; cue: string } | ((typical: number) => { title: string; cue: string });
}

export interface ExerciseSpec {
  id: string;
  kind: 'reps' | 'hold';
  firstPhase: 'lower' | 'lift';
  tips: string[];
  notChecked: string[];
  /** true while the body is in the working position; frames before and after are ignored */
  inPosition?: (b: Body) => boolean;
  /** grows from the resting position to the hardest point; undefined for holds */
  effort?: (b: Body) => number | null;
  /** smallest movement, in degrees, that counts as a rep */
  minMovement: number;
  checks: CheckSpec[];
}

export interface CheckResult {
  id: string;
  value: number;
  status: Status;
}

export interface RepResult extends Rep {
  score: number;
  checks: CheckResult[];
}

export interface CheckSummary {
  id: string;
  label: string;
  unit: Unit;
  /** null = never measured */
  typical: number | null;
  target: string;
  good: number;
  slight: number;
  bad: number;
  whyMissing?: string;
}

export interface Fix {
  id: string;
  title: string;
  detail: string;
}

export interface Evaluation {
  exerciseId: string;
  kind: 'reps' | 'hold';
  score: number;
  reps: RepResult[];
  heldSeconds: number;
  checks: CheckSummary[];
  /** checks that were flagged at least once */
  failedChecks: number;
  judgedChecks: number;
  fixes: Fix[];
  bodies: Body[];
  effort: (number | null)[];
  facing: 1 | -1;
  /** filmed a little off from side-on */
  offAngle: boolean;
}

export type EvaluationProblem = 'no-person' | 'not-side-on' | 'no-reps' | 'too-hidden';
export type EvaluationOutcome = { ok: true; evaluation: Evaluation } | { ok: false; problem: EvaluationProblem };
