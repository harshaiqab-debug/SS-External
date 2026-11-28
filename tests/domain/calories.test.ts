import { estimateKcal, effectiveWeight, logSeconds, logKcal, DEFAULT_WEIGHT_KG } from '../../src/domain/calories';
import type { SessionLog } from '../../src/domain/types';

const log: SessionLog = { id: 'a', date: '2026-11-28', startedAt: 0, dayType: 'push', completed: true, exercises: [], durationSeconds: 720 };

test('10 min at 75 kg ≈ 44 kcal', () => expect(estimateKcal(600, 75)).toBe(44));
test('default weight is used when none is set', () => expect(estimateKcal(600)).toBe(estimateKcal(600, DEFAULT_WEIGHT_KG)));
test('invalid weight falls back to default', () => {
  for (const w of [undefined, 0, 999, NaN, 29]) expect(effectiveWeight(w as number)).toBe(75);
  expect(effectiveWeight(82.5)).toBe(82.5);
});
test('old logs count as 10 minutes', () => expect(logSeconds({ ...log, durationSeconds: undefined })).toBe(600));
test('logs use their stored duration', () => expect(logSeconds(log)).toBe(720));
test('stored kcal wins over recomputation', () => expect(logKcal({ ...log, kcal: 51 }, 120)).toBe(51));
test('missing kcal is computed from duration and weight', () => expect(logKcal(log, 75)).toBe(estimateKcal(720, 75)));
