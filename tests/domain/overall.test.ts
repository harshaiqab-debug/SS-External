import { areasOn, climbs, scoreHistory, scoreOf, setsPerMuscle, weakest, weekRows, type OverallInput } from '../../src/domain/overall';
import { bmi, healthyWeights, latestTrend, weeklyTrend } from '../../src/domain/health';
import type { Meal } from '../../src/domain/meal';
import type { DayType, SessionLog } from '../../src/domain/types';

const log = (date: string, dayType: DayType, exercises: SessionLog['exercises']): SessionLog => ({
  id: date, date, startedAt: Date.parse(date), dayType, completed: true, exercises,
});
const meal = (date: string, kcal: number, protein: number): Meal => ({
  id: date, date, name: 'Dal', updatedAt: 1, items: [{ name: 'Dal', amount: '', kcal, protein, b12: 0, iron: 0, calcium: 0, zinc: 0 }],
});
const history = [
  log('2026-12-30', 'push', [{ ladderId: 'db-press', stepIndex: 0, setsDone: 3 }]),
  log('2027-01-01', 'push', [
    { ladderId: 'db-press', stepIndex: 1, setsDone: 2 },
    { ladderId: 'gone', stepIndex: 0, setsDone: 2 },
    { ladderId: 'dips', stepIndex: 0, setsDone: 0 },
  ]),
];
const base: OverallInput = { history, meals: [], weights: [], today: '2027-01-02', burnedKcal: () => 100 };
const points = (x: Partial<OverallInput>) => Object.fromEntries(areasOn({ ...base, ...x }).map((a) => [a.key, a.points]));

test('sets count fully for main muscles and half for helping ones', () => {
  const sets = setsPerMuscle(history, '2026-12-27', '2027-01-02');
  expect([sets.chest, sets.triceps, sets.quads]).toEqual([5, 2.5, 0]);
  expect(setsPerMuscle(history, '2026-12-31', '2027-01-02').chest).toBe(2);
});

test('a climb goes from the first step done to the step reached now', () => {
  expect(climbs(history, { 'db-press': { stepIndex: 2, cleanStreak: 0 } })).toEqual([{ ladderId: 'db-press', from: 0, now: 2, steps: 5 }]);
});

test('training: a day counts as missed only once it is over', () => {
  expect(points({}).training).toBeCloseTo((2 / 3) * 100); // December 30 to January 1
  expect(points({ today: '2026-12-30' }).training).toBe(100);
});

test('food: near the target with burned calories, and eating far too little is not near', () => {
  const meals = [meal('2026-12-30', 2000, 50), meal('2026-12-31', 900, 50), meal('2027-01-02', 9000, 300)];
  const [food] = areasOn({ ...base, meals, targetKcal: 1900, targetProtein: 100 }).filter((a) => a.key === 'food');
  expect(food.parts.map((p) => [p.label, p.points])).toEqual([['Calories', 50], ['Protein', 50]]);
});

test('recovery and body follow the watch, the weight and the height', () => {
  const health = { stress: { '2027-01-01': 50 }, score: { '2027-01-02': 80, '2026-12-01': 10 }, younger: { '2027-01-01': 4 } };
  const p = points({ health, weights: [{ date: '2027-01-01', kg: 84.27 }], heightCm: 180 }); // BMI 26
  expect(p.recovery).toBe(65);
  expect(p.body).toBeCloseTo((90 + 85) / 2, 0);
});

test('the score is the average of the known areas and needs two of them', () => {
  expect(scoreOf(areasOn(base))).toBeUndefined();
  const x = { ...base, health: { stress: { '2027-01-01': 50 } } };
  expect(scoreOf(areasOn(x))).toBe(58); // 66.7 and 50
  expect(weakest(areasOn(x))?.label).toBe('Stress');
  expect(scoreHistory(x)).toEqual([]);
  expect(scoreHistory({ ...x, today: '2027-01-06' }).map((p) => p.date)).toEqual(['2027-01-05', '2027-01-06']);
  expect(scoreHistory({ ...x, history: [] })).toEqual([]);
});

test('week rows run back to the first workout', () => {
  const rows = weekRows(history, [], [{ date: '2026-12-29', kg: 80 }, { date: '2027-01-01', kg: 79 }], '2027-01-05');
  expect(rows).toEqual([
    { from: '2027-01-04', workouts: 0, sets: 0 },
    { from: '2026-12-28', workouts: 2, sets: 7, kg: 79.5 },
  ]);
});

test('trends compare with the start, and only when there is something to compare', () => {
  const pts = [{ date: '2026-12-20', value: 52 }, { date: '2026-12-30', value: 50 }, { date: '2027-01-09', value: 47 }];
  expect(weeklyTrend(pts, '2027-01-02', '2026-12-30')).toEqual({ now: 50 });
  expect(weeklyTrend(pts, '2027-01-10', '2026-12-30')).toEqual({ now: 47, change: -3 });
  expect(latestTrend(pts, '2026-12-25')).toEqual({ now: 47, date: '2027-01-09', change: -5 });
  expect(latestTrend(pts.slice(0, 1), '2026-12-25')).toEqual({ now: 52, date: '2026-12-20' });
});

test('BMI and the healthy weights for a height', () => {
  expect(bmi(81, 180)).toBe(25);
  expect(healthyWeights(180)).toEqual({ from: 60, to: 80 });
});
