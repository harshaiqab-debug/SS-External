import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import { GARMIN_KEY_STORAGE } from '../../src/platform/garminSync';
import { defaultState, saveState } from '../../src/storage/store';
import type { AppState } from '../../src/domain/types';

const user = userEvent.setup();
const open = async (over: Partial<AppState> = {}, link?: object) => {
  localStorage.clear();
  saveState({ ...defaultState(), ...over });
  if (link) localStorage.setItem(GARMIN_KEY_STORAGE, JSON.stringify({ url: 'https://x.dev', code: 'c', since: 0, items: {}, ...link }));
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
  render(<App now={() => new Date(2027, 0, 2, 9)} />);
  await user.click(screen.getByRole('button', { name: /see all my progress/i }));
};
afterEach(() => vi.unstubAllGlobals());

const workout = {
  id: 'a', date: '2027-01-01', startedAt: 1, dayType: 'push' as const, completed: true, exercises: [{ ladderId: 'db-press', stepIndex: 0, setsDone: 3 }],
};

test('before the first workout the page explains what is missing and leads back', async () => {
  await open();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/day one is next/i);
  expect(screen.getByLabelText(/no health score yet/i)).toBeInTheDocument();
  expect(screen.getByText(/nothing has arrived yet/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /‹ dashboard/i }));
  expect(screen.getByRole('button', { name: /start workout/i })).toBeInTheDocument();
});

test('shows the score, BMI, strength and what the watch measured', async () => {
  await open(
    {
      history: [workout],
      progress: { 'db-press': { stepIndex: 1, cleanStreak: 0 } },
      weights: [{ date: '2027-01-02', kg: 81 }],
      food: { meals: [], profile: { heightCm: 180 } },
    },
    { health: { vo2max: { '2026-12-06': 42 }, stress: { '2027-01-01': 25 } } },
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/day 2\./i);
  expect(screen.getByLabelText('Health score 100 of 100')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'BMI' })).toHaveTextContent('25.0');
  expect(screen.getByRole('region', { name: 'VO2 max' })).toHaveTextContent(/42\.0.*Measured 6 Dec/);
  expect(screen.getByRole('region', { name: 'Stress' })).toHaveTextContent('25');
  expect(screen.queryByRole('region', { name: 'Sleep' })).toBeNull();
  expect(screen.getByRole('region', { name: 'Exercises' })).toHaveTextContent(/1step up since you started/);
  const sets = screen.getByRole('list', { name: 'Sets per muscle' });
  expect(within(sets).getAllByRole('listitem')[0]).toHaveTextContent('Chest3');
});

test('without a height the BMI card leads to the food section', async () => {
  await open({ history: [workout] });
  await user.click(screen.getByRole('button', { name: /add it in food setup/i }));
  expect(screen.getByRole('button', { name: 'Food' })).toHaveAttribute('aria-current', 'page');
});
