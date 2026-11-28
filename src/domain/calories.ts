import type { SessionLog } from './types';

/** Compendium of Physical Activities: resistance training, light–moderate effort */
export const MET = 3.5;
export const DEFAULT_WEIGHT_KG = 75;
export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 250;
/** early logs have no duration; the sessions then were about 10 minutes */
export const LEGACY_SECONDS = 600;

export function isValidWeight(w: unknown): w is number {
  return typeof w === 'number' && Number.isFinite(w) && w >= MIN_WEIGHT_KG && w <= MAX_WEIGHT_KG;
}

export function effectiveWeight(w?: number): number {
  return isValidWeight(w) ? w : DEFAULT_WEIGHT_KG;
}

export function estimateKcal(seconds: number, weightKg?: number): number {
  return Math.round(MET * effectiveWeight(weightKg) * (Math.max(0, seconds) / 3600));
}

export function logSeconds(log: SessionLog): number {
  return typeof log.durationSeconds === 'number' && log.durationSeconds > 0 ? log.durationSeconds : LEGACY_SECONDS;
}

export function logKcal(log: SessionLog, weightKg?: number): number {
  return typeof log.kcal === 'number' ? log.kcal : estimateKcal(logSeconds(log), weightKg);
}
