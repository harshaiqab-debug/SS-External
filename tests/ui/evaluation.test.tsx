import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../src/ui/App';
import Evaluation from '../../src/evaluation/Evaluation';
import { loadEvaluations } from '../../src/evaluation/store';
import { STORAGE_KEY } from '../../src/storage/store';
import { DownloadError } from '../../src/evaluation/tracker';
import { clip, RIG_HEIGHT_CM } from '../evaluation/clip';

const user = userEvent.setup();
beforeEach(() => {
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:clip');
  URL.revokeObjectURL = vi.fn();
  // newer browsers return a promise here; an effect must not hand it to React
  window.scrollTo = vi.fn(() => Promise.resolve()) as never;
});
const movie = () => new File(['x'], 'squat.mov', { type: 'video/quicktime' });
const open = (read: () => Promise<ReturnType<typeof clip>>) =>
  render(<Evaluation storage={localStorage} now={() => new Date(2026, 11, 31)} onBack={() => {}} read={read as never} />);

test('opens from Workout and back, leaving the app’s own data untouched', async () => {
  render(<App storage={localStorage} now={() => new Date(2026, 11, 31)} />);
  const before = localStorage.getItem(STORAGE_KEY);
  await user.click(screen.getByRole('button', { name: 'Workout' }));
  await user.click(screen.getByRole('button', { name: /exercise evaluation/i }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Exercise evaluation' })).toBeInTheDocument();
  await user.type(screen.getByLabelText(/your height/i), '178');
  await user.tab();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('button', { name: 'Start workout' })).toBeInTheDocument();
  expect(localStorage.getItem(STORAGE_KEY)).toBe(before);
  expect(loadEvaluations(localStorage).heightCm).toBe(178);
});

test('a clip gives a score, fixes and a saved result', async () => {
  open(async () => clip('goblet-squat', { depth: 0.6 }));
  await user.type(screen.getByLabelText(/your height/i), String(Math.round(RIG_HEIGHT_CM)));
  await user.click(screen.getByRole('button', { name: 'Goblet squat' }));
  await user.upload(screen.getByLabelText(/choose or film a clip/i), movie());
  expect(await screen.findByRole('heading', { name: 'Go a little lower.' })).toBeInTheDocument();
  expect(screen.getByText('1 of 5 checks flagged')).toBeInTheDocument();
  expect(screen.getByText(/knees caving inwards/i)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByText(/1 of 5 checks flagged\. Go a little lower\./)).toBeInTheDocument();
  expect(loadEvaluations(localStorage).results).toHaveLength(1);
});

test('says why when it cannot judge, and saves nothing', async () => {
  open(async () => clip('goblet-squat', { width: 36 }));
  await user.click(screen.getByRole('button', { name: 'Goblet squat' }));
  await user.upload(screen.getByLabelText(/choose or film a clip/i), movie());
  expect(await screen.findByRole('alert')).toHaveTextContent(/isn’t from the side/);
  expect(loadEvaluations(localStorage).results).toHaveLength(0);
});

test('offline before the first download gives a clear message', async () => {
  open(() => Promise.reject(new DownloadError('x')));
  await user.click(screen.getByRole('button', { name: 'Plank' }));
  await user.upload(screen.getByLabelText(/choose or film a clip/i), movie());
  expect(await screen.findByRole('alert')).toHaveTextContent(/connect to the internet/i);
});
