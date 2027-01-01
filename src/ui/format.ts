import { VARIATIONS } from '../domain/library';
import type { DayType, PlannedExercise } from '../domain/types';

export const DAY_LABEL: Record<DayType, string> = {
  push: 'Push day',
  pull: 'Pull day',
  legs: 'Leg day',
  core: 'Core day',
};

export const DAY_FOCUS: Record<DayType, string> = {
  push: 'Chest, shoulders and arms',
  pull: 'Back and biceps',
  legs: 'Legs and glutes',
  core: 'Core and stability',
};

export const variationName = (id: string) => VARIATIONS[id]?.name ?? id;

export function targetText(e: Pick<PlannedExercise, 'target' | 'perSide'>): string {
  const base = e.target.kind === 'reps' ? `${e.target.reps} reps` : `${e.target.seconds} s`;
  return e.perSide ? `${base} each side` : base;
}

/** a moment (ms) as local HH:MM */
export const timeOfDay = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function prettyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
