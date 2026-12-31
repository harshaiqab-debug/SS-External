import { EVALUATION_KEY, loadEvaluations, saveEvaluations } from '../../src/evaluation/store';
import { STORAGE_KEY } from '../../src/storage/store';

beforeEach(() => localStorage.clear());
const r = { id: 'a', at: 1, exerciseId: 'plank', score: 90, reps: 4, failedChecks: 1, judgedChecks: 5 };

test('keeps its own data, apart from workouts', () => {
  saveEvaluations({ heightCm: 178, results: [r] }, localStorage);
  expect(loadEvaluations(localStorage)).toEqual({ heightCm: 178, results: [r] });
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});
test('damaged data is ignored', () => {
  localStorage.setItem(EVALUATION_KEY, '{oops');
  expect(loadEvaluations(localStorage)).toEqual({ results: [] });
  localStorage.setItem(EVALUATION_KEY, JSON.stringify({ heightCm: 9, results: [r, { id: 1 }, null] }));
  expect(loadEvaluations(localStorage)).toEqual({ results: [r] });
});
