import type { Muscle } from '../domain/muscles';
import { smooth } from './shape';

/**
 * Side-view body shapes. Each part is drawn in its own frame: x runs along the
 * segment from its first joint, and y points to the FRONT of the body for the
 * torso and head, to the BACK of the body for arms and legs. The figure only
 * moves and rotates these frames, so the paths never change while it animates.
 */
export interface PartShape {
  outline: string;
  /** half-width used for the rounded shading across the part */
  half: number;
  muscles: Partial<Record<Muscle, string>>;
  /** thin lines that suggest muscle edges */
  lines?: string;
}

export const TORSO: PartShape = {
  half: 13,
  outline: smooth([[-8, -5], [-3, -11], [6, -9.5], [15, -7.5], [27, -10.5], [38, -12], [46, -9], [51, -3], [49, 5], [44, 10.5], [36, 13], [28, 10.5], [18, 8.5], [7, 8.5], [-2, 8], [-8, 3]]),
  muscles: {
    chest: smooth([[46, 3], [44.5, 9.5], [37, 12.4], [30, 10.6], [28.5, 5], [34, 0], [41, -1]]),
    abs: smooth([[27, 3.5], [27.5, 9.8], [18, 8], [7, 8], [1, 7], [3, 3], [15, 2.5]]),
    obliques: smooth([[27, 1], [15, 1.6], [4, 1.6], [3, -4], [13, -4], [24, -3]]),
    lats: smooth([[39, -7], [32, -10.6], [23, -8.8], [14, -6.4], [17, -2.5], [28, -1], [36, -1.5]]),
    'upper-back': smooth([[51, -2], [47, -8], [39, -11.4], [33, -10.6], [36, -6], [44, -3]]),
    'lower-back': smooth([[20, -8], [13, -7], [5, -9], [2, -7], [6, -3.5], [16, -4]]),
  },
  lines: 'M29,9.8 Q27,4 31,0 M21,8.3 L20.5,3.5 M14,8 L14,3.2 M7.5,8 L8,3.2',
};

export const PELVIS = smooth([[-9, -5], [-4, -11.6], [6, -10], [9, -4], [9, 4], [7, 9], [-2, 8.8], [-9, 4]]);

export const HEAD = smooth([[7, -4], [11, -8.2], [18, -9.6], [24.5, -6], [26.5, 0], [24, 6], [18, 8.6], [13.5, 8.8], [9, 9], [7, 6], [6.5, 1]]);
export const NECK = smooth([[-5, -7], [3, -5], [11, -5.4], [12, 0], [10, 5], [3, 4.4], [-4, 5.5]]);
export const EAR = 'M14.5,-1.6 Q18.5,-2.6 18,0.4 Q16.5,1.8 14.5,0.6 Z';

export const UPPER_ARM: PartShape = {
  half: 7.5,
  outline: smooth([[-5, -4], [0, -7.6], [6, -7.2], [13, -6.8], [20, -5.4], [27, -4.4], [30, 0], [27, 4.2], [19, 5.6], [10, 6.6], [2, 7.4], [-5, 4]]),
  muscles: {
    shoulders: smooth([[-5, -3.5], [0, -7.3], [6, -6.4], [11, -2.8], [14, 0.4], [9, 4], [2, 7], [-4.6, 3.6]]),
    biceps: smooth([[9.5, -3.4], [13, -6.6], [19, -5.6], [25, -3.4], [22, -1], [15, -0.4]]),
    triceps: smooth([[10, 4.4], [15, 1.4], [22, 1], [26, 2.4], [20, 5.2], [13, 6]]),
  },
  lines: 'M5,-6.6 Q11,-3 13.6,0.6 Q9,3.6 4,6.6',
};

export const FOREARM: PartShape = {
  half: 6,
  outline: smooth([[-4, -3], [0, -4.6], [6, -5.6], [13, -4.6], [20, -3], [24, -2.8], [25, 0], [24, 2.8], [19, 3], [12, 4.6], [5, 5.2], [-1, 4.4], [-4.4, 1.5]]),
  muscles: { forearms: smooth([[1, -3.2], [6, -4.8], [13, -3.8], [20, -2], [18, 1.6], [11, 3.6], [4, 4], [0.6, 1]]) },
};

export const THIGH: PartShape = {
  half: 10.5,
  outline: smooth([[-7, -4], [-2, -8.6], [6, -10.2], [15, -10], [25, -8], [33, -6.2], [39, -4], [40, 1], [37, 5], [30, 6], [21, 7.8], [10, 10], [0, 10.6], [-7, 6]]),
  muscles: {
    quads: smooth([[5, -5], [10, -9.4], [19, -8.6], [28, -6.6], [34, -4.4], [31, -1.6], [21, -0.4], [11, -0.6]]),
    hamstrings: smooth([[8, 5.4], [14, 3], [24, 2], [32, 2.4], [31, 5], [22, 7], [13, 8.8]]),
  },
  lines: 'M12,0.8 Q22,1.6 32,0.2 M34.5,-4.6 Q32.6,-2 35,0.6',
};
/** drawn over the thigh and the shorts, at the back of the hip */
export const GLUTES = smooth([[-8, 3], [-4, 9.6], [4, 11], [11, 9.4], [11, 5], [4, 1], [-4, -0.6]]);
export const SHORTS_LEG = smooth([[-8, -4], [-2, -9.2], [6, -11], [16, -11], [18.5, -6], [19, 2], [18, 9.6], [9, 11], [0, 11.4], [-8, 6]]);

export const SHIN: PartShape = {
  half: 7.5,
  outline: smooth([[-4, -3.5], [2, -5.6], [10, -5], [20, -4], [30, -3], [37, -3], [38, 1], [35, 3.4], [28, 3.6], [20, 6], [11, 8.2], [4, 7], [-2, 5.4], [-5, 1]]),
  muscles: { calves: smooth([[3, 3], [6, 6.8], [12, 7.4], [19, 5.6], [25, 3.2], [19, 1.4], [9, 0.8]]) },
};

/** x runs from heel to toe, y towards the sole */
export const SHOE = smooth([[-6, -3], [-1, -4.6], [4, -3], [10, 0], [15, 1.4], [16, 4], [13, 5], [3, 5], [-5, 5], [-7, 2]]);
export const SOLE = 'M-6.6,3.4 L15.8,3.4 Q16,5.6 13.5,5.6 L-4.8,5.6 Q-7,5.4 -6.6,3.4 Z';
