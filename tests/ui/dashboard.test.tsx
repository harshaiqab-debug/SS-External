import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dashboard } from '../../src/ui/Dashboard';
import type { DayType, SessionLog } from '../../src/domain/types';

const log = (date: string, dayType: DayType, seconds = 600, kcal = 44, exercises: SessionLog['exercises'] = []): SessionLog => ({
  id: date + dayType, date, startedAt: Date.parse(date), dayType, completed: true, exercises, durationSeconds: seconds, kcal,
});
const TODAY = '2026-11-28';
const history = [
  log('2026-11-17', 'push'),
  log('2026-11-24', 'push', 660, 48, [{ ladderId: 'push-horizontal', stepIndex: 1, setsDone: 2 }]),
  log('2026-11-25', 'pull'),
  log('2026-11-27', 'legs', 900, 66),
  log('2026-11-28', 'core', 600, 44, [{ ladderId: 'plank', stepIndex: 0, setsDone: 2 }]),
];
const user = userEvent.setup();
const renderDash = (h = history) => render(<Dashboard history={h} today={TODAY} onBack={() => {}} />);

test('week view shows this week totals in the headline and cards', () => {
  renderDash();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/four workouts\.\s*forty-six minutes\./i);
  expect(screen.getByText('23 – 29 November')).toBeInTheDocument();
  const kcal = screen.getByRole('region', { name: /calories burned/i });
  expect(within(kcal).getByText('202')).toBeInTheDocument();
  const vs = screen.getByRole('region', { name: /vs last week/i });
  expect(within(vs).getByText('+3')).toBeInTheDocument();
});

test('day tiles name the workout type, not just colour', () => {
  renderDash();
  const week = screen.getByRole('region', { name: /^this week$/i });
  expect(within(week).getAllByText('Push').length).toBeGreaterThan(0);
  expect(within(week).getByLabelText(/thursday 26 november: missed/i)).toBeInTheDocument();
});

test('previous week button shows the earlier week', async () => {
  renderDash();
  await user.click(screen.getByRole('button', { name: /previous week/i }));
  expect(screen.getByText('16 – 22 November')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/one workout\./i);
  expect(screen.getByRole('button', { name: /next week/i })).toBeEnabled();
});

test('next is disabled on the current week', () => {
  renderDash();
  expect(screen.getByRole('button', { name: /next week/i })).toBeDisabled();
});

test('month tab shows month totals and best streak', async () => {
  renderDash();
  await user.click(screen.getByRole('button', { name: /^month$/i }));
  expect(screen.getByRole('button', { name: /^month$/i })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('November 2026')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/five workouts\./i);
  const streak = screen.getByRole('region', { name: /streak/i });
  expect(within(streak).getByText(/best this month: 2/i)).toBeInTheDocument();
});

test('empty week message', async () => {
  renderDash([]);
  expect(screen.getByText(/no workouts this week yet/i)).toBeInTheDocument();
});

test('lists the workouts of the selected week', () => {
  renderDash();
  const list = screen.getByRole('list', { name: /workouts/i });
  expect(within(list).getAllByRole('listitem')).toHaveLength(4);
});

test('history with unknown exercises does not crash the dashboard', () => {
  const bad = [log('2026-11-24', 'push', 600, 44, [{ ladderId: 'gone', stepIndex: 0, setsDone: 2 }]), log('2026-11-27', 'push', 600, 44, [{ ladderId: 'gone', stepIndex: 5, setsDone: 2 }, { ladderId: 'squat', stepIndex: 99, setsDone: 2 }])];
  renderDash(bad);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/two workouts/i);
});

test('each workout in the list can be exported', async () => {
  const onExport = vi.fn().mockResolvedValue('ok');
  render(<Dashboard history={history} today={TODAY} onBack={() => {}} onExport={onExport} />);
  const buttons = screen.getAllByRole('button', { name: /export .* to garmin/i });
  expect(buttons).toHaveLength(4);
  await user.click(buttons[0]);
  expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-11-28', dayType: 'core' }));
});

test('exporting from the list shows the result on that workout', async () => {
  const onExport = vi.fn().mockResolvedValue('Garmin file ready.');
  render(<Dashboard history={history} today={TODAY} onBack={() => {}} onExport={onExport} />);
  await user.click(screen.getAllByRole('button', { name: /export .* to garmin/i })[0]);
  expect(await screen.findByRole('status')).toHaveTextContent('Garmin file ready.');
});
