import type { DaySlots, DayType, Equipment, Ladder, LadderStep, Tempo, Variation } from './types';

function v(
  id: string,
  name: string,
  equipment: Equipment[],
  cues: string[],
  perSide = false,
): Variation {
  return { id, name, equipment, perSide, cues };
}

export const VARIATIONS: Record<string, Variation> = Object.fromEntries(
  [
    // Warm-ups
    v('arm-circles', 'Arm circles', ['floor'], ['Arms straight out to the sides', 'Small circles, growing bigger']),
    v('march-in-place', 'March in place', ['floor'], ['Knees up to hip height', 'Swing your arms']),
    v('cat-cow', 'Cat-cow', ['floor'], ['Hands under shoulders, knees under hips', 'Round your back, then arch it slowly']),

    // Push
    v('incline-push-up', 'Incline push-up', ['bench-flat'], ['Hands on the bench, body in one straight line', 'Lower your chest to the bench edge', 'Elbows at about 45°']),
    v('push-up', 'Push-up', ['floor'], ['Body in one straight line from head to heels', 'Chest to just above the floor', 'Squeeze your glutes']),
    v('decline-push-up', 'Decline push-up', ['bench-flat', 'floor'], ['Feet on the bench, hands on the floor', 'Keep your hips from sagging']),
    v('db-bench-press', 'Dumbbell bench press', ['bench-flat', 'dumbbells'], ['Feet flat, shoulder blades pulled back', 'Lower until elbows are just below the bench', 'Press up and slightly in']),
    v('db-incline-press', 'Incline dumbbell press', ['bench-incline', 'dumbbells'], ['Bench at a low incline', 'Lower to upper chest', 'Press up over your shoulders']),
    v('db-shoulder-press', 'Seated shoulder press', ['bench-incline', 'dumbbells'], ['Sit tall, back against the upright bench', 'Press straight up, don’t arch your back']),
    v('bench-dip', 'Bench dip', ['bench-flat', 'chair'], ['Hands on the bench edge, fingers forward', 'Lower until elbows are at 90°', 'Keep your back close to the bench']),

    // Pull
    v('bent-over-row', 'Bent-over row', ['dumbbells'], ['Knees soft, hips back, back flat', 'Pull the dumbbells to your waist', 'Squeeze your shoulder blades']),
    v('chest-supported-row', 'Chest-supported row', ['bench-incline', 'dumbbells'], ['Lie face down on the incline bench', 'Pull elbows back past your ribs', 'Squeeze your shoulder blades']),
    v('one-arm-row', 'One-arm dumbbell row', ['bench-flat', 'dumbbells'], ['One hand and knee on the bench, back flat', 'Standing knee soft, not locked', 'Pull the dumbbell to your hip'], true),
    v('seated-reverse-fly', 'Seated reverse fly', ['bench-flat', 'dumbbells'], ['Sit on the edge of the bench, lean forward', 'Lift arms out wide with soft elbows', 'Move slowly, no swinging']),
    v('incline-reverse-fly', 'Incline reverse fly', ['bench-incline', 'dumbbells'], ['Lie face down on the incline bench', 'Lift arms out wide with soft elbows', 'Move slowly, no swinging']),
    v('db-curl', 'Dumbbell curl', ['dumbbells'], ['Elbows tucked at your sides', 'Lower all the way down slowly']),
    v('hammer-curl', 'Hammer curl', ['dumbbells'], ['Palms facing each other', 'Elbows stay still']),

    // Legs
    v('bodyweight-squat', 'Bodyweight squat', ['floor'], ['Feet shoulder-width apart', 'Sit back and down, chest up', 'Knees follow your toes']),
    v('goblet-squat', 'Goblet squat', ['dumbbells'], ['Hold one dumbbell at your chest', 'Sit down between your heels', 'Drive up through your whole foot']),
    v('split-squat', 'Split squat', ['dumbbells'], ['Long stance, back heel up', 'Drop your back knee toward the floor', 'Front knee over your mid-foot'], true),
    v('rfe-split-squat', 'Rear-foot-elevated split squat', ['bench-flat', 'dumbbells'], ['Back foot laces-down on the bench', 'Lower straight down', 'Hold the bench height you can control'], true),
    v('step-up', 'Step-up', ['bench-flat', 'chair'], ['Whole foot on the bench', 'Push through the top leg, not the bottom', 'Step down slowly'], true),
    v('glute-bridge', 'Glute bridge', ['floor'], ['Lie on your back, feet flat', 'Push hips up, squeeze at the top', 'Ribs down, don’t arch']),
    v('single-leg-glute-bridge', 'Single-leg glute bridge', ['floor'], ['One foot on the floor, other leg straight', 'Hips stay level'], true),
    v('db-rdl', 'Dumbbell Romanian deadlift', ['dumbbells'], ['Soft knees, push hips back', 'Dumbbells slide down your thighs', 'Back flat, stop at mid-shin']),

    // Core
    v('plank', 'Plank', ['floor'], ['Elbows under shoulders', 'Body in one straight line', 'Breathe steadily']),
    v('side-plank', 'Side plank', ['floor'], ['Elbow under shoulder', 'Hips up, body straight'], true),
    v('dead-bug', 'Dead bug', ['floor'], ['Lower back pressed into the floor', 'Opposite arm and leg reach out slowly'], true),
    v('bird-dog', 'Bird dog', ['floor'], ['Hands under shoulders, knees under hips', 'Reach opposite arm and leg, hips level'], true),
    v('russian-twist', 'Russian twist', ['floor', 'dumbbells'], ['Lean back slightly, chest up', 'Rotate from your ribs, not your arms', 'Feet on the floor to start']),
    v('toe-tap', 'Lying toe tap', ['floor'], ['Head and shoulders stay down', 'Lower back pressed into the floor', 'Tap your toes down slowly'], true),
    v('reverse-crunch', 'Reverse crunch', ['floor'], ['Head and shoulders stay down', 'Curl your hips up, knees to your chest', 'Lower slowly, no swinging']),
    v('mountain-climber', 'Slow mountain climber', ['bench-flat'], ['Hands on the bench, body in one straight line', 'Bring one knee to your chest, then the other', 'Slow and steady, not running']),
    v('suitcase-march', 'Suitcase march', ['dumbbells'], ['One dumbbell at your side, stand tall', 'Lift one knee, then the other', 'Don’t lean towards the weight'], true),
  ].map((x) => [x.id, x]),
);

const reps = (variationId: string, counts: number[], tempo: Tempo = 'normal'): LadderStep[] =>
  counts.map((n) => ({ variationId, target: { kind: 'reps', reps: n }, tempo }));
const secs = (variationId: string, counts: number[]): LadderStep[] =>
  counts.map((n) => ({ variationId, target: { kind: 'time', seconds: n }, tempo: 'normal' }));

function ladder(id: string, dayTypes: DayType[], ...steps: LadderStep[][]): Ladder {
  return { id, dayTypes, steps: steps.flat() };
}

export const LADDERS: Record<string, Ladder> = Object.fromEntries(
  [
    // Push
    // Starts at 6 reps, so "too hard" has an easier step to go down to.
    { ...ladder('push-up', ['push'],
      reps('incline-push-up', [4, 6, 8, 10, 12]),
      reps('push-up', [6, 8, 10]),
      reps('push-up', [8], 'slow'),
      reps('decline-push-up', [6, 8, 10])), startStep: 1 },
    // Retired: replaced by 'push-up'. Its steps can't change, because past
    // workouts store a step number and would show the wrong reps.
    ladder('push-horizontal', ['push'],
      reps('incline-push-up', [8, 10, 12]),
      reps('push-up', [6, 8, 10]),
      reps('push-up', [8], 'slow'),
      reps('decline-push-up', [6, 8, 10])),
    ladder('db-press', ['push'],
      reps('db-bench-press', [8, 10, 12]),
      reps('db-bench-press', [10, 12], 'slow')),
    // Retired: strenuous for the owner, who presses flat every time instead.
    ladder('db-incline-press', ['push'],
      reps('db-incline-press', [8, 10, 12]),
      reps('db-incline-press', [10, 12], 'slow')),
    // Paused: pressing overhead strained the owner's neck and back.
    ladder('shoulder-press', ['push'],
      reps('db-shoulder-press', [8, 10, 12]),
      reps('db-shoulder-press', [10, 12], 'slow')),
    ladder('dips', ['push'],
      reps('bench-dip', [6, 8, 10, 12]),
      reps('bench-dip', [10, 12], 'slow')),

    // Pull
    ladder('bent-over-row', ['pull'],
      reps('bent-over-row', [8, 10, 12]),
      reps('bent-over-row', [10, 12], 'slow')),
    ladder('seated-reverse-fly', ['pull'],
      reps('seated-reverse-fly', [8, 10, 12]),
      reps('seated-reverse-fly', [12], 'slow')),
    // Retired: face down on the incline bench is hard to balance on a low bench.
    // Not in DAY_SLOTS, but kept so past workouts still show what was done.
    ladder('row', ['pull'],
      reps('chest-supported-row', [8, 10, 12]),
      reps('chest-supported-row', [10, 12], 'slow')),
    ladder('reverse-fly', ['pull'],
      reps('incline-reverse-fly', [8, 10, 12]),
      reps('incline-reverse-fly', [12], 'slow')),
    ladder('one-arm-row', ['pull'],
      reps('one-arm-row', [8, 10, 12]),
      reps('one-arm-row', [10, 12], 'slow')),
    ladder('curl', ['pull'],
      reps('db-curl', [8, 10, 12]),
      reps('db-curl', [10, 12], 'slow')),
    ladder('hammer-curl', ['pull'],
      reps('hammer-curl', [8, 10, 12]),
      reps('hammer-curl', [10, 12], 'slow')),

    // Legs
    ladder('squat', ['legs'],
      reps('bodyweight-squat', [8, 10, 12]),
      reps('goblet-squat', [8, 10, 12]),
      reps('goblet-squat', [10], 'slow'),
      reps('split-squat', [8, 10]),
      reps('rfe-split-squat', [6, 8, 10])),
    ladder('hinge', ['legs'],
      reps('db-rdl', [8, 10, 12]),
      reps('db-rdl', [10, 12], 'slow')),
    ladder('glute', ['legs'],
      reps('glute-bridge', [8, 10, 12, 15]),
      reps('single-leg-glute-bridge', [8, 10, 12])),
    ladder('step-up', ['legs'],
      reps('step-up', [6, 8, 10]),
      reps('step-up', [10], 'slow')),

    // Core
    ladder('plank', ['core'], secs('plank', [20, 30, 40, 45])),
    ladder('side-plank', ['core'], secs('side-plank', [15, 20, 30])),
    ladder('dead-bug', ['core', 'push'], reps('dead-bug', [6, 8, 10])),
    ladder('bird-dog', ['core'], reps('bird-dog', [6, 8, 10])),
    ladder('russian-twist', ['core'], reps('russian-twist', [8, 12, 16])),
    ladder('toe-tap', ['core'], reps('toe-tap', [6, 8, 10])),
    ladder('reverse-crunch', ['core'],
      reps('reverse-crunch', [6, 8, 10, 12]),
      reps('reverse-crunch', [10], 'slow')),
    ladder('mountain-climber', ['core'], reps('mountain-climber', [8, 12, 16])),
    ladder('suitcase-march', ['core'], secs('suitcase-march', [20, 30, 40])),
  ].map((l) => [l.id, l]),
);

export const DAY_SLOTS: Record<DayType, DaySlots> = {
  push: { dayType: 'push', slots: [['push-up'], ['db-press'], ['dead-bug'], ['dips']] },
  pull: { dayType: 'pull', slots: [['bent-over-row'], ['one-arm-row'], ['seated-reverse-fly'], ['curl', 'hammer-curl']] },
  legs: { dayType: 'legs', slots: [['squat'], ['hinge'], ['glute'], ['step-up']] },
  core: { dayType: 'core', slots: [['plank', 'mountain-climber'], ['dead-bug', 'toe-tap', 'bird-dog'], ['suitcase-march', 'side-plank'], ['reverse-crunch', 'russian-twist']] },
};

export const WARMUPS: Record<DayType, string> = {
  push: 'arm-circles',
  pull: 'arm-circles',
  legs: 'march-in-place',
  core: 'cat-cow',
};
