import './figure.css';
import { muscleList, type Muscle } from '../domain/muscles';
import type { Vec } from './rig';
import { smooth } from './shape';

/** Half a body, as distances from the centre line; each shape is mirrored. */
const BODY: Vec[][] = [
  // torso
  [[0, 28], [5, 30], [8, 35], [17, 38], [22, 44], [20, 56], [16, 70], [14, 82], [16, 94], [18, 104], [10, 110], [0, 110], [-4, 70]],
  // arm
  [[17, 38], [24, 40], [28.5, 48], [29, 60], [32, 72], [34, 86], [34, 98], [30, 99], [27.5, 88], [24.5, 74], [21, 62], [18, 50]],
  // hand
  [[30, 96], [34.5, 97], [36, 104], [34, 111], [31, 110], [29.5, 103]],
  // leg
  [[1, 104], [10, 100], [18, 104], [19, 118], [16.5, 134], [14, 146], [15, 158], [12, 174], [11, 184], [6, 184], [5.5, 172], [3.5, 158], [4, 146], [2, 130], [0.6, 114]],
  // foot
  [[5.5, 182], [11.5, 182], [14, 190], [11, 193], [6, 193], [4.5, 189]],
];

type Shapes = Partial<Record<Muscle, Vec[][]>>;

const SHOULDER: Vec[] = [[17, 39.5], [23.5, 41], [27.5, 48], [26.5, 55], [22, 51.5], [18.4, 45]];
const FOREARM: Vec[] = [[25.4, 73], [30.4, 72], [32.4, 84], [32, 95], [30, 94], [27.6, 84]];

const FRONT: Shapes = {
  chest: [[[1, 44], [8, 41.5], [16, 43.5], [18.6, 50], [15, 57], [7, 59], [1, 56]]],
  shoulders: [SHOULDER],
  biceps: [[[21.5, 55], [26.5, 57], [28, 64], [28, 70], [24.5, 69], [22, 62]]],
  forearms: [FOREARM],
  abs: [
    [[0.8, 61], [6, 61.5], [6.4, 68], [0.8, 68.6]],
    [[0.8, 70.4], [6.4, 70], [6.4, 77], [0.8, 77.6]],
    [[0.8, 79.4], [6.4, 79], [6.6, 87], [4, 95], [0.8, 98]],
  ],
  obliques: [[[8.6, 62], [15, 60], [13.4, 72], [12.4, 83], [13.6, 92], [9, 94], [8.4, 78]]],
  quads: [
    [[9.4, 106], [16.6, 108], [16.8, 120], [14, 136], [10.4, 138], [9, 122]],
    [[2, 112], [7.6, 110], [7.8, 124], [8.6, 138], [5.4, 142], [2.8, 128]],
  ],
  calves: [[[11, 150], [14, 154], [13, 166], [10.8, 170], [10, 160]], [[4.6, 152], [6.4, 154], [7, 164], [5.8, 166]]],
};

const BACK: Shapes = {
  'upper-back': [[[0.8, 32], [4.4, 34], [9, 38.5], [16, 41], [13, 49], [7, 58], [0.8, 66]]],
  shoulders: [SHOULDER],
  triceps: [[[21, 54], [26.8, 57], [29, 66], [27.6, 71], [24, 69], [21.6, 61]]],
  forearms: [FOREARM],
  lats: [[[15, 50], [18.4, 53], [16.4, 66], [12.4, 77], [4, 80], [2, 70], [9, 60]]],
  'lower-back': [[[0.8, 74], [3.4, 82], [10.6, 80], [11, 89], [5, 94], [0.8, 95]]],
  glutes: [[[0.8, 98], [8, 94.5], [15.6, 98], [17, 107], [12, 114], [4, 114.5], [0.8, 110]]],
  hamstrings: [[[2, 118], [8, 117.6], [8.2, 130], [7, 142], [4.6, 143], [2.8, 130]], [[9.8, 117], [16.8, 115], [16, 128], [12.8, 143], [9.8, 141]]],
  calves: [[[4.6, 150], [8.6, 149], [9, 163], [6.8, 169], [4.8, 160]], [[10, 149], [13.6, 150], [14, 161], [11.4, 168], [10, 162]]],
};

function Mirrored({ d, ...rest }: { d: string; className?: string; 'data-muscle'?: string }) {
  return (
    <>
      <path d={d} {...rest} />
      <path d={d} transform="scale(-1 1)" {...rest} />
    </>
  );
}

function Body({ x, shapes, main, helping }: { x: number; shapes: Shapes; main: Muscle[]; helping: Muscle[] }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <ellipse className="map-body" cx={0} cy={17} rx={8.6} ry={11.5} />
      {BODY.map((pts, i) => (
        <Mirrored key={i} d={smooth(pts)} className="map-body" />
      ))}
      {(Object.entries(shapes) as [Muscle, Vec[][]][]).flatMap(([m, list]) =>
        list.map((pts, i) => (
          <Mirrored
            key={`${m}${i}`}
            d={smooth(pts)}
            data-muscle={m}
            className={main.includes(m) ? 'map-main' : helping.includes(m) ? 'map-helping' : 'map-idle'}
          />
        )),
      )}
    </g>
  );
}

/** Front and back of the body with the worked muscles lit up. */
export function BodyMap({ main, helping = [], label }: { main: Muscle[]; helping?: Muscle[]; label?: string }) {
  const worked = `Muscles worked: ${muscleList(main)}${helping.length ? `. Also helping: ${muscleList(helping)}` : ''}`;
  return (
    <svg className="body-map" viewBox="0 0 170 200" role="img" aria-label={label ?? worked}>
      <Body x={42} shapes={FRONT} main={main} helping={helping} />
      <Body x={128} shapes={BACK} main={main} helping={helping} />
    </svg>
  );
}
