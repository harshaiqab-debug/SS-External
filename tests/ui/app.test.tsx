import { render, screen, within, cleanup, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import { defaultState, loadState, saveState } from '../../src/storage/store';
import type { AppState, DayType } from '../../src/domain/types';

const TODAY = new Date(2026, 10, 28, 9, 0); // 2026-11-28 local
const today = '2026-11-28';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null, removeItem: (k) => void m.delete(k), setItem: (k, v) => void m.set(k, String(v)),
  };
}

let mem: Storage;
beforeEach(() => { mem = memStorage(); });

const stateWithCompleted = (date: string, dayType: DayType): AppState => ({
  ...defaultState(),
  history: [{ id: 'x', date, startedAt: 1, dayType, completed: true, exercises: [] }],
});

let clock = TODAY;
beforeEach(() => { clock = TODAY; });

function renderApp(state?: AppState) {
  if (state) saveState(state, mem);
  return render(<App storage={mem} now={() => clock} />);
}

const user = userEvent.setup();
const goTo = (tab: string) => user.click(screen.getByRole('button', { name: tab }));
const start = () => screen.getByRole('button', { name: /^start workout$/i });

/** Skip through to the Done screen, declining the "5 more minutes" offer. */
async function skipToEnd() {
  for (let i = 0; i < 40 && !screen.queryByRole('button', { name: /save workout/i }); i++) {
    const finish = screen.queryByRole('button', { name: /^finish$/i });
    await user.click(finish ?? screen.getByRole('button', { name: /^skip/i }));
  }
}

async function completeWorkout() {
  await user.click(start());
  await skipToEnd();
}

test('opens on the Dashboard, with today’s workout one tap away', async () => {
  renderApp();
  expect(screen.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  const card = screen.getByRole('region', { name: /today.s workout/i });
  expect(card).toHaveTextContent(/push day/i);
  await user.click(within(card).getByRole('button', { name: /start workout/i }));
  expect(screen.getByRole('heading', { name: /warm-up/i })).toBeInTheDocument();
});

test('every section is one tap from every other, at its top; a workout hides the bar', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  renderApp();
  const sections = { Food: /kcal/i, Settings: /^settings$/i, Workout: /push day/i, Dashboard: /workouts/i };
  for (const [tab, title] of Object.entries(sections)) {
    scrollTo.mockClear();
    await goTo(tab);
    expect(screen.getByRole('button', { name: tab })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  }
  await goTo('Food');
  await user.click(screen.getByRole('button', { name: 'Food setup' }));
  await goTo('Food');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/kcal/i);
  await goTo('Dashboard');
  await user.click(start());
  expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
  scrollTo.mockRestore();
});

test('the Workout section shows today workout and a single Start', async () => {
  renderApp();
  await goTo('Workout');
  expect(screen.getByRole('heading', { level: 1, name: /push day/i })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /start/i })).toHaveLength(1);
  expect(screen.getByText(/incline push-up/i)).toBeInTheDocument();
});

test('starting shows the warm-up', async () => {
  renderApp();
  await user.click(start());
  expect(screen.getByRole('heading', { name: /warm-up/i })).toBeInTheDocument();
});

test('full session saves log and advances rotation', async () => {
  renderApp();
  await completeWorkout();
  await user.click(screen.getByRole('button', { name: /save workout/i }));
  expect(screen.getByText(/done for today/i)).toBeInTheDocument();
  expect(screen.getByText(/tomorrow: pull day/i)).toBeInTheDocument();
  const saved = loadState(mem);
  expect(saved.history).toHaveLength(1);
  expect(saved.history[0]).toMatchObject({ completed: true, date: today, dayType: 'push' });
});

test('feedback on the done screen changes progression', async () => {
  renderApp();
  await user.click(start());
  await user.click(screen.getByRole('button', { name: /skip warm-up/i }));
  // first exercise intro is shown for a new user
  await user.click(screen.getByRole('button', { name: /start exercise/i }));
  await user.click(screen.getByRole('button', { name: /set done/i }));
  await user.click(screen.getByRole('button', { name: /skip rest/i }));
  await user.click(screen.getByRole('button', { name: /set done/i }));
  await skipToEnd();
  const row = screen.getByRole('group', { name: /incline push-up/i });
  await user.click(within(row).getByRole('radio', { name: /too easy/i }));
  await user.click(screen.getByRole('button', { name: /save workout/i }));
  expect(loadState(mem).progress['push-up'].stepIndex).toBe(2);
  expect(loadState(mem).introsSeen['incline-push-up']).toBe(1);
});

test("the Dashboard shows done state after today's session", () => {
  renderApp(stateWithCompleted(today, 'push'));
  expect(screen.queryByRole('button', { name: /start/i })).toBeNull();
  expect(screen.getByText(/tomorrow: pull day/i)).toBeInTheDocument();
});

test('unfinished workout is not saved', async () => {
  const { unmount } = renderApp();
  await user.click(start());
  unmount();
  cleanup();
  renderApp();
  await goTo('Workout');
  expect(loadState(mem).history).toHaveLength(0);
  expect(screen.getByRole('heading', { level: 1, name: /push day/i })).toBeInTheDocument();
});

test('after a long gap the workout is one step easier, once', () => {
  const s = { ...stateWithCompleted('2026-11-01', 'core'), progress: { 'push-horizontal': { stepIndex: 3, cleanStreak: 1 } } };
  const first = renderApp(s);
  expect(loadState(mem).progress['push-horizontal'].stepIndex).toBe(2);
  first.unmount();
  renderApp();
  expect(loadState(mem).progress['push-horizontal'].stepIndex).toBe(2);
});

test('import error keeps existing data', async () => {
  renderApp(stateWithCompleted('2026-11-01', 'push'));
  await user.click(screen.getByRole('button', { name: /settings/i }));
  await user.upload(screen.getByLabelText(/import backup/i), new File(['{}'], 'backup.json', { type: 'application/json' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t import/i);
  expect(loadState(mem).history).toHaveLength(1);
});

test('dashboard lists completed sessions', async () => {
  renderApp(stateWithCompleted('2026-11-01', 'legs'));
  await user.click(screen.getByRole('button', { name: /dashboard/i }));
  await user.click(screen.getByRole('button', { name: /^month$/i }));
  expect(screen.getByRole('list', { name: /workouts/i })).toHaveTextContent(/leg day/i);
});

test('intro explains the move; "How to do it" opens the steps during a set', async () => {
  renderApp();
  await user.click(start());
  await user.click(screen.getByRole('button', { name: /skip warm-up/i }));
  expect(screen.getByText(/^works:/i)).toBeInTheDocument();
  expect(screen.getByText(/^avoid:/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /start exercise/i }));
  const how = screen.getByText(/how to do it/i);
  await user.click(how);
  expect(how.closest('details')).toHaveAttribute('open');
  expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
});


test('finishing logs the session even if Save is never tapped', async () => {
  const { unmount } = renderApp();
  await completeWorkout();
  unmount();
  expect(loadState(mem).history).toHaveLength(1);
  expect(loadState(mem).history[0]).toMatchObject({ completed: true, dayType: 'push' });
});

test('a new day shows a new workout when the app comes back to the foreground', async () => {
  renderApp(stateWithCompleted(today, 'push'));
  await goTo('Workout');
  expect(screen.queryByRole('button', { name: /start workout/i })).toBeNull();
  clock = new Date(2026, 10, 29, 8, 0);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(screen.getByRole('heading', { level: 1, name: /pull day/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /start workout/i })).toBeInTheDocument();
});

test('a session that crosses midnight is logged on the day it started', async () => {
  clock = new Date(2026, 10, 28, 23, 58);
  renderApp();
  await user.click(start());
  clock = new Date(2026, 10, 29, 0, 6);
  await skipToEnd();
  await user.click(screen.getByRole('button', { name: /save workout/i }));
  expect(loadState(mem).history[0].date).toBe('2026-11-28');
});

test('ending a workout before the wake lock arrives still releases it', async () => {
  let resolve!: (v: { release: () => Promise<void> }) => void;
  const release = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, wakeLock: { request: () => new Promise((r) => (resolve = r)) } });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  renderApp();
  await user.click(start());
  await user.click(screen.getByRole('button', { name: /end workout/i }));
  await act(async () => { resolve({ release }); });
  expect(release).toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a crash shows a recovery screen instead of a blank page', async () => {
  const { ErrorBoundary } = await import('../../src/ui/ErrorBoundary');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Boom = () => { throw new Error('boom'); };
  render(<ErrorBoundary><Boom /></ErrorBoundary>);
  expect(screen.getByRole('alert')).toHaveTextContent(/something went wrong/i);
  vi.restoreAllMocks();
});

test('body weight setting saves valid values only', async () => {
  renderApp();
  await user.click(screen.getByRole('button', { name: /settings/i }));
  const input = screen.getByLabelText(/body weight/i);
  await user.clear(input);
  await user.type(input, '300');
  expect(loadState(mem).settings.weightKg).toBeUndefined();
  await user.tab();
  expect(loadState(mem).settings.weightKg).toBeUndefined();
  expect(screen.getByRole('alert')).toHaveTextContent(/30 and 250/);
  await user.clear(input);
  await user.type(input, '82');
  await user.tab();
  expect(loadState(mem).settings.weightKg).toBe(82);
  await user.clear(input);
  await user.tab();
  expect(loadState(mem).settings.weightKg).toBeUndefined();
});


test('after the last set the app offers 5 more minutes', async () => {
  renderApp(stateWithCompleted('2026-11-27', 'push'));
  await user.click(start());
  for (let i = 0; i < 20 && !screen.queryByText(/got 5 more minutes/i); i++)
    await user.click(screen.getByRole('button', { name: /^skip/i }));
  expect(screen.getByText(/got 5 more minutes/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /keep going/i }));
  // rest first, then the added alternate exercise
  await user.click(screen.getByRole('button', { name: /skip rest/i }));
  expect(screen.getByRole('heading', { name: /hammer curl/i })).toBeInTheDocument();
});

test('finish on the offer goes to the done screen', async () => {
  renderApp();
  await user.click(start());
  for (let i = 0; i < 20 && !screen.queryByText(/got 5 more minutes/i); i++)
    await user.click(screen.getByRole('button', { name: /^skip/i }));
  await user.click(screen.getByRole('button', { name: /^finish$/i }));
  expect(screen.getByRole('button', { name: /save workout/i })).toBeInTheDocument();
});

test('finishing stores duration, kcal and extended', async () => {
  renderApp();
  await user.click(start());
  clock = new Date(2026, 10, 28, 9, 12);
  await skipToEnd();
  const log = loadState(mem).history[0];
  expect(log).toMatchObject({ durationSeconds: 720, kcal: 53, extended: false });
});

test('done screen shows minutes, calories and sets', async () => {
  renderApp();
  await user.click(start());
  clock = new Date(2026, 10, 28, 9, 12);
  await skipToEnd();
  expect(screen.getByText('12')).toBeInTheDocument();
  expect(screen.getByText(/≈ 53/)).toBeInTheDocument();
  expect(screen.getByText(/^sets?$/i)).toBeInTheDocument();
});

test('moved up shows the next level', async () => {
  renderApp({ ...defaultState(), progress: { 'push-up': { stepIndex: 2, cleanStreak: 1 } }, introsSeen: { 'incline-push-up': 3 } });
  await user.click(start());
  await user.click(screen.getByRole('button', { name: /skip warm-up/i }));
  await user.click(screen.getByRole('button', { name: /set done/i }));
  await user.click(screen.getByRole('button', { name: /skip rest/i }));
  await user.click(screen.getByRole('button', { name: /set done/i }));
  await skipToEnd();
  const moved = screen.getByRole('region', { name: /moved up/i });
  expect(within(moved).getByText(/incline push-up/i)).toBeInTheDocument();
  expect(within(moved).getByText(/10 reps/i)).toBeInTheDocument();
});

test('Workout +5 min toggle lengthens the plan', async () => {
  renderApp();
  await goTo('Workout');
  const before = screen.getAllByRole('listitem').length;
  const toggle = screen.getByRole('button', { name: /\+5 min/i });
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getAllByRole('listitem').length).toBeGreaterThan(before);
});

test('no 5-more-minutes offer when already extended on Workout', async () => {
  renderApp();
  await goTo('Workout');
  await user.click(screen.getByRole('button', { name: /\+5 min/i }));
  await user.click(start());
  for (let i = 0; i < 40 && !screen.queryByRole('button', { name: /save workout/i }); i++) {
    expect(screen.queryByText(/got 5 more minutes/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: /^skip/i }));
  }
  expect(screen.getByRole('button', { name: /save workout/i })).toBeInTheDocument();
  expect(loadState(mem).history[0].extended).toBe(true);
});


async function skipToOffer() {
  for (let i = 0; i < 20 && !screen.queryByText(/got 5 more minutes/i); i++)
    await user.click(screen.getByRole('button', { name: /^skip/i }));
}

test('the workout is saved while the 5-more-minutes offer is showing', async () => {
  const { unmount } = renderApp();
  await user.click(start());
  await skipToOffer();
  unmount();
  expect(loadState(mem).history).toHaveLength(1);
  expect(loadState(mem).history[0].completed).toBe(true);
});

test('time spent on the offer does not count as workout time', async () => {
  renderApp();
  await user.click(start());
  clock = new Date(2026, 10, 28, 9, 12);
  await skipToOffer();
  clock = new Date(2026, 10, 28, 9, 52);
  await user.click(screen.getByRole('button', { name: /^finish$/i }));
  expect(loadState(mem).history[0].durationSeconds).toBe(720);
});

test('keep going updates the same workout and shows intros for new moves', async () => {
  renderApp(stateWithCompleted('2026-11-27', 'push'));
  await user.click(start());
  await skipToOffer();
  await user.click(screen.getByRole('button', { name: /keep going/i }));
  await user.click(screen.getByRole('button', { name: /skip rest/i }));
  expect(screen.getByRole('button', { name: /start exercise/i })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /hammer curl/i })).toBeInTheDocument();
  await skipToEnd();
  const h = loadState(mem).history;
  expect(h).toHaveLength(2);
  expect(h[1].extended).toBe(true);
  expect(loadState(mem).introsSeen['hammer-curl']).toBe(1);
});

test('extended plan renders without duplicate React keys', async () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  renderApp({ ...defaultState(), history: Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, startedAt: i, dayType: (['push', 'pull', 'legs', 'core'] as const)[i % 4], completed: true, exercises: [] })) });
  await goTo('Workout');
  await user.click(screen.getByRole('button', { name: /\+5 min/i }));
  expect(err.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
  err.mockRestore();
});

test('done screen exports the workout to Garmin as a .fit file', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });
  renderApp();
  await completeWorkout();
  await user.click(screen.getByRole('button', { name: /export to garmin/i }));
  expect(share).toHaveBeenCalled();
  expect((share.mock.calls[0][0].files[0] as File).name).toBe('strength-2026-11-28-push.fit');
  expect(await screen.findByRole('status')).toHaveTextContent(/garmin file ready/i);
  vi.unstubAllGlobals();
});

test('export button is disabled while the share sheet is open', async () => {
  let resolve!: () => void;
  const share = vi.fn(() => new Promise<void>((r) => (resolve = r)));
  vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true });
  renderApp();
  await completeWorkout();
  const btn = screen.getByRole('button', { name: /export to garmin/i });
  await user.click(btn);
  expect(btn).toBeDisabled();
  await user.click(btn);
  expect(share).toHaveBeenCalledTimes(1);
  await act(async () => resolve());
  expect(btn).toBeEnabled();
  vi.unstubAllGlobals();
});

test('a new version shows an update banner on the Dashboard that applies it', async () => {
  const { pwaMock } = await import('../mocks/pwa-register');
  renderApp();
  expect(screen.queryByText(/new version/i)).toBeNull();
  act(() => pwaMock.opts?.onNeedRefresh?.());
  expect(screen.getByText(/new version/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /update now/i }));
  expect(pwaMock.updateSW).toHaveBeenCalledWith(true);
});

test('the update banner never appears during a workout', async () => {
  const { pwaMock } = await import('../mocks/pwa-register');
  renderApp();
  await user.click(start());
  act(() => pwaMock.opts?.onNeedRefresh?.());
  expect(screen.queryByText(/new version/i)).toBeNull();
});

test('Workout shows a picture for each exercise and the muscles worked today', async () => {
  renderApp();
  await goTo('Workout');
  const cards = within(screen.getByRole('list', { name: /today.s exercises/i })).getAllByRole('listitem');
  expect(cards.length).toBeGreaterThanOrEqual(4);
  cards.forEach((c) => expect(c.querySelector('svg')).not.toBeNull());
  expect(screen.getByRole('img', { name: /chest/i })).toBeInTheDocument();
});

test('a new move shows start and finish pictures and its muscles', async () => {
  renderApp();
  await user.click(start());
  await user.click(screen.getByRole('button', { name: /skip warm-up/i }));
  expect(screen.getByText('Start')).toBeInTheDocument();
  expect(screen.getByText('Finish')).toBeInTheDocument();
  expect(screen.getByRole('img', { name: /muscles worked.*chest/i })).toBeInTheDocument();
});

test('after today’s session the next workout can be seen and opened early', async () => {
  renderApp(stateWithCompleted(today, 'push'));
  await goTo('Workout');
  const cards = within(screen.getByRole('list', { name: /tomorrow.s exercises/i })).getAllByRole('listitem');
  expect(cards.length).toBeGreaterThanOrEqual(4);
  await user.click(screen.getByRole('button', { name: /do it now/i }));
  expect(screen.getByRole('heading', { name: /warm-up/i })).toBeInTheDocument();
});

test('looking at an extra workout and ending it saves nothing', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  renderApp(stateWithCompleted(today, 'push'));
  await goTo('Workout');
  await user.click(screen.getByRole('button', { name: /do it now/i }));
  await user.click(screen.getByRole('button', { name: /end workout/i }));
  expect(loadState(mem).history).toHaveLength(1);
  expect(screen.getByText(/done for today/i)).toBeInTheDocument();
  vi.restoreAllMocks();
});

test('finishing an extra workout logs it as a second one today', async () => {
  renderApp(stateWithCompleted(today, 'push'));
  await goTo('Workout');
  await user.click(screen.getByRole('button', { name: /do it now/i }));
  await skipToEnd();
  await user.click(screen.getByRole('button', { name: /save workout/i }));
  expect(loadState(mem).history.map((h) => [h.date, h.dayType])).toEqual([[today, 'push'], [today, 'pull']]);
  expect(screen.getByText(/tomorrow: leg day/i)).toBeInTheDocument();
});

test('with Garmin connected, a finished workout is sent by itself and shows its status', async () => {
  const sent: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') sent.push(url);
    if (url.includes('/state')) return { ok: false, status: 404 }; // keeping devices the same: see devices.test.tsx
    return { ok: true, status: 200, json: async () => ({ status: {} }) };
  }));
  try {
    renderApp();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    await user.type(screen.getByLabelText(/setup code/i), 'nonsense');
    await user.click(screen.getByRole('button', { name: /^connect$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/full setup code/i);
    await user.clear(screen.getByLabelText(/setup code/i));
    await user.type(screen.getByLabelText(/setup code/i), `https://inbox.example.workers.dev/#${'a'.repeat(48)}`);
    await user.click(screen.getByRole('button', { name: /^connect$/i }));
    expect(screen.getByRole('button', { name: /^disconnect$/i })).toBeInTheDocument();
    await goTo('Dashboard');
    await user.click(start());
    await user.click(screen.getByRole('button', { name: /skip warm-up/i }));
    await user.click(screen.getByRole('button', { name: /start exercise/i }));
    await user.click(screen.getByRole('button', { name: /set done/i }));
    expect(sent).toHaveLength(0);
    await skipToEnd();
    expect(await screen.findByText(/going to garmin\. waiting for your mac/i)).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(loadState(mem))).not.toContain('workers.dev'); // the code stays out of backups
  } finally {
    vi.unstubAllGlobals();
  }
});
