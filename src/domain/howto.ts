export interface HowTo {
  /** plain-language muscles worked */
  muscles: string;
  /** 3–4 steps, in order */
  steps: string[];
  /** the one mistake beginners make most */
  mistake: string;
}

export const HOWTO: Record<string, HowTo> = {
  // Warm-ups
  'arm-circles': {
    muscles: 'shoulders',
    steps: [
      'Stand tall with your feet hip-width apart.',
      'Lift both arms straight out in front of you.',
      'Swing them up overhead and back down in slow, smooth circles.',
      'Halfway through, reverse the direction.',
    ],
    mistake: 'Shrugging your shoulders up to your ears. Keep them low and relaxed.',
  },
  'march-in-place': {
    muscles: 'hips and legs',
    steps: [
      'Stand tall, arms relaxed at your sides.',
      'Lift one knee up to hip height, then put that foot down.',
      'Lift the other knee. Swing the opposite arm forward as you go.',
      'Keep a steady rhythm for the whole minute.',
    ],
    mistake: 'Leaning back to lift the knee higher. Stay upright and lift only as high as is comfortable.',
  },
  'cat-cow': {
    muscles: 'spine and lower back',
    steps: [
      'Kneel on the carpet on hands and knees: hands under shoulders, knees under hips.',
      'Breathe out and round your back up towards the ceiling, letting your head drop.',
      'Breathe in and let your belly sink as you lift your chest and look forward.',
      'Move slowly between the two positions.',
    ],
    mistake: 'Rushing. Each position should take a full, slow breath.',
  },

  // Push
  'incline-push-up': {
    muscles: 'chest, front of shoulders and triceps',
    steps: [
      'Put your hands on the edge of the flat bench, a little wider than your shoulders.',
      'Walk your feet back until your body is one straight line from head to heels.',
      'Bend your elbows and lower your chest to the bench edge.',
      'Push the bench away to straighten your arms.',
    ],
    mistake: 'Letting your hips sag or stick up. Squeeze your bottom to keep your body straight.',
  },
  'push-up': {
    muscles: 'chest, front of shoulders and triceps',
    steps: [
      'Start on the carpet with your hands under your shoulders and legs straight behind you.',
      'Tighten your stomach and bottom so your body is one straight line.',
      'Lower your chest until it is just above the floor, elbows at about 45° to your body.',
      'Push the floor away to return to the top.',
    ],
    mistake: 'Flaring the elbows straight out to the sides. Keep them angled back towards your hips.',
  },
  'decline-push-up': {
    muscles: 'upper chest, shoulders and triceps',
    steps: [
      'Put your feet on the flat bench and your hands on the floor under your shoulders.',
      'Make your body one straight line from head to heels.',
      'Lower your chest towards the floor with control.',
      'Push back up until your arms are straight.',
    ],
    mistake: 'Dropping your hips. Keep your stomach tight the whole time.',
  },
  'db-bench-press': {
    muscles: 'chest, front of shoulders and triceps',
    steps: [
      'Sit on the flat bench with a dumbbell on each thigh, then lie back, bringing them to your chest.',
      'Plant your feet on the floor and pull your shoulder blades together.',
      'Press both dumbbells straight up until your arms are almost straight.',
      'Lower them slowly to the sides of your chest.',
    ],
    mistake: 'Dropping the dumbbells fast at the bottom. Lower them under control.',
  },
  'db-incline-press': {
    muscles: 'upper chest, shoulders and triceps',
    steps: [
      'Set the bench to a low incline and sit back against it, dumbbells on your thighs.',
      'Bring the dumbbells up to shoulder height as you lean back.',
      'Press them straight up over your shoulders.',
      'Lower them slowly back to the top of your chest.',
    ],
    mistake: 'Arching your lower back off the bench. Keep your back and head on the pad.',
  },
  'db-shoulder-press': {
    muscles: 'shoulders and triceps',
    steps: [
      'Set the bench upright and sit with your back flat against it.',
      'Hold the dumbbells at shoulder height, palms facing forward.',
      'Press them straight up until your arms are almost straight.',
      'Lower them slowly back to your shoulders.',
    ],
    mistake: 'Leaning back to push the weight up. Keep your back on the pad and your stomach tight.',
  },
  'bench-dip': {
    muscles: 'triceps and chest',
    steps: [
      'Sit on the edge of the bench (or a chair) with your hands next to your hips, fingers forward.',
      'Slide your bottom off the edge, with your feet on the floor in front of you.',
      'Bend your elbows to lower yourself until they reach about 90°.',
      'Press through your hands to straighten your arms.',
    ],
    mistake: 'Going too low. Stop when your elbows are at 90° to protect your shoulders.',
  },

  // Pull
  'bent-over-row': {
    muscles: 'upper back, lats and biceps',
    steps: [
      'Stand with your feet hip-width apart, a dumbbell in each hand.',
      'Bend your knees a little, push your hips back and lean forward with a flat back.',
      'Pull both dumbbells to your waist, squeezing your shoulder blades together.',
      'Lower them slowly until your arms are straight.',
    ],
    mistake: 'Rounding your back or standing up to swing the weight. If your lower back tires, stand up and rest.',
  },
  'seated-reverse-fly': {
    muscles: 'rear shoulders and upper back',
    steps: [
      'Sit on the edge of the flat bench with your feet flat on the floor.',
      'Lean forward with a flat back and let the dumbbells hang beside your shins.',
      'With soft elbows, lift your arms out wide to the sides, up to shoulder height.',
      'Lower them slowly back down.',
    ],
    mistake: 'Swinging your body up to lift the weight. Only your arms should move.',
  },
  'chest-supported-row': {
    muscles: 'upper back and biceps',
    steps: [
      'Set the bench to an incline and lie face down on it, chest on the pad.',
      'Let the dumbbells hang straight down from your shoulders.',
      'Pull your elbows back past your ribs, squeezing your shoulder blades together.',
      'Lower the dumbbells slowly until your arms are straight.',
    ],
    mistake: 'Lifting your chest off the pad to swing the weight. Keep your chest pressed down.',
  },
  'one-arm-row': {
    muscles: 'upper back, lats and biceps',
    steps: [
      'Put one knee and the same-side hand on the flat bench. Your other foot stays on the floor, knee slightly bent.',
      'Hold a dumbbell in your free hand, arm hanging straight down, back flat.',
      'Pull the dumbbell up towards your hip, elbow close to your side.',
      'Lower it slowly. Finish all reps, then switch sides.',
    ],
    mistake: 'Twisting your body to lift the weight. Keep your shoulders square to the floor.',
  },
  'incline-reverse-fly': {
    muscles: 'rear shoulders and upper back',
    steps: [
      'Lie face down on the incline bench, dumbbells hanging below your shoulders.',
      'Keep a small bend in your elbows.',
      'Lift your arms out wide to the sides until they are level with your body.',
      'Lower them slowly back down.',
    ],
    mistake: 'Swinging the dumbbells up. Move slowly; this weight will feel heavy here.',
  },
  'db-curl': {
    muscles: 'biceps',
    steps: [
      'Stand tall with a dumbbell in each hand, palms facing forward.',
      'Keep your elbows tucked against your sides.',
      'Bend your elbows to curl the dumbbells up towards your shoulders.',
      'Lower them slowly until your arms are straight.',
    ],
    mistake: 'Swinging your body to lift the weight. Only your forearms should move.',
  },
  'hammer-curl': {
    muscles: 'biceps and forearms',
    steps: [
      'Stand tall with a dumbbell in each hand, palms facing each other.',
      'Keep your elbows tucked against your sides.',
      'Curl the dumbbells up, keeping your palms facing in.',
      'Lower them slowly until your arms are straight.',
    ],
    mistake: 'Letting your elbows drift forward. Keep them pinned to your sides.',
  },

  // Legs
  'bodyweight-squat': {
    muscles: 'thighs and bottom',
    steps: [
      'Stand with your feet shoulder-width apart, toes turned out slightly.',
      'Reach your arms forward for balance.',
      'Push your hips back and bend your knees to sit down, chest up.',
      'Go as low as is comfortable, then push through your whole foot to stand.',
    ],
    mistake: 'Letting your knees cave inwards. Push them out over your toes.',
  },
  'goblet-squat': {
    muscles: 'thighs, bottom and core',
    steps: [
      'Hold one dumbbell upright against your chest with both hands.',
      'Stand with your feet a little wider than your shoulders.',
      'Sit down between your heels, keeping your chest up and elbows inside your knees.',
      'Push through your whole foot to stand back up.',
    ],
    mistake: 'Lifting your heels. Keep your weight in the middle of your feet.',
  },
  'split-squat': {
    muscles: 'thighs and bottom',
    steps: [
      'Stand in a long stride, one foot forward and one back, holding the dumbbells at your sides.',
      'Lift your back heel so you are on the ball of that foot.',
      'Bend both knees to lower your back knee towards the floor.',
      'Push through your front foot to rise. Finish all reps, then switch legs.',
    ],
    mistake: 'Front knee shooting far past your toes. Take a longer stride.',
  },
  'rfe-split-squat': {
    muscles: 'thighs and bottom',
    steps: [
      'Stand facing away from the bench and rest the top of your back foot on it.',
      'Hop your front foot forward so you can bend it comfortably.',
      'Lower straight down until your back knee nearly touches the floor.',
      'Push through your front foot to stand. Finish all reps, then switch legs.',
    ],
    mistake: 'Standing too close to the bench. If your front heel lifts, move your foot further forward.',
  },
  'step-up': {
    muscles: 'thighs and bottom',
    steps: [
      'Stand facing the bench (or a sturdy chair).',
      'Put your whole right foot on the bench.',
      'Push through that foot to stand up on the bench, bringing the other foot up.',
      'Step down slowly with the same foot you led with. Finish all reps, then switch legs.',
    ],
    mistake: 'Pushing off with the bottom foot. Let the top leg do the work.',
  },
  'glute-bridge': {
    muscles: 'bottom and back of the thighs',
    steps: [
      'Lie on your back on the carpet, knees bent, feet flat and hip-width apart.',
      'Rest your arms on the floor by your sides.',
      'Push through your heels to lift your hips until your body is straight from shoulders to knees.',
      'Squeeze your bottom at the top, then lower slowly.',
    ],
    mistake: 'Arching your lower back at the top. Stop when your hips are in line with your body.',
  },
  'single-leg-glute-bridge': {
    muscles: 'bottom and back of the thighs',
    steps: [
      'Lie on your back, one knee bent with that foot flat, the other leg straight.',
      'Lift the straight leg so it lines up with the bent knee.',
      'Push through the planted heel to lift your hips.',
      'Lower slowly. Finish all reps, then switch legs.',
    ],
    mistake: 'Letting one hip drop. Keep both hips level all the way up.',
  },
  'db-rdl': {
    muscles: 'back of the thighs, bottom and lower back',
    steps: [
      'Stand tall with a dumbbell in each hand in front of your thighs.',
      'With a small bend in your knees, push your hips back.',
      'Slide the dumbbells down your legs until you feel a stretch in the back of your thighs.',
      'Push your hips forward to stand back up.',
    ],
    mistake: 'Rounding your back. Keep it flat and stop when you feel the stretch, around mid-shin.',
  },

  // Core
  plank: {
    muscles: 'stomach and core',
    steps: [
      'Lie face down on the carpet, then lift onto your forearms and toes.',
      'Put your elbows directly under your shoulders.',
      'Make your body one straight line from head to heels.',
      'Hold it and keep breathing.',
    ],
    mistake: 'Hips sagging towards the floor. Squeeze your stomach and bottom.',
  },
  'side-plank': {
    muscles: 'side of the stomach (obliques)',
    steps: [
      'Lie on your side on the carpet with your elbow under your shoulder.',
      'Stack your feet, or put the top foot in front for balance.',
      'Lift your hips so your body is straight from head to feet.',
      'Hold, then switch sides.',
    ],
    mistake: 'Letting the hips drop. If it is too hard, keep your knees on the floor.',
  },
  'dead-bug': {
    muscles: 'deep stomach muscles',
    steps: [
      'Lie on your back, arms pointing at the ceiling, knees bent at 90° above your hips.',
      'Press your lower back into the carpet.',
      'Slowly lower one arm behind your head and straighten the opposite leg.',
      'Return to the start and repeat on the other side.',
    ],
    mistake: 'Lower back lifting off the floor. Only lower the arm and leg as far as you can keep it down.',
  },
  'bird-dog': {
    muscles: 'lower back, bottom and core',
    steps: [
      'Kneel on hands and knees: hands under shoulders, knees under hips.',
      'Reach one arm forward and the opposite leg back until both are level with your body.',
      'Hold for a moment without letting your hips tip.',
      'Return, then switch sides.',
    ],
    mistake: 'Lifting the leg too high and arching your back. Level with your body is enough.',
  },
  'russian-twist': {
    muscles: 'stomach and obliques',
    steps: [
      'Sit on the carpet with knees bent and feet on the floor, holding one dumbbell at your chest.',
      'Lean back slightly with a straight back.',
      'Turn your chest to one side, then the other. Each turn counts as one.',
      'Keep the movement slow and controlled.',
    ],
    mistake: 'Only moving the arms. Turn your whole chest.',
  },
  'toe-tap': {
    muscles: 'deep stomach muscles',
    steps: [
      'Lie on your back, arms by your sides, knees bent at 90° above your hips.',
      'Press your lower back into the carpet and rest your head.',
      'Slowly lower one foot until your toes tap the floor, keeping the knee bent.',
      'Bring it back up. Finish all reps, then switch legs.',
    ],
    mistake: 'Lower back lifting off the floor. Only lower your foot as far as you can keep it down.',
  },
  'reverse-crunch': {
    muscles: 'stomach',
    steps: [
      'Lie on your back, arms by your sides, knees bent at 90° above your hips.',
      'Rest your head and shoulders on the carpet and keep them there.',
      'Use your stomach to curl your hips a little way off the floor, bringing your knees towards your chest.',
      'Lower your hips slowly until they touch the carpet.',
    ],
    mistake: 'Swinging your legs to get up. A small, slow curl works your stomach more.',
  },
  'mountain-climber': {
    muscles: 'stomach, with shoulders and thighs helping',
    steps: [
      'Put your hands on the edge of the flat bench, under your shoulders.',
      'Walk your feet back until your body is one straight line.',
      'Bring one knee towards your chest without moving your hips.',
      'Put that foot back, then bring the other knee in. Each knee counts as one.',
    ],
    mistake: 'Rushing and letting your hips bounce up. Take about three seconds for each knee.',
  },
  'suitcase-march': {
    muscles: 'side of the stomach (obliques)',
    steps: [
      'Stand tall with one dumbbell at your side, like a suitcase.',
      'Tighten your stomach so the weight doesn’t pull you over.',
      'Lift one knee up to hip height, put that foot down, then lift the other.',
      'Keep marching slowly on the spot, then switch the dumbbell to the other hand.',
    ],
    mistake: 'Leaning to one side or shrugging. Keep both shoulders low and level.',
  },
};
