import { nextDayType, isDoneToday, localDate } from '../../src/domain/rotation';
import type { DayType, SessionLog } from '../../src/domain/types';

const log = (date: string, dayType: DayType, completed = true): SessionLog => ({
  id: date + dayType, date, startedAt: 0, dayType, completed, exercises: [],
});

test('empty history starts with push', () => expect(nextDayType([])).toBe('push'));
test('follows last completed session', () =>
  expect(nextDayType([log('2026-11-01', 'push'), log('2026-11-02', 'pull')])).toBe('legs'));
test('core wraps to push', () => expect(nextDayType([log('2026-11-01', 'core')])).toBe('push'));
test('rotation ignores incomplete sessions', () =>
  expect(nextDayType([log('2026-11-01', 'push'), log('2026-11-02', 'pull', false)])).toBe('pull'));
test('skipped days do not advance', () => expect(nextDayType([log('2026-10-01', 'legs')])).toBe('core'));
test('uses the latest session regardless of array order', () =>
  expect(nextDayType([log('2026-11-02', 'pull'), log('2026-11-01', 'push')])).toBe('legs'));
test('isDoneToday', () => {
  expect(isDoneToday([log('2026-11-28', 'push')], '2026-11-28')).toBe(true);
  expect(isDoneToday([log('2026-11-28', 'push', false)], '2026-11-28')).toBe(false);
  expect(isDoneToday([log('2026-11-27', 'push')], '2026-11-28')).toBe(false);
});
test('localDate formats local calendar date', () =>
  expect(localDate(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05'));

test('variety counts completed sessions of that day type', async () => {
  const { varietyFor } = await import('../../src/domain/rotation');
  const h = [log('2026-11-01', 'push'), log('2026-11-02', 'pull'), log('2026-11-03', 'legs'), log('2026-11-04', 'core'), log('2026-11-05', 'push'), log('2026-11-06', 'pull', false)];
  expect(varietyFor(h, 'push')).toBe(2);
  expect(varietyFor(h, 'pull')).toBe(1);
  expect(varietyFor([], 'core')).toBe(0);
});
