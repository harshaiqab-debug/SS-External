import { VARIATIONS } from './library';
import { estimateSeconds, WARMUP_SECONDS } from './generator';
import type { PlannedExercise, Workout } from './types';

export type Phase = 'intro' | 'warmup' | 'work' | 'rest' | 'done';

export interface PlayerState {
  workout: Workout;
  phase: Phase;
  exerciseIndex: number;
  /** 1-based */
  round: number;
  side: 'left' | 'right' | null;
  /** seconds left for timed phases; null when waiting for a tap */
  remaining: number | null;
  paused: boolean;
  showIntroFor: Set<string>;
  /** completed sets per exercise (a per-side set counts once both sides are done) */
  setsDone: number[];
}

export type PlayerEvent =
  | { type: 'tick' }
  | { type: 'setDone' }
  | { type: 'skip' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'introDone' }
  /** only from 'done': append exercises (Extend) and carry on after a rest */
  | { type: 'extend'; exercises: PlannedExercise[]; intros?: string[] };

export function startPlayer(w: Workout, showIntroFor: Set<string>): PlayerState {
  return { workout: w, phase: 'warmup', exerciseIndex: 0, round: 1, side: null, remaining: WARMUP_SECONDS, paused: false, showIntroFor, setsDone: w.exercises.map(() => 0) };
}

function startWork(s: PlayerState, round: number, side: 'left' | 'right' | null = null): PlayerState {
  const e = s.workout.exercises[s.exerciseIndex];
  return {
    ...s,
    phase: 'work',
    paused: false,
    round,
    side: side ?? (e.perSide ? 'left' : null),
    remaining: e.target.kind === 'time' ? e.target.seconds : null,
  };
}

function enterExercise(s: PlayerState, index: number): PlayerState {
  if (index >= s.workout.exercises.length) return { ...s, phase: 'done', remaining: null, side: null };
  const next = { ...s, exerciseIndex: index, round: 1, side: null, paused: false };
  if (s.showIntroFor.has(s.workout.exercises[index].variationId)) return { ...next, phase: 'intro', remaining: null };
  return startWork(next, 1);
}

function finishSide(s: PlayerState): PlayerState {
  const e = s.workout.exercises[s.exerciseIndex];
  if (e.perSide && s.side === 'left') return startWork(s, s.round, 'right');
  s = { ...s, setsDone: s.setsDone.map((n, i) => (i === s.exerciseIndex ? n + 1 : n)) };
  const lastExercise = s.exerciseIndex === s.workout.exercises.length - 1;
  if (lastExercise && s.round >= e.rounds) return { ...s, phase: 'done', remaining: null, side: null };
  return { ...s, phase: 'rest', remaining: e.restSeconds, side: null, paused: false };
}

function endRest(s: PlayerState): PlayerState {
  const e = s.workout.exercises[s.exerciseIndex];
  return s.round < e.rounds ? startWork(s, s.round + 1) : enterExercise(s, s.exerciseIndex + 1);
}

function extend(s: PlayerState, added: PlannedExercise[], intros: string[] = []): PlayerState {
  if (s.phase !== 'done' || added.length === 0) return s;
  const old = s.workout.exercises;
  const exercises = [...old, ...added];
  const workout: Workout = { ...s.workout, exercises, extended: true, estimatedSeconds: estimateSeconds({ ...s.workout, exercises }) };
  const last = old[old.length - 1];
  return {
    ...s,
    workout,
    setsDone: [...s.setsDone, ...added.map(() => 0)],
    showIntroFor: new Set([...s.showIntroFor, ...intros]),
    // sit on the last finished set; the rest ends into the first added exercise
    phase: 'rest',
    exerciseIndex: old.length - 1,
    round: last.rounds,
    side: null,
    remaining: last.restSeconds,
    paused: false,
  };
}

export function step(s: PlayerState, e: PlayerEvent): PlayerState {
  if (e.type === 'extend') return extend(s, e.exercises, e.intros);
  if (s.phase === 'done') return s;
  switch (e.type) {
    case 'pause':
      return { ...s, paused: true };
    case 'resume':
      return { ...s, paused: false };
    case 'skip':
      return s.phase === 'warmup' ? enterExercise(s, 0) : enterExercise(s, s.exerciseIndex + 1);
    case 'introDone':
      return s.phase === 'intro' ? startWork(s, 1) : s;
    case 'setDone':
      if (s.phase === 'work') return finishSide(s);
      if (s.phase === 'rest') return endRest(s);
      if (s.phase === 'warmup') return enterExercise(s, 0);
      return s;
    case 'tick': {
      if (s.paused || s.remaining === null) return s;
      const remaining = s.remaining - 1;
      if (remaining > 0) return { ...s, remaining };
      if (s.phase === 'warmup') return enterExercise(s, 0);
      if (s.phase === 'rest') return endRest(s);
      if (s.phase === 'work') return finishSide(s);
      return s;
    }
  }
}

export interface Cue {
  beep: boolean;
  say?: string;
}

export function cueFor(prev: PlayerState, next: PlayerState): Cue {
  if (prev === next) return { beep: false };
  const phaseChanged = prev.phase !== next.phase || prev.exerciseIndex !== next.exerciseIndex || prev.round !== next.round;
  const countdown = !phaseChanged && next.remaining !== null && next.remaining <= 3 && next.remaining !== prev.remaining;
  const sideSwitched = prev.side === 'left' && next.side === 'right';
  let say: string | undefined;
  if (next.phase === 'done') say = 'Workout complete';
  else if (sideSwitched) say = 'Switch sides';
  else if (
    (next.phase === 'intro' || next.phase === 'work') &&
    next.round === 1 &&
    (prev.exerciseIndex !== next.exerciseIndex || prev.phase === 'warmup')
  ) {
    const v = VARIATIONS[next.workout.exercises[next.exerciseIndex].variationId];
    say = `Next: ${v?.name ?? 'exercise'}`;
  } else if (next.phase === 'rest' && prev.phase !== 'rest') say = 'Rest';
  return { beep: phaseChanged || countdown || sideSwitched, ...(say ? { say } : {}) };
}
