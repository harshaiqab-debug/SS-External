import { estimateSeconds, MAX_SECONDS } from './generator';
import { DAY_SLOTS, LADDERS, VARIATIONS } from './library';
import { getProgress } from './progression';
import type { PlannedExercise, ProgressState, Workout } from './types';

export const EXTEND_TARGET_SECONDS = 300;
export const EXTEND_MIN_SECONDS = 120;

function plan(ladderId: string, progress: ProgressState, like: PlannedExercise, rounds: number): PlannedExercise {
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
    restSeconds: like.restSeconds,
  };
}

/**
 * What +5 min adds: first the day's alternate exercises (ladders in the day's
 * slots that aren't in the workout), then one extra round of the first two
 * exercises, except push-ups: those fail first on tired arms. Adds whatever
 * fits in min(300 s, room under the 900 s cap).
 */
export function extensionFor(w: Workout, progress: ProgressState): PlannedExercise[] {
  if (w.extended || w.exercises.length === 0) return [];
  const room = Math.min(EXTEND_TARGET_SECONDS, MAX_SECONDS - w.estimatedSeconds);
  if (room <= 0) return [];
  const used = new Set(w.exercises.map((e) => e.ladderId));
  const like = w.exercises[0];
  const candidates: PlannedExercise[] = [
    ...DAY_SLOTS[w.dayType].slots.flat().filter((id) => !used.has(id)).map((id) => plan(id, progress, like, 2)),
    ...w.exercises.filter((e) => e.ladderId !== 'push-up').slice(0, 2).map((e) => ({ ...e, rounds: 1, extra: true })),
  ];
  const added: PlannedExercise[] = [];
  for (const c of candidates) {
    const total = estimateSeconds({ ...w, exercises: [...w.exercises, ...added, c] });
    if (total - w.estimatedSeconds <= room) added.push(c);
  }
  return added;
}

export function addedSeconds(w: Workout, ext: PlannedExercise[]): number {
  return estimateSeconds({ ...w, exercises: [...w.exercises, ...ext] }) - w.estimatedSeconds;
}

export function canExtend(w: Workout, progress: ProgressState): boolean {
  const ext = extensionFor(w, progress);
  return ext.length > 0 && addedSeconds(w, ext) >= EXTEND_MIN_SECONDS;
}

export function withExtension(w: Workout, progress: ProgressState): Workout {
  if (!canExtend(w, progress)) return w;
  const exercises = [...w.exercises, ...extensionFor(w, progress)];
  return { ...w, exercises, extended: true, estimatedSeconds: estimateSeconds({ ...w, exercises }) };
}
