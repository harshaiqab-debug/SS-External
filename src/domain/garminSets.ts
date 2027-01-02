/** The workout as the Mac helper needs it: Garmin Connect's exercise keys, reps, weights and estimated times. */
import { logSeconds } from './calories';
import { encodeWorkoutFit, segments } from './fit';
import type { SessionLog } from './types';

/**
 * Variation → Garmin Connect [category, exercise]. Garmin works out the muscles from the exercise,
 * so where it has no exact match this is the closest one, never the category alone.
 */
export const GARMIN_KEY: Record<string, [category: string, name?: string]> = {
  'incline-push-up': ['PUSH_UP', 'INCLINE_PUSH_UP'],
  'push-up': ['PUSH_UP', 'PUSH_UP'],
  'decline-push-up': ['PUSH_UP', 'DECLINE_PUSH_UP'],
  'db-bench-press': ['BENCH_PRESS', 'DUMBBELL_BENCH_PRESS'],
  'db-incline-press': ['BENCH_PRESS', 'INCLINE_DUMBBELL_BENCH_PRESS'],
  'db-shoulder-press': ['SHOULDER_PRESS', 'SEATED_DUMBBELL_SHOULDER_PRESS'],
  'bench-dip': ['TRICEPS_EXTENSION', 'BENCH_DIP'],
  'bent-over-row': ['ROW', 'BENT_OVER_ROW_WITH_DUMBELL'],
  'chest-supported-row': ['ROW', 'CHEST_SUPPORTED_DUMBBELL_ROW'],
  'one-arm-row': ['ROW', 'ONE_ARM_BENT_OVER_ROW'],
  'seated-reverse-fly': ['LATERAL_RAISE', 'SEATED_REAR_LATERAL_RAISE'],
  'incline-reverse-fly': ['FLYE', 'INCLINE_REVERSE_FLYE'],
  'db-curl': ['CURL', 'DUMBBELL_BICEPS_CURL'],
  'hammer-curl': ['CURL', 'DUMBBELL_HAMMER_CURL'],
  'bodyweight-squat': ['SQUAT', 'AIR_SQUAT'],
  'goblet-squat': ['SQUAT', 'GOBLET_SQUAT'],
  'split-squat': ['SQUAT', 'DUMBBELL_SPLIT_SQUAT'],
  'rfe-split-squat': ['LUNGE', 'BACK_FOOT_ELEVATED_DUMBBELL_SPLIT_SQUAT'],
  'step-up': ['SQUAT', 'STEP_UP'],
  'glute-bridge': ['HIP_RAISE', 'HIP_RAISE'],
  'single-leg-glute-bridge': ['HIP_RAISE', 'SINGLE_LEG_HIP_RAISE'],
  'db-rdl': ['DEADLIFT', 'ROMANIAN_DEADLIFT'],
  plank: ['PLANK', 'PLANK'],
  'side-plank': ['PLANK', 'SIDE_PLANK'],
  'dead-bug': ['HIP_STABILITY', 'DEAD_BUG'],
  'bird-dog': ['HIP_STABILITY', 'QUADRUPED_WITH_LEG_LIFT'],
  'russian-twist': ['CORE', 'RUSSIAN_TWIST'],
  'toe-tap': ['LEG_RAISE', 'SINGLE_LEG_LOWERING_DRILL'],
  'reverse-crunch': ['CRUNCH', 'REVERSE_CRUNCH'],
  'mountain-climber': ['PLANK', 'MOUNTAIN_CLIMBER_WITH_HANDS_ON_BENCH'],
  'suitcase-march': ['CARRY', 'FARMERS_CARRY'],
};

export interface GarminSet {
  category: string;
  name?: string;
  reps?: number;
  weightKg?: number;
  /** estimated time under work */
  seconds: number;
}

export interface GarminWorkout {
  v: 1;
  id: string;
  startedAt: number;
  durationSeconds: number;
  sets: GarminSet[];
  /** the same workout as a .fit file (base64), used only when the watch recorded nothing */
  fit: string;
}

export function garminWorkout(log: SessionLog, opts: { weightKg?: number } = {}): GarminWorkout {
  const sets = segments(log)
    .filter((s) => s.kind === 'active')
    .map((s): GarminSet => {
      const [category, name] = GARMIN_KEY[s.variationId ?? ''] ?? ['UNKNOWN'];
      return {
        category,
        ...(name ? { name } : {}),
        ...(s.reps !== undefined ? { reps: s.reps } : {}),
        ...(s.weightKg !== undefined ? { weightKg: s.weightKg } : {}),
        seconds: s.est,
      };
    });
  const fit = btoa(String.fromCharCode(...encodeWorkoutFit(log, opts)));
  return { v: 1, id: log.id, startedAt: log.startedAt, durationSeconds: logSeconds(log), sets, fit };
}
