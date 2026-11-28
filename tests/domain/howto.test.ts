import { HOWTO } from '../../src/domain/howto';
import { VARIATIONS } from '../../src/domain/library';

test('every variation has how-to guidance', () => {
  for (const id of Object.keys(VARIATIONS)) {
    const h = HOWTO[id];
    expect(h, id).toBeDefined();
    expect(h.steps.length, id).toBeGreaterThanOrEqual(3);
    expect(h.steps.length, id).toBeLessThanOrEqual(4);
    expect(h.muscles.trim().length, id).toBeGreaterThan(0);
    expect(h.mistake.trim().length, id).toBeGreaterThan(0);
  }
});

test('no orphan how-to entries', () => Object.keys(HOWTO).forEach((id) => expect(VARIATIONS[id], id).toBeDefined()));
