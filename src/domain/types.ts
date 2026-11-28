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
