/**
 * Private food log between Claude and the strength app (Cloudflare Worker + Durable Object).
 * Claude saves meals through a custom connector (MCP, at /mcp/<code>); the app collects them from /meals.
 * It holds meals, daily targets, calories burned per day and the user's own food notes: no photos, no messages, no weight or height.
 */
import { checkMeal, dayTotals, isDate, MEAL_ID, type Meal } from '../../src/domain/meal';

export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<void>;
  list<T>(opts: { prefix: string }): Promise<Map<string, T>>;
}
export interface Env {
  FOOD: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
  /** shared secret, set with `wrangler secret put CODE` */
  CODE?: string;
  /** only for local tests */
  APP_ORIGIN?: string;
}
interface Saved {
  rev: number;
  meal: Meal;
}
interface Settings {
  kcal?: number;
  protein?: number;
  /** calories burned by moving on the last days: they come on top of `kcal` */
  burned?: Record<string, number>;
  notes?: string;
  timeZone?: string;
}

const MAX_BYTES = 30_000;
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];

async function sameSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

function parse(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    const food = () => env.FOOD.get(env.FOOD.idFromName('food')).fetch(req);

    if (pathname.startsWith('/mcp/')) {
      // 404, not 401: a 401 would make Claude look for a sign-in page
      if (!env.CODE || !(await sameSecret(pathname.slice(5), env.CODE))) return json(404, { error: 'not found' });
      return req.method === 'POST' ? food() : new Response(null, { status: 405, headers: { allow: 'POST' } });
    }

    if (!/^\/(meals|settings)(\/|$)/.test(pathname)) return json(404, { error: 'not found' });
    const cors = {
      'access-control-allow-origin': env.APP_ORIGIN ?? 'https://harshaiqab-debug.github.io',
      'access-control-allow-methods': 'GET, PUT',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-max-age': '86400',
    };
    if (req.method === 'OPTIONS') return json(200, {}, cors);
    const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    if (!env.CODE || !(await sameSecret(given, env.CODE))) return json(401, { error: 'wrong code' }, cors);
    const r = await food();
    return new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), ...cors } });
  },
};

const number = (description: string) => ({ type: 'number', minimum: 0, description });
const ITEMS = {
  type: 'array',
  minItems: 1,
  maxItems: 30,
  description: 'One entry per food, dish or drink. Values are for the whole amount eaten, not per 100 g.',
  items: {
    type: 'object',
    required: ['name', 'amount', 'kcal', 'protein_g', 'b12_ug', 'iron_mg', 'calcium_mg', 'zinc_mg'],
    properties: {
      name: { type: 'string', description: 'Short, such as "Dal tadka"' },
      amount: { type: 'string', description: 'Amount with the grams or ml you assumed, such as "1 bowl, 200 g"' },
      kcal: number('Calories, including the fat it was cooked in'),
      protein_g: number('Protein in g'),
      b12_ug: number('Vitamin B12 in µg'),
      iron_mg: number('Iron in mg'),
      calcium_mg: number('Calcium in mg'),
      zinc_mg: number('Zinc in mg'),
    },
  },
};
const NAME = { type: 'string', description: 'What to call the meal, such as "Lunch: dal and rotis"' };
const DATE = { type: 'string', description: 'Day it was eaten, YYYY-MM-DD. Leave out for today.' };
const TIME = { type: 'string', description: 'Local time it was eaten, HH:MM, if known' };
const ID = { type: 'string', description: 'The id from save_meal or get_day' };
const tool = (name: string, title: string, description: string, properties: object, required: string[], hints: object) => ({
  name,
  title,
  description,
  inputSchema: { type: 'object', properties, required },
  annotations: { title, openWorldHint: false, ...hints },
});

export const TOOLS = [
  tool(
    'save_meal',
    'Save a meal',
    // Everything needed is here, because it must work in any chat, with no project or set-up message around it.
    "Log food in the user's strength app. Use this in any conversation when the user says what they ate or drank, or sends a photo of " +
      'their own meal, even if they only name the food and ask for nothing. Do not use it when they only ask about food, recipes or what to eat. ' +
      'Estimate each food yourself: amount in grams, calories, protein and the other values. Use typical home or restaurant portions, ' +
      'and count cooking fat, sugar and drinks. Save straight away without asking for confirmation; ask one short question first only if ' +
      'the answer could change the calories by more than about a third. Afterwards answer briefly: each food with its amount and ' +
      'calories, the main guess you made, and what is left for the day.',
    { name: NAME, items: ITEMS, date: DATE, time: TIME },
    ['name', 'items'],
    { readOnlyHint: false, destructiveHint: false },
  ),
  tool(
    'update_meal',
    'Correct a meal',
    'Correct a saved meal. If a food changed, send the full list of foods again: it replaces the old list.',
    { id: ID, name: NAME, items: ITEMS, date: DATE, time: TIME },
    ['id'],
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  ),
  tool('delete_meal', 'Delete a meal', 'Delete a saved meal.', { id: ID }, ['id'], {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
  }),
  tool(
    'get_day',
    'See a day',
    "See a day's meals with their ids, the totals, and what is left of the user's daily targets.",
    { date: DATE },
    [],
    { readOnlyHint: true },
  ),
];

const INSTRUCTIONS = `The user's food log, shown in their strength app. Log what they ate with save_meal, in any conversation.
If they correct something, use update_meal on the same meal instead of saving a new one; get_day shows the ids.
The numbers are estimates: don't present them as exact.`;
const withNotes = (text: string, notes?: string) => (notes ? `${text}
The user's own notes about their food: ${notes}` : text);

const round = (n: number) => Math.round(n);

export class FoodLog {
  private store: Store;
  constructor(ctx: { storage: Store }) {
    this.store = ctx.storage;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const text = req.method === 'GET' ? '' : await req.text();
    if (text.length > MAX_BYTES) return json(413, { error: 'too big' });
    const [, kind, id, extra] = url.pathname.split('/');
    if (kind === 'mcp') return this.mcp(text);
    if (extra !== undefined) return json(404, { error: 'not found' });

    if (req.method === 'GET' && kind === 'meals' && !id) {
      const since = Number(url.searchParams.get('since')) || 0;
      const rev = await this.rev();
      // a log set up anew starts counting again: then everything is news
      const from = since > rev ? 0 : since;
      const news = from === rev ? [] : (await this.saved()).filter((s) => s.rev > from);
      return json(200, { rev, meals: news.map((s) => s.meal) });
    }
    if (req.method === 'PUT' && kind === 'meals' && MEAL_ID.test(id ?? '')) {
      const meal = checkMeal(parse(text));
      if (typeof meal === 'string' || meal.id !== id) return json(400, { error: typeof meal === 'string' ? meal : 'wrong id' });
      const have = await this.store.get<Saved>(`m:${id}`);
      if (!have || meal.updatedAt > have.meal.updatedAt) await this.save(meal);
      return json(200, { ok: true });
    }
    if (req.method === 'PUT' && kind === 'settings' && !id) {
      const b = parse(text);
      if (!b) return json(400, { error: 'not settings' });
      const s: Settings = {};
      if (typeof b.kcal === 'number') s.kcal = b.kcal;
      if (typeof b.protein === 'number') s.protein = b.protein;
      if (typeof b.burned === 'object' && b.burned !== null)
        s.burned = Object.fromEntries(Object.entries(b.burned).filter(([d, n]) => isDate(d) && typeof n === 'number' && n > 0).slice(0, 14));
      if (typeof b.notes === 'string') s.notes = b.notes.slice(0, 400);
      if (typeof b.timeZone === 'string' && validZone(b.timeZone)) s.timeZone = b.timeZone;
      await this.store.put({ settings: s });
      return json(200, { ok: true });
    }
    return json(404, { error: 'not found' });
  }

  private notes = async () => (await this.store.get<Settings>('settings'))?.notes;
  private rev = async () => (await this.store.get<number>('rev')) ?? 0;
  private saved = async () => [...(await this.store.list<Saved>({ prefix: 'm:' })).values()];
  private async save(meal: Meal) {
    const rev = (await this.rev()) + 1;
    await this.store.put({ rev, [`m:${meal.id}`]: { rev, meal } });
  }
  private async today(): Promise<string> {
    const { timeZone = 'UTC' } = (await this.store.get<Settings>('settings')) ?? {};
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }

  private async mcp(text: string): Promise<Response> {
    const msg = parse(text);
    if (!msg || typeof msg.method !== 'string')
      return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one JSON-RPC request.' } });
    if (msg.id === undefined || msg.id === null) return new Response(null, { status: 202 });
    const result = (r: unknown) => json(200, { jsonrpc: '2.0', id: msg.id, result: r });
    const params = (msg.params ?? {}) as Record<string, unknown>;
    switch (msg.method) {
      case 'initialize':
        return result({
          protocolVersion: PROTOCOLS.includes(params.protocolVersion as string) ? params.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'strength-food', title: 'Strength food log', version: '1.0.0' },
          instructions: withNotes(INSTRUCTIONS, await this.notes()),
        });
      case 'ping':
        return result({});
      case 'tools/list':
      {
        const notes = await this.notes();
        return result({ tools: TOOLS.map((t) => (t.name === 'save_meal' ? { ...t, description: withNotes(t.description, notes) } : t)) });
      }
      case 'tools/call': {
        const args = typeof params.arguments === 'object' && params.arguments !== null ? params.arguments : {};
        const answer = await this.call(String(params.name), args as Record<string, unknown>);
        return result({ content: [{ type: 'text', text: answer.text }], ...(answer.error ? { isError: true } : {}) });
      }
      default:
        return json(200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Unknown method ${msg.method}` } });
    }
  }

  private async call(name: string, a: Record<string, unknown>): Promise<{ text: string; error?: boolean }> {
    const fail = (text: string) => ({ text, error: true });
    const today = await this.today();
    if (a.date !== undefined && !isDate(a.date)) return fail('The date must be a real day, as YYYY-MM-DD.');
    if (name === 'get_day') return { text: await this.day((a.date as string) ?? today, true) };

    const items = Array.isArray(a.items)
      ? a.items.map((i) => ({ ...i, protein: i?.protein_g, b12: i?.b12_ug, iron: i?.iron_mg, calcium: i?.calcium_mg, zinc: i?.zinc_mg }))
      : a.items;

    if (name === 'save_meal') {
      const meal = checkMeal({ id: crypto.randomUUID(), date: a.date ?? today, time: a.time, name: a.name, items, updatedAt: Date.now() });
      if (typeof meal === 'string') return fail(`Not saved. ${meal}`);
      // the same call again after its answer got lost
      const content = (m: Meal) => JSON.stringify([m.date, m.name, m.items]);
      const twin = (await this.saved()).find(
        ({ meal: m }) => !m.deleted && meal.updatedAt - m.updatedAt < 120_000 && content(m) === content(meal),
      );
      if (!twin) await this.save(meal);
      return { text: `Saved "${meal.name}" (id ${twin?.meal.id ?? meal.id}).\n${await this.day(meal.date)}` };
    }

    if (name !== 'update_meal' && name !== 'delete_meal') return fail(`There is no tool called ${name}.`);
    const have = typeof a.id === 'string' && MEAL_ID.test(a.id) ? await this.store.get<Saved>(`m:${a.id}`) : undefined;
    if (!have || have.meal.deleted) return fail('There is no meal with that id. Use get_day to see the meals and their ids.');
    const updatedAt = Math.max(Date.now(), have.meal.updatedAt + 1);
    const changes = Object.fromEntries(Object.entries({ name: a.name, date: a.date, time: a.time, items }).filter(([, v]) => v !== undefined));
    const meal = checkMeal({ ...have.meal, ...(name === 'delete_meal' ? { deleted: true } : changes), updatedAt });
    if (typeof meal === 'string') return fail(`Not changed. ${meal}`);
    await this.save(meal);
    return { text: `${name === 'delete_meal' ? 'Deleted' : 'Corrected'} "${meal.name || have.meal.name}".\n${await this.day(meal.date)}` };
  }

  private async day(date: string, list = false): Promise<string> {
    const meals = (await this.saved()).map((s) => s.meal).filter((m) => !m.deleted && m.date === date);
    const goal = (await this.store.get<Settings>('settings')) ?? {};
    const t = dayTotals(meals, date);
    const burned = goal.burned?.[date] ?? 0;
    const left = (have: number, want: number | undefined, unit: string) =>
      want === undefined ? '' : have <= want ? `, ${round(want - have)} ${unit} left of ${want}` : `, ${round(have - want)} ${unit} over ${want}`;
    const lines = [
      `Total for ${date}: ${round(t.kcal)} kcal${left(t.kcal, goal.kcal && goal.kcal + burned, 'kcal')}${goal.kcal && burned ? ` (${goal.kcal} plus ${burned} burned by moving)` : ''}; protein ${round(t.protein)} g${left(t.protein, goal.protein, 'g')}.`,
    ];
    if (list) {
      if (!meals.length) lines.push('No meals saved.');
      for (const m of meals.sort((x, y) => (x.time ?? '').localeCompare(y.time ?? '')))
        lines.push(
          `- ${m.name}${m.time ? ` at ${m.time}` : ''} (id ${m.id}): ` +
            m.items
              .map((i) => `${i.name}, ${i.amount}: ${i.kcal} kcal, protein ${i.protein} g, B12 ${i.b12} µg, iron ${i.iron} mg, calcium ${i.calcium} mg, zinc ${i.zinc} mg`)
              .join('; '),
        );
    }
    return lines.join('\n');
  }
}

function validZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}
