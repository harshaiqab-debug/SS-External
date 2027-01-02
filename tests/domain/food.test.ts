import { foodBetween, measuredUse, microNeeds, sanitizeFood, targetsFor, type FoodProfile } from '../../src/domain/food';
import { burnedOn, isTracked, mergeWatchDays } from '../../src/domain/burned';
import { mergeMeals, portionOf, withPortion, type Meal } from '../../src/domain/meal';
import { addDays } from '../../src/domain/stats';
import { defaultState, exportState, importState } from '../../src/storage/store';

const today = '2026-11-28';
const meal = (date: string, kcal: number, over: Partial<Meal> = {}): Meal => ({
  id: date, date, name: 'Food', updatedAt: 1, items: [{ name: 'Food', amount: '1 bowl', kcal, protein: 50, b12: 1, iron: 8, calcium: 500, zinc: 7 }], ...over,
});
const me: FoodProfile = { heightCm: 175, birthYear: 1986, sex: 'male', activity: 'sitting' };

test('calorie target: 400 below use, never below rest, none taken off when lean', () => {
  // rest 10*80 + 6.25*175 - 5*40 + 5 = 1699; use 2378
  expect(targetsFor(me, 80, [], [], today)).toEqual({ kcal: 2000, protein: 130, basis: 'formula' });
  expect(targetsFor({ ...me, heightCm: 150, sex: 'female', birthYear: 1956 }, 45, [], [], today).kcal).toBe(1200);
  expect(targetsFor(me, 58, [], [], today)).toMatchObject({ steady: true, kcal: 2050 });
  expect(targetsFor({ ...me, kcalTarget: 1700, proteinTarget: 90 }, 80, [], [], today)).toEqual({ kcal: 1700, protein: 90, basis: 'typed' });
  expect(targetsFor({ ...me, birthYear: 2015 }, 50, [], [], today).kcal).toBeUndefined();
  expect(targetsFor(me, undefined, [], [], today)).toEqual({ protein: undefined });
});

test('weigh-ins correct the target, steadily for two weeks at a time', () => {
  const days = Array.from({ length: 45 }, (_, i) => addDays(today, -i));
  const meals = days.map((d) => meal(d, 2000));
  const weights = days.map((date, i) => ({ date, kg: 80 + i * 0.05 })).reverse(); // losing 0.05 kg a day
  expect(measuredUse(meals, weights, today)).toBeCloseTo(2000 + 385, 0);
  expect(measuredUse(meals, weights.slice(-10), today)).toBeUndefined();
  expect(measuredUse(meals.filter((_, i) => i % 2), weights, today)).toBeUndefined();
  const stable = weights.map((w) => ({ ...w, kg: 80 }));
  const kcal = Array.from({ length: 15 }, (_, i) => targetsFor(me, 80, meals, stable, addDays(today, i - 14)).kcal);
  expect(new Set(kcal)).toEqual(new Set([1800]));
});

test('movement is added once: by the day, not in the target too', () => {
  const on = () => 100;
  // rest 1699 × 1.35 − 400; whatever the days are like, the watch counts that part
  expect(targetsFor({ ...me, activity: 'active' }, 80, [], [], today, { tracked: true, on }).kcal).toBe(1900);
  const days = Array.from({ length: 45 }, (_, i) => addDays(today, -i));
  const weights = days.map((date) => ({ date, kg: 80 })).reverse();
  expect(measuredUse(days.map((d) => meal(d, 2000)), weights, today, { tracked: true, on })).toBeCloseTo(1900, 0);
});

test('a workout counts on top of the watch only until the watch has sent it', () => {
  const startedAt = Date.parse('2026-11-28T10:00:00Z');
  const log = { id: 'a', date: today, startedAt, durationSeconds: 1200, kcal: 98, completed: true, dayType: 'push' as const, exercises: [{ setsDone: 2 }] as never };
  expect(burnedOn(today, {}, [log])).toEqual({ kcal: 70, trained: 70, watch: false, workouts: true });
  expect(burnedOn(today, { [today]: { active: 30, until: startedAt, trained: 5, steps: 900 } }, [log])).toEqual({ kcal: 100, trained: 75, steps: 900, until: startedAt, watch: true, workouts: true });
  expect(burnedOn(today, { [today]: { active: 90, until: startedAt + 1_200_000 } }, [log])).toEqual({ kcal: 90, trained: 0, until: startedAt + 1_200_000, watch: true, workouts: false });
  expect(burnedOn('2026-11-27', {}, [log]).kcal).toBe(0);
  const merged = mergeWatchDays({ '2026-11-27': { active: 5, until: 1 } }, { [today]: { active: 9, until: 2 }, x: { active: 1, until: 1 }, '2026-11-26': { active: -1, until: 1 }, '2026-11-25': null });
  expect(Object.keys(merged)).toEqual(['2026-11-27', today]);
  expect([isTracked(merged, today), isTracked(merged, '2026-12-20')]).toEqual([true, false]);
});

test('averages skip today and empty days', () => {
  const w = foodBetween([meal('2026-11-26', 1000), meal('2026-11-27', 2000), meal(today, 300)], '2026-11-23', '2026-11-29', today);
  expect(w.daysCounted).toBe(2);
  expect(w.average).toMatchObject({ kcal: 1500, iron: 8 });
  expect(w.days.map((d) => d.kcal)).toEqual([0, 0, 0, 1000, 2000, 300, 0]);
  expect(microNeeds({ sex: 'female', birthYear: 1990 }, today)).toEqual({ b12: 4, iron: 16, calcium: 1000, zinc: 8 });
});

test('portions scale from the amount first saved', () => {
  const it = meal(today, 200).items[0];
  const more = withPortion(it, 1.5);
  expect(more).toMatchObject({ kcal: 300, iron: 12, amount: '1 bowl ×1.5' });
  expect(portionOf(more)).toBe(1.5);
  expect(withPortion(more, 1)).toEqual(it);
});

test('the newest version of a meal wins', () => {
  const a = meal(today, 1, { updatedAt: 5 });
  expect(mergeMeals([a], [meal(today, 2, { updatedAt: 4 })])).toEqual([a]);
  expect(mergeMeals([a], [meal(today, 2, { updatedAt: 6 })])[0].items[0].kcal).toBe(2);
});

test('food is part of the backup, and damaged entries are left out', () => {
  const food = { meals: [meal(today, 500)], profile: { ...me, notes: 'No nuts' } };
  const r = importState(exportState({ ...defaultState(), food }));
  expect(r.ok && r.state.food).toEqual(food);
  expect(sanitizeFood({ meals: [{ id: 'x' }, null, meal(today, 1)], profile: { heightCm: 9, sex: 'x' } })).toEqual({ meals: [meal(today, 1)], profile: {} });
  expect(sanitizeFood(undefined)).toBeUndefined();
});
