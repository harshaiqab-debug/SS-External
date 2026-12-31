import { POSES } from '../animation/poses';
import { place, type Pose } from '../animation/rig';

/**
 * The good-form outline: [rest, hardest point] for each exercise. The squat, row and
 * deadlift have their own poses because the app's animations are a little
 * shallower than the scoring limits; the outline must pass its own checks.
 */
const upright = (over: Partial<Pose>): Pose =>
  place(
    {
      torso: 90, neck: 90, shoulderL: -90, elbowL: -90, shoulderR: -90, elbowR: -90,
      hipL: -90, kneeL: -90, hipR: -90, kneeR: -90, ...over,
    },
    'ankleR',
    [100, 186],
  );
const arms = (s: number, e: number) => ({ shoulderL: s, elbowL: e, shoulderR: s, elbowR: e });
const legs = (h: number, k: number) => ({ hipL: h, kneeL: k, hipR: h, kneeR: k });
const bent = { torso: 28, neck: 34, ...legs(-60, -108) };

export const IDEAL: Record<string, [Pose, Pose]> = {
  'push-up': [POSES['push-up'].keyPoses[0], POSES['push-up'].keyPoses[1]],
  'bent-over-row': [upright({ ...bent, ...arms(-90, -90) }), upright({ ...bent, ...arms(-188, -92) })],
  'goblet-squat': [upright(arms(-100, 40)), upright({ torso: 58, neck: 72, ...legs(2, -112), ...arms(-100, 30) })],
  'db-rdl': [upright(arms(-90, -90)), upright({ torso: 17, neck: 25, ...legs(-58, -90), ...arms(-118, -118) })],
  plank: [POSES.plank.keyPoses[0], POSES.plank.keyPoses[0]],
};
