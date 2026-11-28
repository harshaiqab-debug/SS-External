import { render, screen, within, cleanup } from '@testing-library/react';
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

function renderApp(state?: AppState) {
  if (state) saveState(state, mem);
  return render(<App storage={mem} now={() => TODAY} />);
}

const user = userEvent.setup();
const start = () => screen.getByRole('button', { name: /^start workout$/i });

async function completeWorkout() {
  await user.click(start());
  for (let i = 0; i < 20 && !screen.queryByRole('button', { name: /save workout/i }); i++)
    await user.click(screen.getByRole('button', { name: /^skip/i }));
}

test('home shows today workout and a single Start', () => {
  renderApp();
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
  for (let i = 0; i < 20 && !screen.queryByRole('button', { name: /save workout/i }); i++)
    await user.click(screen.getByRole('button', { name: /^skip/i }));
  const row = screen.getByRole('group', { name: /incline push-up/i });
  await user.click(within(row).getByRole('radio', { name: /too easy/i }));
  await user.click(screen.getByRole('button', { name: /save workout/i }));
  expect(loadState(mem).progress['push-horizontal'].stepIndex).toBe(1);
  expect(loadState(mem).introsSeen['incline-push-up']).toBe(1);
});

test("home shows done state after today's session", () => {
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

test('history lists completed sessions', async () => {
  renderApp(stateWithCompleted('2026-11-01', 'legs'));
  await user.click(screen.getByRole('button', { name: /history/i }));
  expect(screen.getByText(/leg day/i)).toBeInTheDocument();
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
