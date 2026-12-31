import { EVALUATIONS } from './exercises';

/** Kept apart from the app's own data: nothing here can change workouts, progress or backups. */
export const EVALUATION_KEY = 'tms.evaluation.beta.v1';
const MAX_RESULTS = 50;

export interface SavedResult {
  id: string;
  /** milliseconds */
  at: number;
  exerciseId: string;
  score: number;
  reps: number;
  failedChecks: number;
  judgedChecks: number;
  topFix?: string;
}
export interface EvaluationStore {
  heightCm?: number;
  results: SavedResult[];
}

export const isValidHeight = (x: unknown): x is number => typeof x === 'number' && x >= 120 && x <= 230;

const isResult = (x: unknown): x is SavedResult => {
  const r = x as SavedResult;
  return (
    typeof r === 'object' && r !== null && typeof r.id === 'string' && EVALUATIONS.some((e) => e.id === r.exerciseId) &&
    [r.at, r.score, r.reps, r.failedChecks, r.judgedChecks].every((n) => typeof n === 'number' && Number.isFinite(n))
  );
};

export function loadEvaluations(storage: Storage): EvaluationStore {
  try {
    const raw = JSON.parse(storage.getItem(EVALUATION_KEY) ?? '{}');
    return {
      ...(isValidHeight(raw?.heightCm) ? { heightCm: raw.heightCm } : {}),
      results: Array.isArray(raw?.results) ? raw.results.filter(isResult) : [],
    };
  } catch {
    return { results: [] };
  }
}

export function saveEvaluations(s: EvaluationStore, storage: Storage): void {
  try {
    storage.setItem(EVALUATION_KEY, JSON.stringify({ ...s, results: s.results.slice(0, MAX_RESULTS) }));
  } catch {
    // storage full or unavailable; the result on screen still works
  }
}
