import { LADDERS, VARIATIONS } from './library';
import { getProgress, recordCompletion } from './progression';
import type { Feedback, ProgressState, Target, Workout } from './types';

/**
 * Apply a finished session to progression. Fully done exercises progress with
 * their feedback; partly done ones only react to "too hard"; Extend's extra
 * rounds never change progression.
 */
export function applyResults(
  progress: ProgressState,
  w: Workout,
  setsDone: number[],
  feedback: (Feedback | undefined)[],
): ProgressState {
  let out = progress;
  w.exercises.forEach((e, i) => {
    if (e.extra) return;
    const sets = setsDone[i] ?? 0;
    if (sets >= e.rounds) out = recordCompletion(out, e.ladderId, feedback[i]);
    else if (sets > 0 && feedback[i] === 'too_hard') out = recordCompletion(out, e.ladderId, 'too_hard');
  });
  return out;
}

export interface MovedUp {
  ladderId: string;
  variationId: string;
  target: Target;
  perSide: boolean;
}

/** Ladders whose level rose between two progress states, with the new level. */
export function movedUp(before: ProgressState, after: ProgressState): MovedUp[] {
  return Object.keys(after)
    .filter((id) => LADDERS[id] && getProgress(after, id).stepIndex > getProgress(before, id).stepIndex)
    .map((id) => {
      const step = LADDERS[id].steps[getProgress(after, id).stepIndex];
      return { ladderId: id, variationId: step.variationId, target: step.target, perSide: VARIATIONS[step.variationId].perSide };
    });
}
