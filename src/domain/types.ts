import type { FoodState } from './food';

export type DayType = 'push' | 'pull' | 'legs' | 'core';
export type Equipment = 'bench-flat' | 'bench-incline' | 'dumbbells' | 'chair' | 'floor';
/** slow = 3 s lowering */
export type Tempo = 'normal' | 'slow';
export type Target = { kind: 'reps'; reps: number } | { kind: 'time'; seconds: number };

export interface Variation {
  id: string;
  name: string;
  equipment: Equipment[];
  perSide: boolean;
  cues: string[];
}

export interface LadderStep {
  variationId: string;
  target: Target;
  tempo: Tempo;
}

/** steps[0] is the easiest */
export interface Ladder {
  id: string;
  dayTypes: DayType[];
  steps: LadderStep[];
  /** where someone new to this ladder begins; the easiest step if absent */
  startStep?: number;
}

/** each slot = interchangeable ladder ids, rotated for variety */
export interface DaySlots {
  dayType: DayType;
  slots: string[][];
}

export type Feedback = 'too_easy' | 'just_right' | 'too_hard';

export interface SessionExerciseLog {
  ladderId: string;
  stepIndex: number;
  setsDone: number;
  feedback?: Feedback;
  /** an extra round added by Extend: counts for time/kcal, not progression */
  extra?: boolean;
}

export interface SessionLog {
  id: string;
  /** local YYYY-MM-DD */
  date: string;
  startedAt: number;
  dayType: DayType;
  completed: boolean;
  exercises: SessionExerciseLog[];
  /** wall-clock seconds from Start to the last set (absent on early logs) */
  durationSeconds?: number;
  /** calorie estimate fixed when the workout finished */
  kcal?: number;
  extended?: boolean;
}

export interface LadderProgress {
  stepIndex: number;
  cleanStreak: number;
}

/** keyed by ladder id */
export type ProgressState = Record<string, LadderProgress>;

export interface PlannedExercise {
  ladderId: string;
  stepIndex: number;
  variationId: string;
  target: Target;
  tempo: Tempo;
  perSide: boolean;
  rounds: number;
  restSeconds: number;
  /** extra round added by Extend */
  extra?: boolean;
}

export interface Workout {
  dayType: DayType;
  warmupVariationId: string;
  exercises: PlannedExercise[];
  estimatedSeconds: number;
  extended?: boolean;
}

/** one body weight a day */
export interface WeighIn {
  /** local YYYY-MM-DD */
  date: string;
  kg: number;
}

export interface Settings {
  voice: boolean;
  /** body weight in kg for calorie estimates, until there is a weigh-in */
  weightKg?: number;
}

/** For keeping several devices the same: see devices.ts. Absent until the first sync, and never in a backup. */
export interface SyncMarks {
  /** record → when it last changed, and a fingerprint to notice the next change */
  marks: Record<string, [number, string]>;
  /** deleted record → when */
  gone: Record<string, number>;
}

export interface AppState {
  version: 1;
  history: SessionLog[];
  progress: ProgressState;
  /** variation id → times the intro has been shown */
  introsSeen: Record<string, number>;
  settings: Settings;
  installHintDismissed: boolean;
  /** date of the last session we already eased progress for after a long gap */
  gapEasedAfter?: string;
  /** daily weigh-ins, oldest first, one per day */
  weights?: WeighIn[];
  /** the Food section: meals, and what the daily targets are worked out from */
  food?: FoodState;
  sync?: SyncMarks;
}
