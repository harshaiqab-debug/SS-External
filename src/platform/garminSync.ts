/**
 * Sends finished workouts to HVS's private inbox, where a helper on the Mac picks them up for Garmin.
 * Kept out of the app's own state and backups because it holds the inbox's secret code.
 */
import { garminWorkout } from '../domain/garminSets';
import { mergeWatchDays, type WatchDays } from '../domain/burned';
import { mergeHealth, type WatchHealth } from '../domain/health';
import type { SessionLog } from '../domain/types';

export const GARMIN_KEY_STORAGE = 'tms.garmin.v1';

export type SyncState = 'queued' | 'sent' | 'waiting' | 'done' | 'failed';
export interface SyncItem {
  state: SyncState;
  note?: string;
}
export interface GarminLink {
  url: string;
  code: string;
  /** only workouts started from here on are sent */
  since: number;
  items: Record<string, SyncItem>;
  /** calories burned per day, from the watch */
  days?: WatchDays;
  /** fitness, sleep, stress and more, from the watch */
  health?: WatchHealth;
  /** the inbox refused the code */
  badCode?: boolean;
  /** this device doesn't share its data with the others */
  alone?: boolean;
}

/** The one line pasted into Settings: https://<inbox address>/#<secret> */
export function parseSetupCode(text: string): { url: string; code: string } | null {
  try {
    const u = new URL(text.trim());
    const code = u.hash.slice(1);
    return u.protocol === 'https:' && code.length >= 24 && !code.startsWith('food-') ? { url: u.origin, code } : null;
  } catch {
    return null;
  }
}

export function loadLink(storage: Storage): GarminLink | null {
  try {
    const x = JSON.parse(storage.getItem(GARMIN_KEY_STORAGE) ?? 'null') as GarminLink | null;
    return x && typeof x.url === 'string' && typeof x.code === 'string' && typeof x.since === 'number' && x.items ? x : null;
  } catch {
    return null;
  }
}

export function saveLink(link: GarminLink | null, storage: Storage): void {
  try {
    if (link) storage.setItem(GARMIN_KEY_STORAGE, JSON.stringify(link));
    else storage.removeItem(GARMIN_KEY_STORAGE);
  } catch {
    // storage full or unavailable; this session still works
  }
}

/** Workouts another device recorded: that device sends them, this one only asks how they are doing. */
export function markSentElsewhere(link: GarminLink, history: SessionLog[], ids: string[]): GarminLink {
  const theirs = history.filter((h) => ids.includes(h.id) && h.startedAt >= link.since && !link.items[h.id]);
  return theirs.length ? { ...link, items: { ...link.items, ...Object.fromEntries(theirs.map((h) => [h.id, { state: 'sent' as const }])) } } : link;
}

const finished = (i?: SyncItem) => i?.state === 'done' || i?.state === 'failed';
const wanted = (link: GarminLink, history: SessionLog[]) =>
  history.filter((h) => h.completed && h.startedAt >= link.since && h.exercises.some((e) => e.setsDone > 0));

export const hasPending = (link: GarminLink, history: SessionLog[]) =>
  wanted(link, history).some((h) => !finished(link.items[h.id]));

/** Send what hasn't been sent and ask how the rest is doing. Never throws: what fails stays queued. */
export async function syncOnce(
  link: GarminLink,
  history: SessionLog[],
  opts: { weightKg?: number; fetch?: typeof fetch } = {},
): Promise<GarminLink> {
  const doFetch = opts.fetch ?? fetch;
  const headers = { authorization: `Bearer ${link.code}` };
  const items = { ...link.items };
  let badCode = false;
  try {
    for (const log of wanted(link, history)) {
      if (items[log.id] && items[log.id].state !== 'queued') continue;
      items[log.id] = { state: 'queued' };
      const r = await doFetch(`${link.url}/workouts/${encodeURIComponent(log.id)}`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify(garminWorkout(log, { weightKg: opts.weightKg })),
      });
      if (r.status === 401) {
        badCode = true;
        break;
      }
      if (r.ok) items[log.id] = { state: 'sent' };
    }
    const open = Object.keys(items).filter((id) => items[id].state === 'sent' || items[id].state === 'waiting').slice(-40);
    if (open.length > 0 && !badCode) {
      const r = await doFetch(`${link.url}/status?ids=${open.map(encodeURIComponent).join(',')}`, { headers });
      if (r.status === 401) badCode = true;
      if (r.ok) {
        const { status } = (await r.json()) as { status: Record<string, SyncItem> };
        for (const id of open) if (status[id]) items[id] = status[id];
      }
    }
  } catch {
    // no signal: the next sync tries again
  }
  return { ...link, items, badCode };
}

/** Collect the calories the watch counted. Never throws; an inbox from before this existed answers 404. */
export async function readWatchDays(link: GarminLink, doFetch: typeof fetch = fetch): Promise<GarminLink> {
  try {
    const r = await doFetch(`${link.url}/days`, { headers: { authorization: `Bearer ${link.code}` } });
    if (!r.ok) return link;
    const days = mergeWatchDays(link.days, ((await r.json()) as { days?: unknown }).days);
    return JSON.stringify(days) === JSON.stringify(link.days ?? {}) ? link : { ...link, days };
  } catch {
    return link;
  }
}

/** Collect the watch's other health numbers. Like readWatchDays, it never throws. */
export async function readWatchHealth(link: GarminLink, doFetch: typeof fetch = fetch): Promise<GarminLink> {
  try {
    const r = await doFetch(`${link.url}/health`, { headers: { authorization: `Bearer ${link.code}` } });
    if (!r.ok) return link;
    const health = mergeHealth(link.health, ((await r.json()) as { health?: unknown }).health);
    return JSON.stringify(health) === JSON.stringify(link.health ?? {}) ? link : { ...link, health };
  } catch {
    return link;
  }
}

const NOTES: Record<string, string> = {
  watch: 'Waiting for your watch to sync with Garmin',
  signin: 'Waiting: sign in to Garmin again on your Mac',
  garmin: 'Waiting: Garmin isn’t answering, your Mac will try again',
};

export function syncText(link: GarminLink, item?: SyncItem): string {
  if (item?.state === 'done') return item.note === 'uploaded' ? 'In Garmin, as a new session' : 'In Garmin';
  if (item?.state === 'failed') return 'Couldn’t add this to Garmin. Use Export to Garmin instead.';
  if (link.badCode) return 'Not sent: paste a new setup code in Settings';
  if (item?.state === 'waiting') return NOTES[item.note ?? ''] ?? 'Waiting for your Mac';
  return item?.state === 'sent' ? 'Going to Garmin. Waiting for your Mac' : 'Not sent to Garmin yet. It goes when you’re online';
}
