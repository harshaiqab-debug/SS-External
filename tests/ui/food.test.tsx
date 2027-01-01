import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import { defaultState, loadState, saveState } from '../../src/storage/store';
import { CODE, connector, DAL, URL_ } from '../food/helpers';

const today = '2026-11-28';
const now = () => new Date(2026, 10, 28, 9, 0);
const user = userEvent.setup();

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const openFood = async () => {
  saveState({ ...defaultState(), weights: [{ date: today, kg: 80 }] }, localStorage);
  render(<App now={now} />);
  await user.click(screen.getByRole('button', { name: 'Food' }));
};

test('typing in a meal, changing its amount and deleting it, without any connection', async () => {
  await openFood();
  await user.click(screen.getByRole('button', { name: 'Type it in yourself' }));
  await user.type(screen.getByLabelText('Food'), 'Poha');
  await user.type(screen.getByLabelText('Calories'), '300');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('300kcal eaten');

  await user.click(screen.getByRole('button', { name: /^Poha/ }));
  await user.click(screen.getByRole('button', { name: 'Change amounts' }));
  await user.click(screen.getByRole('button', { name: 'More Poha' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('375');

  await user.click(screen.getByRole('button', { name: /^Poha/ }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.click(screen.getByRole('button', { name: 'Delete this meal' }));
  expect(screen.getByText(/Nothing logged today yet/)).toBeVisible();
  expect(loadState(localStorage).food?.meals).toEqual([]);
});

test('connect, set a target, and a meal told to Claude shows up; a change goes back', async () => {
  const c = connector();
  vi.stubGlobal('fetch', c.send);
  await c.tool('save_meal', { name: 'Breakfast', date: today, items: [DAL] });
  await openFood();
  await user.click(screen.getByRole('button', { name: 'Food setup' }));
  await user.type(screen.getByLabelText(/Food code/), 'nonsense');
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/isn’t a full food code/);
  await user.clear(screen.getByLabelText(/Food code/));
  await user.type(screen.getByLabelText(/Food code/), `${URL_}/#${CODE}`);
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  await user.type(screen.getByLabelText('Height (cm)'), '175');
  await user.type(screen.getByLabelText('Year of birth'), '1986');
  await user.selectOptions(screen.getByLabelText('Sex'), 'male');
  await user.selectOptions(screen.getByLabelText('Your days are'), 'sitting');
  expect(screen.getByText(/2,000 kcal, about 400 below/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Back' }));

  const meals = await screen.findByRole('list', { name: 'Meals' });
  expect(within(meals).getByText('Breakfast')).toBeVisible();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1,780kcal left');
  await vi.waitFor(async () => expect((await c.tool('get_day', { date: today })).text).toContain('1780 kcal left of 2000'));

  await user.click(screen.getByRole('button', { name: /^Breakfast/ }));
  await user.click(screen.getByRole('button', { name: 'Delete' }));
  await user.click(screen.getByRole('button', { name: 'Delete this meal' }));
  await vi.waitFor(async () => expect((await c.tool('get_day', { date: today })).text).toContain('No meals saved'));
  await vi.waitFor(() => expect(loadState(localStorage).food?.meals).toEqual([]));

  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('button', { name: /Food today/ })).toBeVisible();
});
