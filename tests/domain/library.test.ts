import { VARIATIONS, LADDERS, DAY_SLOTS, WARMUPS } from '../../src/domain/library';

const ALLOWED = new Set(['bench-flat', 'bench-incline', 'dumbbells', 'chair', 'floor']);

test('every variation uses only owned equipment', () => {
  for (const v of Object.values(VARIATIONS)) v.equipment.forEach((e) => expect(ALLOWED.has(e)).toBe(true));
});

test('every variation has 2–3 cues', () => {
  for (const v of Object.values(VARIATIONS)) {
    expect(v.cues.length).toBeGreaterThanOrEqual(2);
    expect(v.cues.length).toBeLessThanOrEqual(3);
  }
});

test('variation ids match their keys', () => {
  for (const [k, v] of Object.entries(VARIATIONS)) expect(v.id).toBe(k);
  for (const [k, l] of Object.entries(LADDERS)) expect(l.id).toBe(k);
});

test('ladder steps reference real variations and are non-empty', () => {
  for (const l of Object.values(LADDERS)) {
    expect(l.steps.length).toBeGreaterThan(0);
    l.steps.forEach((s) => expect(VARIATIONS[s.variationId]).toBeDefined());
  }
});

test('beginner first step is ~8 reps or ≤ 30 s', () => {
  for (const l of Object.values(LADDERS)) {
    const t = l.steps[0].target;
    if (t.kind === 'reps') expect(t.reps).toBeLessThanOrEqual(8);
    else expect(t.seconds).toBeLessThanOrEqual(30);
  }
});

test('each day type has ≥ 4 slots, every slot ladder exists and lists that day', () => {
  for (const d of ['push', 'pull', 'legs', 'core'] as const) {
    expect(DAY_SLOTS[d].slots.length).toBeGreaterThanOrEqual(4);
    DAY_SLOTS[d].slots.flat().forEach((id) => expect(LADDERS[id].dayTypes).toContain(d));
  }
});

test('every day has a warm-up that is a real variation', () => {
  for (const d of ['push', 'pull', 'legs', 'core'] as const) expect(VARIATIONS[WARMUPS[d]]).toBeDefined();
});

test('library has 20–30 variations', () => {
  const n = Object.keys(VARIATIONS).length;
  expect(n).toBeGreaterThanOrEqual(20);
  expect(n).toBeLessThanOrEqual(30);
});

test('no scheduled workout asks you to lie face down on the incline bench', () => {
  const scheduled = Object.values(DAY_SLOTS).flatMap((d) => d.slots.flat()).flatMap((id) => LADDERS[id].steps.map((x) => x.variationId));
  expect(scheduled).not.toContain('chest-supported-row');
  expect(scheduled).not.toContain('incline-reverse-fly');
  expect(scheduled).toContain('bent-over-row');
  expect(scheduled).toContain('seated-reverse-fly');
});

test('past workouts keep the reps of the retired push-up ladder', () => {
  expect(LADDERS['push-horizontal'].steps[0]).toMatchObject({ variationId: 'incline-push-up', target: { kind: 'reps', reps: 8 } });
});

test('past workouts keep the names of retired exercises', () => {
  expect(LADDERS['row'].steps[0].variationId).toBe('chest-supported-row');
  expect(LADDERS['reverse-fly'].steps[0].variationId).toBe('incline-reverse-fly');
});
