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
}

export interface SessionLog {
  id: string;
  /** local YYYY-MM-DD */
  date: string;
  startedAt: number;
  dayType: DayType;
  completed: boolean;
  exercises: SessionExerciseLog[];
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
}

export interface Workout {
  dayType: DayType;
  warmupVariationId: string;
  exercises: PlannedExercise[];
  estimatedSeconds: number;
}

export interface Settings {
  voice: boolean;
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
}
