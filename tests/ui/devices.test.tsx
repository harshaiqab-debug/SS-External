import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import worker, { type Env } from '../../garmin-sync/inbox/worker';
import { GARMIN_KEY_STORAGE, loadLink } from '../../src/platform/garminSync';
import { defaultState, loadState, saveState } from '../../src/storage/store';
import type { AppState } from '../../src/domain/types';
import { App } from '../../src/ui/App';

const CODE = 'a'.repeat(48);
const URL_ = 'https://strength-inbox.example.workers.dev';
const NOW = new Date(2027, 0, 2, 12);
const at = NOW.getTime() - 3600_000;
const data: AppState = {
  ...defaultState(),
  history: [{ id: 'w1', date: '2027-01-02', startedAt: at, dayType: 'push', completed: true, durationSeconds: 600, exercises: [{ ladderId: 'push-horizontal', stepIndex: 1, setsDone: 2 }] }],
  weights: [{ date: '2027-01-02', kg: 71.5 }],
};

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)),
  };
}
const kv = new Map<string, string>();
const calls: string[] = [];
let old = false;
beforeEach(() => {
  kv.clear(); calls.length = 0; old = false;
  const env: Env = {
    CODE,
    INBOX: {
      get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k),
      list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
    },
  };
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`);
    return old && url.includes('/state') ? Promise.resolve(new Response('{}', { status: 404 })) : worker.fetch(new Request(url, init), env);
  });
});
afterEach(() => vi.unstubAllGlobals());

const user = userEvent.setup();
const open = (mem: Storage) => render(<App storage={mem} now={() => NOW} />);
const settings = () => user.click(screen.getByRole('button', { name: 'Settings' }));
const connectedPhone = () => {
  const mem = memStorage();
  saveState(data, mem);
  mem.setItem(GARMIN_KEY_STORAGE, JSON.stringify({ url: URL_, code: CODE, since: at - 1, items: {} }));
  return mem;
};

test('pasting the code on an empty Mac brings the data, and the workout goes to Garmin once', async () => {
  const phone = connectedPhone();
  open(phone);
  await waitFor(() => expect(loadLink(phone)?.items.w1?.state).toBe('sent'));
  await waitFor(() => expect(kv.has('state')).toBe(true));
  cleanup();

  const mac = memStorage();
  open(mac);
  await settings();
  calls.length = 0;
  await user.type(screen.getByLabelText(/setup code/i), `${URL_}/#${CODE}`);
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  await screen.findByText(/up to date/i);
  await waitFor(() => expect(loadState(mac).history).toEqual(data.history));
  expect(loadState(mac).weights).toEqual(data.weights);
  expect(loadLink(mac)?.items.w1?.state).toBe('sent');
  expect(calls.filter((c) => c.startsWith('PUT'))).toEqual([]);
});

test('an inbox from before this: the app says so, and Garmin keeps working', async () => {
  old = true;
  const phone = connectedPhone();
  open(phone);
  await waitFor(() => expect(loadLink(phone)?.items.w1?.state).toBe('sent'));
  await settings();
  expect(screen.getByText(/needs an update/i)).toBeInTheDocument();
  expect(loadState(phone).history).toEqual(data.history);
});

test('turned off, nothing is stored in the inbox', async () => {
  const phone = connectedPhone();
  phone.setItem(GARMIN_KEY_STORAGE, JSON.stringify({ ...loadLink(phone), alone: true }));
  open(phone);
  await waitFor(() => expect(loadLink(phone)?.items.w1?.state).toBe('sent'));
  await settings();
  expect(screen.getByRole('checkbox', { name: /same data/i })).not.toBeChecked();
  expect(calls.some((c) => c.includes('/state'))).toBe(false);
  await user.click(screen.getByRole('checkbox', { name: /same data/i }));
  await waitFor(() => expect(kv.has('state')).toBe(true));
});
