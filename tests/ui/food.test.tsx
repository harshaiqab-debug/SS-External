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

  await user.click(screen.getByRole('button', { name: 'Dashboard' }));
  expect(screen.getByRole('region', { name: 'Calories today' })).toHaveTextContent('Eaten0Burned0Left2,000');
});

test('calories burned raise what is left, here and for Claude', async () => {
  const c = connector();
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) =>
    url === 'https://inbox.example/days' ? Response.json({ days: { [today]: { active: 117, until: new Date(2026, 10, 28, 8, 40).getTime(), trained: 19, steps: 7803 } } }) : c.send(url, init)) as typeof fetch);
  await c.tool('save_meal', { name: 'Breakfast', date: today, items: [DAL] });
  localStorage.setItem('tms.food.v1', JSON.stringify({ url: URL_, code: CODE, rev: 0, unsent: {} }));
  localStorage.setItem('tms.garmin.v1', JSON.stringify({ url: 'https://inbox.example', code: 'x'.repeat(48), since: 0, items: {} }));
  saveState({ ...defaultState(), weights: [{ date: today, kg: 80 }], food: { meals: [], profile: { heightCm: 175, birthYear: 1986, sex: 'male', activity: 'sitting' } } }, localStorage);
  render(<App now={now} />);
  await user.click(screen.getByRole('button', { name: 'Food' }));
  expect(await screen.findByText('1,900 plus 117 burned by moving, from Garmin up to 08:40')).toBeVisible();
  await vi.waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1,797kcal left'));
  await vi.waitFor(async () =>
    expect((await c.tool('get_day', { date: today })).text).toContain('1797 kcal left of 2017 (1900 plus 117 burned by moving)'),
  );

  await user.click(screen.getByRole('button', { name: 'Dashboard' }));
  const card = screen.getByRole('region', { name: 'Calories today' });
  expect(card).toHaveTextContent('Eaten220Burned117Left1,797');
  expect(card).toHaveTextContent('98 from steps and daily movement (7,803 steps), 19 from workouts. Garmin’s count up to 08:40');
  expect(screen.getByRole('region', { name: 'Calories burned' })).toHaveTextContent('117kcal');
});
