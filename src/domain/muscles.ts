export type Muscle =
  | 'chest'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'upper-back'
  | 'lats'
  | 'lower-back'
  | 'abs'
  | 'obliques'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

/** plain-language names, matching the wording in howto.ts */
export const MUSCLE_NAME: Record<Muscle, string> = {
  chest: 'chest',
  shoulders: 'shoulders',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  'upper-back': 'upper back',
  lats: 'lats',
  'lower-back': 'lower back',
  abs: 'stomach',
  obliques: 'obliques',
  glutes: 'bottom',
  quads: 'front of the thighs',
  hamstrings: 'back of the thighs',
  calves: 'calves',
};

export interface MusclesWorked {
  main: Muscle[];
  helping: Muscle[];
}

const m = (main: Muscle[], helping: Muscle[] = []): MusclesWorked => ({ main, helping });

/** variation id → the muscles lit up on the figure and the body map */
export const MUSCLES: Record<string, MusclesWorked> = {
  // Warm-ups
  'arm-circles': m(['shoulders']),
  'march-in-place': m(['quads'], ['glutes', 'calves']),
  'cat-cow': m(['lower-back'], ['abs', 'upper-back']),

  // Push
  'incline-push-up': m(['chest'], ['shoulders', 'triceps']),
  'push-up': m(['chest'], ['shoulders', 'triceps']),
  'decline-push-up': m(['chest', 'shoulders'], ['triceps']),
  'db-bench-press': m(['chest'], ['shoulders', 'triceps']),
  'db-incline-press': m(['chest', 'shoulders'], ['triceps']),
  'db-shoulder-press': m(['shoulders'], ['triceps']),
  'bench-dip': m(['triceps'], ['chest', 'shoulders']),

  // Pull
  'bent-over-row': m(['upper-back', 'lats'], ['biceps', 'lower-back']),
  'chest-supported-row': m(['upper-back', 'lats'], ['biceps']),
  'one-arm-row': m(['lats', 'upper-back'], ['biceps']),
  'seated-reverse-fly': m(['shoulders', 'upper-back']),
  'incline-reverse-fly': m(['shoulders', 'upper-back']),
  'db-curl': m(['biceps'], ['forearms']),
  'hammer-curl': m(['biceps', 'forearms']),

  // Legs
  'bodyweight-squat': m(['quads', 'glutes'], ['hamstrings']),
  'goblet-squat': m(['quads', 'glutes'], ['abs']),
  'split-squat': m(['quads', 'glutes'], ['hamstrings']),
  'rfe-split-squat': m(['quads', 'glutes'], ['hamstrings']),
  'step-up': m(['quads', 'glutes'], ['calves']),
  'glute-bridge': m(['glutes'], ['hamstrings']),
  'single-leg-glute-bridge': m(['glutes'], ['hamstrings']),
  'db-rdl': m(['hamstrings', 'glutes'], ['lower-back']),

  // Core
  plank: m(['abs'], ['obliques', 'shoulders']),
  'side-plank': m(['obliques'], ['abs']),
  'dead-bug': m(['abs'], ['obliques']),
  'bird-dog': m(['lower-back', 'glutes'], ['abs']),
  'russian-twist': m(['abs', 'obliques']),
  'toe-tap': m(['abs']),
  'reverse-crunch': m(['abs'], ['obliques']),
  'mountain-climber': m(['abs'], ['shoulders', 'quads']),
  'suitcase-march': m(['obliques'], ['abs', 'forearms']),
};

/** Muscles over several exercises. One that is main anywhere is main overall. */
export function musclesFor(variationIds: string[]): MusclesWorked {
  const worked = variationIds.map((id) => MUSCLES[id]).filter(Boolean);
  const main = [...new Set(worked.flatMap((w) => w.main))];
  const helping = [...new Set(worked.flatMap((w) => w.helping))].filter((x) => !main.includes(x));
  return { main, helping };
}

export function muscleList(muscles: Muscle[]): string {
  const names = muscles.map((x) => MUSCLE_NAME[x]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
