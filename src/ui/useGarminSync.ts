import { useCallback, useEffect, useRef, useState } from 'react';
import type { SessionLog } from '../domain/types';
import { hasPending, loadLink, readWatchDays, readWatchHealth, parseSetupCode, saveLink, syncOnce, syncText, type GarminLink } from '../platform/garminSync';

/** while the app is open; each look also tells the Mac to ask Garmin for today */
const POLL_MS = 30_000;
/** right after opening, the Mac's answer takes some seconds */
const QUICK_MS = 5_000;
const QUICK_FOR_MS = 45_000;
/** these numbers change once a day */
const HEALTH_EVERY_MS = 15 * 60_000;
const NO_DAYS = {};

/** `paused` while a workout is running: Extend can still change it. */
export function useGarminSync(storage: Storage, history: SessionLog[], weightKg: number | undefined, paused: boolean) {
  const [link, setLink] = useState<GarminLink | null>(() => loadLink(storage));
  const latest = useRef({ link, history, weightKg, paused });
  latest.current = { link, history, weightKg, paused };
  const busy = useRef(false);
  const healthAt = useRef(0);

  const update = useCallback(
    (next: GarminLink | null) => {
      latest.current.link = next;
      saveLink(next, storage);
      setLink(next);
    },
    [storage],
  );

  const sync = useCallback(async () => {
    const { link: before, history: h, weightKg: kg, paused: p } = latest.current;
    if (!before || p || busy.current) return;
    busy.current = true;
    try {
      const sent = hasPending(before, h) ? await syncOnce(before, h, { weightKg: kg }) : before;
      let after = sent.badCode ? sent : await readWatchDays(sent);
      if (!after.badCode && Date.now() - healthAt.current > HEALTH_EVERY_MS) {
        healthAt.current = Date.now();
        after = await readWatchHealth(after);
      }
      // disconnected or reconnected meanwhile: that wins
      if (after !== before && latest.current.link === before) update(after);
    } finally {
      busy.current = false;
    }
  }, [update]);

  useEffect(() => void sync(), [sync, history, paused, link?.code]);
  useEffect(() => {
    let shownAt = Date.now();
    let lookedAt = shownAt;
    const look = () => {
      lookedAt = Date.now();
      void sync();
    };
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      shownAt = Date.now();
      look();
    };
    const tick = () => {
      const now = Date.now();
      if (document.visibilityState !== 'hidden' && (now - shownAt < QUICK_FOR_MS || now - lookedAt >= POLL_MS)) look();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    const timer = setInterval(tick, QUICK_MS);
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      clearInterval(timer);
    };
  }, [sync]);

  return {
    connected: link !== null,
    days: link?.days ?? NO_DAYS,
    health: link?.health,
    badCode: !!link?.badCode,
    /** false = that isn't a setup code */
    connect: (text: string, now: Date): boolean => {
      const parsed = parseSetupCode(text);
      if (!parsed) return false;
      const since = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      update({ ...parsed, since: latest.current.link?.since ?? since, items: latest.current.link?.items ?? {}, days: latest.current.link?.days, health: latest.current.link?.health });
      healthAt.current = 0;
      return true;
    },
    disconnect: () => update(null),
    /** status line for one workout; undefined when it was never going to be sent */
    textFor: (log?: SessionLog): string | undefined =>
      link && log && (link.items[log.id] || hasPending(link, [log])) ? syncText(link, link.items[log.id]) : undefined,
  };
}
