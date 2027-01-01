import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeMeals, type Meal } from '../domain/meal';
import { foodSyncOnce, loadFoodLink, parseFoodCode, saveFoodLink, type FoodLink } from '../platform/foodSync';

const POLL_MS = 20_000;

/** `open` = the Food section is on screen: then it also looks for new meals every few seconds. */
export function useFoodSync(
  storage: Storage,
  meals: Meal[],
  settings: { kcal?: number; protein?: number; burned?: Record<string, number>; notes?: string },
  setMeals: (change: (meals: Meal[]) => Meal[]) => void,
  open: boolean,
) {
  const [link, setLink] = useState<FoodLink | null>(() => loadFoodLink(storage));
  const [offline, setOffline] = useState(false);
  const latest = useRef({ link, meals, settings, setMeals });
  latest.current = { link: latest.current.link, meals, settings, setMeals };
  const busy = useRef(false);
  /** something changed while a sync was running */
  const again = useRef(false);

  const update = useCallback(
    (next: FoodLink | null) => {
      latest.current.link = next;
      saveFoodLink(next, storage);
      setLink(next);
    },
    [storage],
  );

  const sync = useCallback(async () => {
    const before = latest.current.link;
    if (!before || before.badCode || document.visibilityState === 'hidden') return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const { kcal, protein, burned, notes } = latest.current.settings;
      const r = await foodSyncOnce(before, latest.current.meals, {
        kcal,
        protein,
        burned,
        notes,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const now = latest.current.link;
      // disconnected, reconnected or reset meanwhile: that wins
      if (!now || now.code !== before.code || now.url !== before.url || now.rev !== before.rev) return;
      const unsent = Object.fromEntries(Object.entries(now.unsent).filter(([id, at]) => r.sent[id] !== at));
      update({ ...now, rev: r.rev, unsent, sentTargets: r.sentTargets, badCode: r.badCode });
      setOffline(r.offline);
      // both sides know about a deleted meal once it isn't waiting to be sent
      if (r.news.length || Object.keys(r.sent).length)
        latest.current.setMeals((mine) => mergeMeals(mine, r.news).filter((m) => !m.deleted || unsent[m.id]));
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void sync();
      }
    }
  }, [update]);

  const burnedKey = JSON.stringify(settings.burned);
  const waiting = link ? Object.entries(link.unsent).join() : '';
  useEffect(() => void sync(), [sync, link?.code, waiting, settings.kcal, settings.protein, burnedKey, settings.notes, open]);
  useEffect(() => {
    const wake = () => void sync();
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    const timer = open ? setInterval(wake, POLL_MS) : undefined;
    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      clearInterval(timer);
    };
  }, [sync, open]);

  const all = (list: Meal[]) => Object.fromEntries(list.map((m) => [m.id, m.updatedAt]));
  return {
    connected: link !== null,
    badCode: !!link?.badCode,
    offline,
    /** false = that isn't a food code */
    connect: (text: string): boolean => {
      const parsed = parseFoodCode(text);
      if (!parsed) return false;
      update({ ...parsed, rev: 0, unsent: all(latest.current.meals) });
      return true;
    },
    disconnect: () => update(null),
    /** a meal was added, changed or deleted in the app */
    changed: (meal: Meal) => {
      const l = latest.current.link;
      if (l) update({ ...l, unsent: { ...l.unsent, [meal.id]: meal.updatedAt } });
    },
    /** a backup replaced the meals: compare everything again */
    restart: (list: Meal[]) => {
      const l = latest.current.link;
      if (l) update({ ...l, rev: 0, unsent: all(list) });
    },
  };
}
