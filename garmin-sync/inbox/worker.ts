/**
 * Private inbox between the strength app and the helper on the Mac (Cloudflare Worker + KV).
 * It holds finished workouts until the helper has put them into Garmin, and what the watch
 * counted per day (calories, sleep, heart rate) on its way to the app. It never sees a Garmin login.
 */
export interface Kv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(opts: { prefix: string }): Promise<{ keys: { name: string }[] }>;
}
interface Store {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}
export interface Env {
  INBOX: Kv;
  /** what must arrive within seconds: KV can serve a value that is a minute old */
  LIVE: { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } };
  /** shared secret, set with `wrangler secret put CODE` */
  CODE?: string;
}

const APP_ORIGIN = 'https://harshaiqab-debug.github.io';
const KEEP_SECONDS = 60 * 24 * 3600;
const MAX_BYTES = 20_000;
const STATES = ['waiting', 'done', 'failed'];
const ID = /^[A-Za-z0-9.-]{1,64}$/;

async function sameSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

function parse(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'access-control-allow-origin': APP_ORIGIN,
      'access-control-allow-methods': 'GET, PUT',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-max-age': '86400',
    },
  });

/** The days, and when the app last asked for them: that tells the Mac that someone is looking. */
export class Live {
  private store: Store;
  constructor(ctx: { storage: Store }) {
    this.store = ctx.storage;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.method === 'PUT') {
      await this.store.put('days', await req.json());
      return Response.json({ ok: true });
    }
    if (new URL(req.url).pathname === '/wanted') {
      const at = await this.store.get<number>('wanted');
      // how long ago, so that the two clocks needn't agree
      return Response.json({ ago: at === undefined ? null : Date.now() - at });
    }
    await this.store.put('wanted', Date.now());
    return Response.json({ days: (await this.store.get('days')) ?? null });
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return reply(200, {});
    const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    if (!env.CODE || !(await sameSecret(given, env.CODE))) return reply(401, { error: 'wrong code' });

    const url = new URL(req.url);
    const [, kind, id, extra] = url.pathname.split('/');
    if (extra !== undefined) return reply(404, { error: 'not found' });

    if (req.method === 'GET' && kind === 'workouts' && !id) {
      const { keys } = await env.INBOX.list({ prefix: 'w:' });
      const bodies = await Promise.all(keys.map((k) => env.INBOX.get(k.name)));
      return reply(200, { workouts: bodies.filter((b): b is string => b !== null).map((b) => JSON.parse(b)) });
    }
    if (req.method === 'GET' && kind === 'status' && !id) {
      const ids = (url.searchParams.get('ids') ?? '').split(',').filter((x) => ID.test(x)).slice(0, 40);
      const found = await Promise.all(ids.map(async (x) => [x, await env.INBOX.get(`s:${x}`)] as const));
      return reply(200, { status: Object.fromEntries(found.filter(([, s]) => s).map(([x, s]) => [x, JSON.parse(s!)])) });
    }
    const live = (method: string, path: string, body?: unknown) =>
      env.LIVE.get(env.LIVE.idFromName('live')).fetch(new Request(`https://live/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }));
    if (req.method === 'GET' && kind === 'wanted' && !id) return reply(200, await (await live('GET', 'wanted')).json());
    // calories burned per day, and health numbers: all days in one entry, so that reading and writing stay cheap
    if ((kind === 'days' || kind === 'health') && !id) {
      if (req.method === 'GET' && kind === 'days') {
        const { days } = (await (await live('GET', 'days')).json()) as { days: unknown };
        if (days) return reply(200, { days });
        // sent before LIVE existed
      }
      if (req.method === 'GET') return reply(200, JSON.parse((await env.INBOX.get(kind)) ?? `{"${kind}":{}}`));
      if (req.method === 'PUT') {
        const text = await req.text();
        if (text.length > MAX_BYTES) return reply(413, { error: 'too big' });
        const values = parse(text)?.[kind];
        if (typeof values !== 'object' || values === null || Array.isArray(values)) return reply(400, { error: `not ${kind}` });
        if (kind === 'days') await live('PUT', 'days', values);
        else await env.INBOX.put(kind, JSON.stringify({ [kind]: values }), { expirationTtl: KEEP_SECONDS });
        return reply(200, { ok: true });
      }
    }
    if (req.method === 'PUT' && ID.test(id ?? '') && (kind === 'workouts' || kind === 'status')) {
      const text = await req.text();
      if (text.length > MAX_BYTES) return reply(413, { error: 'too big' });
      const body = parse(text);
      if (kind === 'workouts') {
        if (!body || body.id !== id || typeof body.startedAt !== 'number' || !Array.isArray(body.sets))
          return reply(400, { error: 'not a workout' });
        // sent again after its answer got lost: it is already in Garmin
        const status = await env.INBOX.get(`s:${id}`);
        if (status && JSON.parse(status).state === 'done') return reply(200, { ok: true });
        await env.INBOX.put(`w:${id}`, text, { expirationTtl: KEEP_SECONDS });
        return reply(200, { ok: true });
      }
      if (!body || !STATES.includes(body.state as string)) return reply(400, { error: 'not a status' });
      const note = typeof body.note === 'string' ? body.note.slice(0, 40) : undefined;
      await env.INBOX.put(`s:${id}`, JSON.stringify({ state: body.state, note }), { expirationTtl: KEEP_SECONDS });
      if (body.state !== 'waiting') await env.INBOX.delete(`w:${id}`);
      return reply(200, { ok: true });
    }
    return reply(404, { error: 'not found' });
  },
};
