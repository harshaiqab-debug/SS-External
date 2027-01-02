/** Reads and writes the copy of the app's data in the private inbox. What goes in is decided in domain/devices.ts. */
import type { Units } from '../domain/devices';

export interface Inbox {
  url: string;
  code: string;
}
/** old = the inbox is from before this existed */
export type Problem = 'offline' | 'code' | 'old' | 'changed' | 'big';
export interface Copy {
  /** '' = nothing stored yet */
  v: string;
  units: Units;
}

const PROBLEMS: Record<number, Problem> = { 401: 'code', 404: 'old', 409: 'changed', 413: 'big' };

async function call(inbox: Inbox, path: string, init: RequestInit, doFetch: typeof fetch): Promise<Partial<Copy> | Problem> {
  try {
    const r = await doFetch(`${inbox.url}${path}`, { ...init, headers: { authorization: `Bearer ${inbox.code}`, 'content-type': 'application/json' } });
    return r.ok ? ((await r.json()) as Partial<Copy>) : (PROBLEMS[r.status] ?? 'offline');
  } catch {
    return 'offline';
  }
}

export async function readCopy(inbox: Inbox, have: Copy | null, doFetch: typeof fetch): Promise<Copy | Problem> {
  const r = await call(inbox, `/state?have=${encodeURIComponent(have?.v ?? '')}`, {}, doFetch);
  if (typeof r === 'string') return r;
  if (have && r.v === have.v && !r.units) return have;
  return typeof r.v === 'string' && typeof r.units === 'object' && r.units !== null ? { v: r.v, units: r.units } : 'offline';
}

export async function writeCopy(inbox: Inbox, base: string, units: Units, doFetch: typeof fetch): Promise<Copy | Problem> {
  const r = await call(inbox, `/state?base=${encodeURIComponent(base)}`, { method: 'PUT', body: JSON.stringify(units) }, doFetch);
  if (typeof r === 'string') return r;
  return typeof r.v === 'string' ? { v: r.v, units } : 'offline';
}
