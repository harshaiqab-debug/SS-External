import type { DayType, SessionLog } from './types';

export const ROTATION: DayType[] = ['push', 'pull', 'legs', 'core'];

export function lastCompleted(history: SessionLog[]): SessionLog | null {
  let best: SessionLog | null = null;
  for (const s of history) {
    if (!s.completed) continue;
    if (!best || s.date > best.date || (s.date === best.date && s.startedAt > best.startedAt)) best = s;
  }
  return best;
}

export function nextDayType(history: SessionLog[]): DayType {
  const last = lastCompleted(history);
  if (!last) return ROTATION[0];
  return ROTATION[(ROTATION.indexOf(last.dayType) + 1) % ROTATION.length];
}

export function isDoneToday(history: SessionLog[], today: string): boolean {
  return history.some((s) => s.completed && s.date === today);
}

export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** How many times this day type has been completed: rotates the interchangeable exercises. */
export function varietyFor(history: SessionLog[], dayType: DayType): number {
  return history.filter((s) => s.completed && s.dayType === dayType).length;
}
