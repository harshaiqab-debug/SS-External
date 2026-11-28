import { DAY_SLOTS, LADDERS, VARIATIONS, WARMUPS } from './library';
import { getProgress } from './progression';
import type { DayType, PlannedExercise, ProgressState, Workout } from './types';

export const BEGINNER_SESSIONS = 10;
export const TARGET_SECONDS = 660;
export const MAX_SECONDS = 900;
export const WARMUP_SECONDS = 60;
export const TRANSITION_SECONDS = 10;
export const MIN_EXERCISES = 3;
const SECONDS_PER_REP = { normal: 3, slow: 5 } as const;

export function setWorkSeconds(e: PlannedExercise): number {
  const base = e.target.kind === 'reps' ? e.target.reps * SECONDS_PER_REP[e.tempo] : e.target.seconds;
  return e.perSide ? base * 2 : base;
}

export function estimateSeconds(w: Omit<Workout, 'estimatedSeconds'>): number {
  let total = WARMUP_SECONDS;
  w.exercises.forEach((e, i) => {
    const isLast = i === w.exercises.length - 1;
    const rests = isLast ? e.rounds - 1 : e.rounds;
    total += TRANSITION_SECONDS + e.rounds * setWorkSeconds(e) + rests * e.restSeconds;
  });
  return total;
}

export interface GenerateInput {
  dayType: DayType;
  progress: ProgressState;
  completedSessions: number;
  variety: number;
}

export function generateWorkout({ dayType, progress, completedSessions, variety }: GenerateInput): Workout {
  const beginner = completedSessions < BEGINNER_SESSIONS;
  const rounds = beginner ? 2 : 3;
  const restSeconds = beginner ? 45 : 30;

  const candidates: PlannedExercise[] = DAY_SLOTS[dayType].slots.map((slot) => {
    const ladderId = slot[variety % slot.length];
    const { stepIndex } = getProgress(progress, ladderId);
    const step = LADDERS[ladderId].steps[stepIndex];
    return {
      ladderId,
      stepIndex,
      variationId: step.variationId,
      target: step.target,
      tempo: step.tempo,
      perSide: VARIATIONS[step.variationId].perSide,
      rounds,
      restSeconds,
    };
  });

  const base = { dayType, warmupVariationId: WARMUPS[dayType] };
  let exercises: PlannedExercise[] = [];
  for (const c of candidates) {
    const next = [...exercises, c];
    if (exercises.length >= MIN_EXERCISES && estimateSeconds({ ...base, exercises: next }) > TARGET_SECONDS) break;
    exercises = next;
  }

  if (estimateSeconds({ ...base, exercises }) > MAX_SECONDS) exercises = exercises.map((e) => ({ ...e, rounds: 2 }));
  while (exercises.length > 1 && estimateSeconds({ ...base, exercises }) > MAX_SECONDS) exercises = exercises.slice(0, -1);

  return { ...base, exercises, estimatedSeconds: estimateSeconds({ ...base, exercises }) };
}
