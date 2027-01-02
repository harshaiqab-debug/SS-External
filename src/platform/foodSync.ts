/**
 * Collects the meals Claude saved to the private food connector, and sends back changes made in the app.
 * Kept out of the app's own state and backups because it holds the connector's secret code.
 */
import { checkMeal, type Meal } from '../domain/meal';

export const FOOD_KEY_STORAGE = 'tms.food.v1';

export interface FoodLink {
  url: string;
  code: string;
  /** everything up to here has been collected */
  rev: number;
  /** meals changed in the app and not sent yet: id → their updatedAt */
  unsent: Record<string, number>;
  /** the targets and notes last sent, so Claude can say what is left */
  sentTargets?: string;
  /** the connector refused the code */
  badCode?: boolean;
}

/** The line pasted in the Food section: https://<connector address>/#food-<secret> */
export function parseFoodCode(text: string): { url: string; code: string } | null {
  try {
    const u = new URL(text.trim());
    const code = u.hash.slice(1);
    return u.protocol === 'https:' && code.startsWith('food-') && code.length >= 29 ? { url: u.origin, code } : null;
  } catch {
    return null;
  }
}

export function loadFoodLink(storage: Storage): FoodLink | null {
  try {
    const x = JSON.parse(storage.getItem(FOOD_KEY_STORAGE) ?? 'null') as FoodLink | null;
    return x && typeof x.url === 'string' && typeof x.code === 'string' && typeof x.rev === 'number' && x.unsent ? x : null;
  } catch {
    return null;
  }
}

export function saveFoodLink(link: FoodLink | null, storage: Storage): void {
  try {
    if (link) storage.setItem(FOOD_KEY_STORAGE, JSON.stringify(link));
    else storage.removeItem(FOOD_KEY_STORAGE);
  } catch {
    // storage full or unavailable; this session still works
  }
}

export interface FoodSyncResult {
  /** new versions from Claude's side */
  news: Meal[];
  /** id → updatedAt of what the connector has now */
  sent: Record<string, number>;
  rev: number;
  sentTargets?: string;
  badCode: boolean;
  offline: boolean;
}

/** Send what changed here, then collect what is new there. Never throws: what fails is tried again. */
export async function foodSyncOnce(
  link: FoodLink,
  meals: Meal[],
  targets: { kcal?: number; protein?: number; burned?: Record<string, number>; notes?: string; timeZone?: string },
  doFetch: typeof fetch = fetch,
): Promise<FoodSyncResult> {
  const out: FoodSyncResult = { news: [], sent: {}, rev: link.rev, sentTargets: link.sentTargets, badCode: false, offline: false };
  const call = async (path: string, body?: unknown) => {
    const r = await doFetch(`${link.url}${path}`, {
      method: body ? 'PUT' : 'GET',
      headers: { authorization: `Bearer ${link.code}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (r.status === 401) out.badCode = true;
    return r;
  };
  try {
    const settings = JSON.stringify(targets);
    if (settings !== link.sentTargets && (await call('/settings', targets)).ok) out.sentTargets = settings;
    for (const id of Object.keys(link.unsent)) {
      if (out.badCode) return out;
      const meal = meals.find((m) => m.id === id);
      // refused as unusable (400): sending it again wouldn't help
      const r = meal && (await call(`/meals/${encodeURIComponent(id)}`, meal));
      if (!r || r.ok || r.status === 400) out.sent[id] = link.unsent[id];
    }
    if (out.badCode) return out;
    const r = await call(`/meals?since=${link.rev}`);
    if (r.ok) {
      const body = (await r.json()) as { rev: number; meals: unknown[] };
      out.news = body.meals.map(checkMeal).filter((m): m is Meal => typeof m !== 'string');
      out.rev = body.rev;
    } else if (!out.badCode) out.offline = true;
  } catch {
    out.offline = true;
  }
  return out;
}
