import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import { defaultState, exportState, importState, loadState, saveState } from '../../src/storage/store';
import type { WeighIn } from '../../src/domain/types';

const user = userEvent.setup();
const open = async (weights?: WeighIn[]) => {
  localStorage.clear();
  saveState({ ...defaultState(), ...(weights ? { weights } : {}) });
  render(<App now={() => new Date(2026, 11, 31, 9)} />); // a Thursday
  await user.click(screen.getByRole('button', { name: 'Dashboard' }));
  return screen.getByRole('region', { name: 'Weight' });
};
const stored = () => loadState().weights;

test('saving today’s weight stores it, shows it and draws the graph', async () => {
  const card = await open();
  expect(card).toHaveTextContent(/no weigh-ins this week/i);
  await user.type(within(card).getByLabelText(/weight \(kg\)/i), '72,4{Enter}');
  expect(stored()).toEqual([{ date: '2026-12-31', kg: 72.4 }]);
  expect(within(card).getByRole('status')).toHaveTextContent('Saved 72.4 kg for today.');
  expect(within(card).getByRole('img', { name: /72\.4 kg/ })).toBeInTheDocument();
});

test('a second save on the same day replaces the first; remove deletes it', async () => {
  const card = await open([{ date: '2026-12-31', kg: 74 }]);
  const input = within(card).getByLabelText(/weight \(kg\)/i);
  await user.clear(input);
  await user.type(input, '73');
  await user.click(within(card).getByRole('button', { name: 'Update' }));
  expect(stored()).toEqual([{ date: '2026-12-31', kg: 73 }]);
  await user.click(within(card).getByRole('button', { name: /remove/i }));
  expect(stored()).toBeUndefined();
});

test('a missed day can be filled in, a future day or a bad weight cannot', async () => {
  const card = await open();
  const day = within(card).getByLabelText('Day');
  const input = within(card).getByLabelText(/weight \(kg\)/i);
  await user.type(input, '724{Enter}');
  expect(within(card).getByRole('alert')).toHaveTextContent(/30 and 250/);
  fireEvent.change(day, { target: { value: '2027-01-02' } });
  await user.type(input, '72{Enter}');
  expect(within(card).getByRole('alert')).toHaveTextContent(/earlier day/);
  expect(stored()).toBeUndefined();
  fireEvent.change(day, { target: { value: '2026-12-29' } });
  await user.type(input, '72{Enter}');
  expect(stored()).toEqual([{ date: '2026-12-29', kg: 72 }]);
});

test('the card follows the chosen week or month and shows the change', async () => {
  const card = await open([{ date: '2026-12-02', kg: 75 }, { date: '2026-12-28', kg: 74 }, { date: '2026-12-31', kg: 73.5 }]);
  expect(card).toHaveTextContent(/−0\.5 kg since/);
  await user.click(screen.getByRole('button', { name: 'Month' }));
  expect(card).toHaveTextContent(/−1\.5 kg since/);
  await user.click(screen.getByRole('button', { name: /previous month/i }));
  expect(card).toHaveTextContent(/no weigh-ins this month/i);
});

test('settings points to the weigh-ins once there are some', async () => {
  await open([{ date: '2026-12-31', kg: 73.5 }]);
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await user.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByText(/latest weigh-in, 73\.5 kg/)).toBeInTheDocument();
});

test('weigh-ins are in the backup', () => {
  const s = { ...defaultState(), weights: [{ date: '2026-12-31', kg: 73.5 }] };
  expect(importState(exportState(s))).toEqual({ ok: true, state: s });
});
