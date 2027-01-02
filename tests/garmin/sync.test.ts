import worker, { Live, type Env } from '../../garmin-sync/inbox/worker';
import { hasPending, parseSetupCode, readWatchDays, readWatchHealth, syncOnce, syncText, type GarminLink } from '../../src/platform/garminSync';
import type { SessionLog } from '../../src/domain/types';

const CODE = 'a'.repeat(48);
const URL_ = 'https://strength-inbox.example.workers.dev';
const log = (id: string, startedAt = 1000): SessionLog => ({
  id, date: '2026-12-31', startedAt, dayType: 'push', completed: true, durationSeconds: 600,
  exercises: [{ ladderId: 'push-horizontal', stepIndex: 3, setsDone: 2 }],
});
const link = (over: Partial<GarminLink> = {}): GarminLink => ({ url: URL_, code: CODE, since: 500, items: {}, ...over });

function inbox() {
  const m = new Map<string, string>();
  const s = new Map<string, unknown>();
  const live = new Live({ storage: { get: async <T,>(k: string) => s.get(k) as T | undefined, put: async (k, v) => void s.set(k, v) } });
  const env: Env = {
    CODE,
    LIVE: { idFromName: (name) => name, get: () => live },
    INBOX: {
      get: async (k) => m.get(k) ?? null,
      put: async (k, v) => void m.set(k, v),
      delete: async (k) => void m.delete(k),
      list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
    },
  };
  const send = ((url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env)) as typeof fetch;
  const mac = (method: string, path: string, body?: unknown, code = CODE) =>
    send(`${URL_}${path}`, { method, headers: { authorization: `Bearer ${code}` }, body: body ? JSON.stringify(body) : undefined });
  return { m, send, mac };
}

test('a workout travels from the app to the Mac and its status comes back', async () => {
  const { m, send, mac } = inbox();
  const history = [log('old', 100), log('new')];
  let l = await syncOnce(link(), history, { fetch: send });
  expect(l.items).toEqual({ new: { state: 'sent' } }); // 'old' is from before the setup
  const { workouts } = (await (await mac('GET', '/workouts')).json()) as { workouts: { id: string; sets: unknown[] }[] };
  expect(workouts.map((w) => [w.id, w.sets.length])).toEqual([['new', 2]]);

  await mac('PUT', '/status/new', { state: 'waiting', note: 'watch' });
  l = await syncOnce(l, history, { fetch: send });
  expect(syncText(l, l.items.new)).toMatch(/watch to sync/);
  expect(hasPending(l, history)).toBe(true);

  await mac('PUT', '/status/new', { state: 'done', note: 'filled' });
  l = await syncOnce(l, history, { fetch: send });
  expect(syncText(l, l.items.new)).toBe('In Garmin');
  expect(hasPending(l, history)).toBe(false);
  expect(m.has('w:new')).toBe(false);

  await syncOnce(link(), history, { fetch: send }); // sent once more after a reinstall
  expect(m.has('w:new')).toBe(false);
});

test('without signal the workout stays queued and goes next time', async () => {
  const { send } = inbox();
  const offline = (() => Promise.reject(new TypeError('offline'))) as typeof fetch;
  let l = await syncOnce(link(), [log('a')], { fetch: offline });
  expect(l.items.a.state).toBe('queued');
  l = await syncOnce(l, [log('a')], { fetch: send });
  expect(l.items.a.state).toBe('sent');
});

test('a wrong code opens nothing and is reported', async () => {
  const { send, mac } = inbox();
  expect((await mac('GET', '/workouts', undefined, 'nope')).status).toBe(401);
  const l = await syncOnce(link({ code: 'b'.repeat(48) }), [log('a')], { fetch: send });
  expect(l.badCode).toBe(true);
  expect(syncText(l, l.items.a)).toMatch(/new setup code/);
});

test('the inbox refuses junk', async () => {
  const { mac } = inbox();
  expect((await mac('PUT', '/workouts/a', { id: 'b' })).status).toBe(400);
  expect((await mac('PUT', '/workouts/a', { id: 'a', startedAt: 1, sets: ['x'.repeat(30_000)] })).status).toBe(413);
  expect((await mac('PUT', '/status/a', { state: 'odd' })).status).toBe(400);
  expect((await mac('DELETE', '/workouts/a')).status).toBe(404);
});

test('setup code', () => {
  expect(parseSetupCode(` ${URL_}/#${CODE}\n`)).toEqual({ url: URL_, code: CODE });
  for (const bad of ['', 'hello', URL_, `http://x.dev/#${CODE}`, `${URL_}/#short`]) expect(parseSetupCode(bad)).toBeNull();
});

test('calories the watch counted reach the app; an inbox without them changes nothing', async () => {
  const { send, mac } = inbox();
  expect(await readWatchDays(link(), send)).toEqual(link());
  await mac('PUT', '/days', { days: { '2026-12-31': { active: 117, until: 5 } } });
  const l = await readWatchDays(link(), send);
  expect(l.days).toEqual({ '2026-12-31': { active: 117, until: 5 } });
  expect(await readWatchDays(l, send)).toBe(l);
  expect((await mac('PUT', '/days', { days: [] })).status).toBe(400);
  expect(await readWatchDays(l, (async () => new Response('{}', { status: 404 })) as typeof fetch)).toBe(l);
});

test('the Mac learns when the app is open; days from before that keep working', async () => {
  const { m, send, mac } = inbox();
  const ago = async () => ((await (await mac('GET', '/wanted')).json()) as { ago: number | null }).ago;
  expect(await ago()).toBeNull();
  m.set('days', JSON.stringify({ days: { '2026-12-31': { active: 1, until: 5 } } }));
  expect((await readWatchDays(link(), send)).days).toEqual({ '2026-12-31': { active: 1, until: 5 } });
  expect(await ago()).toBeLessThan(1000);
  expect((await mac('GET', '/wanted', undefined, 'nope')).status).toBe(401);
});

test('health numbers reach the app; impossible ones are dropped and older ones kept', async () => {
  const { send, mac } = inbox();
  expect(await readWatchHealth(link(), send)).toEqual(link());
  await mac('PUT', '/health', { health: { rest: { '2026-12-31': 50, '2027-01-01': 900, junk: 50 }, odd: { '2026-12-31': 1 } } });
  const l = await readWatchHealth(link({ health: { rest: { '2026-11-01': 55 } } }), send);
  expect(l.health).toEqual({ rest: { '2026-11-01': 55, '2026-12-31': 50 } });
  expect(await readWatchHealth(l, send)).toBe(l);
  expect((await mac('PUT', '/health', { health: 3 })).status).toBe(400);
  expect(await (await mac('GET', '/days')).json()).toEqual({ days: {} });
});
