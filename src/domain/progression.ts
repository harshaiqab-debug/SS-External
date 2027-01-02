import { LADDERS } from './library';
import type { Feedback, LadderProgress, ProgressState } from './types';

export const STEP_UP_AFTER = 2;
export const GAP_DAYS = 5;

export function getProgress(state: ProgressState, ladderId: string): LadderProgress {
  const p = state[ladderId];
  if (!p) return { stepIndex: LADDERS[ladderId]?.startStep ?? 0, cleanStreak: 0 };
  const stepIndex = clampStep(ladderId, Number.isFinite(p.stepIndex) ? p.stepIndex : 0);
  return stepIndex === p.stepIndex ? p : { ...p, stepIndex };
}

function clampStep(ladderId: string, i: number): number {
  const max = (LADDERS[ladderId]?.steps.length ?? 1) - 1;
  return Math.max(0, Math.min(max, i));
}

export function recordCompletion(state: ProgressState, ladderId: string, feedback?: Feedback): ProgressState {
  const cur = getProgress(state, ladderId);
  let next: LadderProgress;
  if (feedback === 'too_easy') next = { stepIndex: cur.stepIndex + 1, cleanStreak: 0 };
  else if (feedback === 'too_hard') next = { stepIndex: cur.stepIndex - 1, cleanStreak: 0 };
  else {
    const streak = cur.cleanStreak + 1;
    next = streak >= STEP_UP_AFTER ? { stepIndex: cur.stepIndex + 1, cleanStreak: 0 } : { stepIndex: cur.stepIndex, cleanStreak: streak };
  }
  return { ...state, [ladderId]: { ...next, stepIndex: clampStep(ladderId, next.stepIndex) } };
}

function toUtcDay(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function daysBetween(from: string, to: string): number {
  return Math.round(toUtcDay(to) - toUtcDay(from));
}

export function easeAfterGap(state: ProgressState, lastDate: string | null, today: string): ProgressState {
  if (!lastDate || daysBetween(lastDate, today) <= GAP_DAYS) return state;
  const out: ProgressState = {};
  for (const [id, p] of Object.entries(state)) out[id] = { stepIndex: clampStep(id, p.stepIndex - 1), cleanStreak: 0 };
  return out;
}
