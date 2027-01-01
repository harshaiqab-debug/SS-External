import { currentWeight, parseWeight, removeWeighIn, sanitizeWeights, setWeighIn, weightAxis } from '../../src/domain/weight';

test('parses dots and commas, rounds to 0.1, rejects the rest', () => {
  expect(parseWeight('72.4')).toBe(72.4);
  expect(parseWeight(' 72,46 ')).toBe(72.5);
  for (const bad of ['', 'abc', '29', '251', '7e1', '-70', '72.4.1']) expect(parseWeight(bad)).toBeNull();
});

test('one weigh-in per day, oldest first', () => {
  const a = setWeighIn([{ date: '2026-12-30', kg: 73 }], { date: '2026-12-28', kg: 74 });
  expect(a.map((w) => w.date)).toEqual(['2026-12-28', '2026-12-30']);
  expect(setWeighIn(a, { date: '2026-12-30', kg: 72 })).toEqual([a[0], { date: '2026-12-30', kg: 72 }]);
  expect(removeWeighIn(a, '2026-12-28')).toEqual([a[1]]);
});

test('damaged weigh-ins are dropped', () => {
  const ok = { date: '2026-12-30', kg: 73 };
  expect(sanitizeWeights([null, 4, { date: '2026-02-31', kg: 70 }, { date: '2026-13-01', kg: 70 }, { date: '2026-12-31', kg: 9 }, ok])).toEqual([ok]);
  expect(sanitizeWeights('x')).toEqual([]);
});

test('the latest weigh-in wins over the one in settings', () => {
  expect(currentWeight([{ date: '2026-12-28', kg: 74 }, { date: '2026-12-30', kg: 73 }], 80)).toBe(73);
  expect(currentWeight([], 80)).toBe(80);
  expect(currentWeight(undefined)).toBeUndefined();
});

test('axis holds every value and is at least 2 kg tall', () => {
  for (const v of [[72.4], [72], [71.9, 73.1], [60, 90]]) {
    const { min, max } = weightAxis(v);
    expect(max - min).toBeGreaterThanOrEqual(2);
    expect((max - min) % 2).toBe(0);
    expect(min).toBeLessThan(Math.min(...v));
    expect(max).toBeGreaterThan(Math.max(...v));
  }
});
