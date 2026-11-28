import { render, screen, act } from '@testing-library/react';
import { Player } from '../../src/ui/Player';
import { generateWorkout } from '../../src/domain/generator';

afterEach(() => vi.useRealTimers());

test('timers follow the clock after the phone was locked', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0, 0));
  const workout = generateWorkout({ dayType: 'push', progress: {}, completedSessions: 0, variety: 0 });
  render(<Player workout={workout} intros={new Set()} voice={false} progress={{}} introsSeen={{}} onRecord={() => {}} onFinish={() => {}} onQuit={() => {}} />);
  expect(screen.getByText('1:00')).toBeInTheDocument();
  // phone locked: no interval callbacks run, but 30 s of wall-clock time pass
  vi.setSystemTime(new Date(2026, 10, 28, 9, 0, 30));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(screen.getByText('0:30')).toBeInTheDocument();
});
