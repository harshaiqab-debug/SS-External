import { VARIATIONS } from '../../src/domain/library';
import { MUSCLE_NAME, MUSCLES, muscleList, musclesFor } from '../../src/domain/muscles';

test('every exercise names at least one main muscle, and no muscle twice', () => {
  for (const id of Object.keys(VARIATIONS)) {
    const m = MUSCLES[id];
    expect(m?.main.length, id).toBeGreaterThan(0);
    const all = [...m.main, ...m.helping];
    expect(new Set(all).size, id).toBe(all.length);
    all.forEach((x) => expect(MUSCLE_NAME[x], `${id} ${x}`).toBeTruthy());
  }
});

test('a workout combines its exercises: main wins over helping', () => {
  const m = musclesFor(['push-up', 'bench-dip']);
  expect(m.main).toEqual(['chest', 'triceps']);
  expect(m.helping).toContain('shoulders');
  expect(m.helping).not.toContain('triceps');
});

test('muscle names read as a sentence', () => {
  expect(muscleList(['chest'])).toBe('chest');
  expect(muscleList(['chest', 'triceps'])).toBe('chest and triceps');
  expect(muscleList(['chest', 'shoulders', 'triceps'])).toBe('chest, shoulders and triceps');
});
