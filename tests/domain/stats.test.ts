import { mondayOf, addDays, weekSummary, monthSummary, currentStreak } from '../../src/domain/stats';
import type { DayType, SessionLog } from '../../src/domain/types';

const log = (date: string, dayType: DayType = 'push', extra: Partial<SessionLog> = {}): SessionLog => ({
  id: date + dayType + Math.random(), date, startedAt: Date.parse(date), dayType, completed: true, exercises: [],
  durationSeconds: 600, kcal: 44, ...extra,
});

test('week spanning a month boundary', () => {
  expect(mondayOf('2026-11-01')).toBe('2026-10-26');
  const w = weekSummary([], '2026-10-26', '2026-11-28');
  expect(w.days.map((d) => d.date)).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
});

test('March DST week has 7 days', () => {
  expect(mondayOf('2026-03-29')).toBe('2026-03-23');
  expect(weekSummary([], '2026-03-23', '2026-04-10').days.map((d) => d.date)).toEqual(
    ['2026-03-23', '2026-03-24', '2026-03-25', '2026-03-26', '2026-03-27', '2026-03-28', '2026-03-29']);
  expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
});

test('missed only after first workout; today without workout is upcoming', () => {
  const h = [log('2026-11-25', 'pull')];
  const w = weekSummary(h, '2026-11-23', '2026-11-28');
  expect(w.days.map((d) => d.status)).toEqual(['upcoming', 'upcoming', 'done', 'missed', 'missed', 'upcoming', 'upcoming']);
  expect(w.days[2].dayType).toBe('pull');
  expect(w.days[5].isToday).toBe(true);
});

test('week totals and previous week', () => {
  const h = [log('2026-11-17'), log('2026-11-24', 'pull', { durationSeconds: 900, kcal: 66 }), log('2026-11-25', 'legs')];
  const w = weekSummary(h, '2026-11-23', '2026-11-28');
  expect(w.totals).toEqual({ workouts: 2, minutes: 25, kcal: 110 });
  expect(w.previous).toEqual({ workouts: 1, minutes: 10, kcal: 44 });
});

test('old logs count as 10 minutes and get computed kcal', () => {
  const w = weekSummary([log('2026-11-24', 'push', { durationSeconds: undefined, kcal: undefined })], '2026-11-23', '2026-11-28', 75);
  expect(w.totals).toEqual({ workouts: 1, minutes: 10, kcal: 44 });
});

test('incomplete sessions are ignored', () => {
  expect(weekSummary([log('2026-11-24', 'push', { completed: false })], '2026-11-23', '2026-11-28').totals.workouts).toBe(0);
});

test('month grid pads to Monday', () => {
  const m = monthSummary([], 2026, 11, '2026-11-28');
  expect(m.cells.slice(0, 6)).toEqual([null, null, null, null, null, null]);
  expect(m.cells[6]?.date).toBe('2026-11-01');
  expect(m.cells.filter(Boolean)).toHaveLength(30);
});

test('best streak within month', () => {
  const h = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-10', '2026-11-11'].map((d) => log(d));
  expect(monthSummary(h, 2026, 11, '2026-11-28').bestStreak).toBe(3);
});

test('current streak counts back from today or yesterday', () => {
  const h = ['2026-11-25', '2026-11-26', '2026-11-27'].map((d) => log(d));
  expect(currentStreak(h, '2026-11-28')).toBe(3);
  expect(currentStreak([...h, log('2026-11-28')], '2026-11-28')).toBe(4);
  expect(currentStreak(h, '2026-11-29')).toBe(0);
});

test('progress lists only gains, ignoring extra rounds', () => {
  const ex = (ladderId: string, stepIndex: number, extra = false) => ({ ladderId, stepIndex, setsDone: 2, ...(extra ? { extra } : {}) });
  const h = [
    log('2026-11-02', 'push', { exercises: [ex('push-horizontal', 0), ex('dips', 2)] }),
    log('2026-11-20', 'push', { exercises: [ex('push-horizontal', 3), ex('dips', 2), ex('db-press', 9, true)] }),
  ];
  expect(monthSummary(h, 2026, 11, '2026-11-28').progress).toEqual([{ ladderId: 'push-horizontal', fromStep: 0, toStep: 3 }]);
});

test('gainsBetween covers any date range', async () => {
  const { gainsBetween } = await import('../../src/domain/stats');
  const ex = (ladderId: string, stepIndex: number) => ({ ladderId, stepIndex, setsDone: 2 });
  const h = [log('2026-11-23', 'legs', { exercises: [ex('squat', 1)] }), log('2026-11-27', 'legs', { exercises: [ex('squat', 2)] })];
  expect(gainsBetween(h, '2026-11-23', '2026-11-29')).toEqual([{ ladderId: 'squat', fromStep: 1, toStep: 2 }]);
  expect(gainsBetween(h, '2026-11-24', '2026-11-29')).toEqual([]);
});

test('gainsBetween ignores unknown ladders and out-of-range steps', async () => {
  const { gainsBetween } = await import('../../src/domain/stats');
  const ex = (ladderId: string, stepIndex: number) => ({ ladderId, stepIndex, setsDone: 2 });
  const h = [log('2026-11-23', 'legs', { exercises: [ex('gone', 0), ex('squat', 1)] }), log('2026-11-27', 'legs', { exercises: [ex('gone', 3), ex('squat', 99)] })];
  expect(gainsBetween(h, '2026-11-23', '2026-11-29')).toEqual([]);
});
