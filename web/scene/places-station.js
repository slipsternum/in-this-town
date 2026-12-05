// Underground station concourse, in the shape of PLACES.court. Coordinates: metres, y up. The unpaid side
// lies at -z: people gather in front of the fare gate row (z = -1.5) and the ticketing machines; the paid
// walkway runs along x behind the gates; at the back (+z) the escalator bank rises towards +x into a
// ceiling well, with the waiting area and its benches to its left. The wide camera stands on the unpaid
// side looking +z over the gates towards the escalators.
import * as ST from './kit/station.js';
import * as SG from './kit/station-signs.js';
import { bench, bin } from './kit/furniture.js';

const PI = Math.PI;
const H = 6.4; // concourse to upper level
const lanes = [-4.05, -3.15, -2.25, -1.35, -0.45, 0.45, 1.35, 2.25, 3.15, 4.05];
const ESC_X = 2.0, ESC_Z = 6.4; // lower comb line and the bank's front face
const atPlace = [{ x0: -9.5, x1: 10.5, z0: -6.0, z1: -2.9 }];
const cabinets = [...lanes.map(c => c - 0.42), lanes[lanes.length - 1] + 0.42, 5.315, 6.485];
// the paid walkway behind the gates, and the unpaid crossing in front of the queue (people cutting across
// from Exit A to Exit B)
const walk = [{ x0: -14, x1: 14, z0: -0.2, z1: 3.6 }, { x0: -12, x1: 12, z0: -8.4, z1: -6.6 }];
const waiting = [{ x0: -16, x1: -2.4, z0: 4.6, z1: 11.6 }];

export const station = {
  name: 'Underground station concourse',
  indoor: true,
  walk: [{ x0: -30, z0: -14, x1: 30, z1: 14, y: 0, kind: 'floor' }],
  items: [
    [ST.hall, [{ x0: -30, x1: 30, z0: -14, z1: 14, ch: 5.0, openings: [[-9.5, -5.5], [0.0, 3.6]], service: [-0.2, 3.6],
      well: { x0: ESC_X + 2.2, x1: ESC_X + 16.6, z0: ESC_Z - 0.2, z1: 13.8, top: H, slab: ESC_X + 13.6, slabSide: 1 },
      tactile: [[5.75, -13.4, 6.05, -2.4], [5.75, -0.6, 6.05, 1.95], [-20, 1.65, 6.05, 1.95], [-20.15, 1.95, -19.85, 8.4]] }], 0, 0, 0, 0],
    [ST.escalatorBank, [{ H, count: 3, stair: true }], ESC_X, ESC_Z, PI, 0.012],
    [ST.fareGates, [{ lanes, wide: [5.9, 0.95], x0: -14, x1: 14 }], 0, -1.5, 0, 0],
    [ST.ticketMachine, [], 9.6, -2.3, PI, 0], [ST.ticketMachine, [], 10.65, -2.3, PI, 0],
    [SG.serviceCounter, [], -8.2, -1.5, PI, 0],
    [SG.signage, [{ ch: 5.0, z0: -14, z1: 14, cabinets }], 0, 0, 0, 0],
    [SG.queueMarks, [lanes, 0.6, 2.4], 0, -4.82, PI, 0],
    [SG.contactShadows, [[...cabinets.map(x => [x, -1.5, 0.6, 2.4]), ...[-24, -15, -6, 15, 24].map(x => [x, 4.4, 1.6, 1.6]), [-22, -6, 1.6, 1.6], [22, -6, 1.6, 1.6],
      [10.1, -2.5, 2.8, 1.2], [-8.2, -1.4, 4.6, 3.2], [-20, 10.2, 3.6, 3.6], [0, -13.7, 62, 1.4], [0, 13.7, 62, 1.4], [-29.7, 0, 1.4, 30], [29.7, 0, 1.4, 30]]], 0, 0, 0, 0],
    ...[[-10.9, -3.1], [8.6, -3.0], [-13, -3.0], [-1.6, 4.0]].map(([x, z]) => [bin, [{ color: '#5d6266' }], x, z, 0, 0]),
    [bench, [{ kind: 'slab', L: 2.4 }], -18, -12.8, 0, 0],
    [ST.noticeStand, [], 7.4, -3.2, PI + 0.35, 0],
    [ST.infoTotem, [], -12.2, -2.75, PI, 0],
    [ST.liftShaft, [{ w: 2.6, d: 2.6, h: 5.0 }], -20, 10.2, PI, 0],
    ...[-24, -15, -6, 15, 24].map(x => [ST.column, [{ h: 5.0 }], x, 4.4, 0, 0]),
    ...[-22, 22].map(x => [ST.column, [{ h: 5.0 }], x, -6, 0, 0]),
    ...[-25, -11.5, -7].flatMap(x => [[bench, [{ kind: 'slab', L: 2.4 }], x, 7.4, 0, 0], [bench, [{ kind: 'slab', L: 2.4 }], x, 8.3, PI, 0]]),
    [bench, [{ kind: 'slab', L: 2.4 }], -16, 13.3, PI, 0],
  ],
  stand: [
    { ...atPlace[0], y: 0, kind: 'floor' }, { ...walk[0], y: 0, kind: 'floor' }, { ...walk[1], y: 0, kind: 'floor' }, { ...waiting[0], y: 0, kind: 'floor' },
  ],
  notice: { x: 7.4, z: -3.2, y: 1.32, yaw: PI + 0.35 },
  centre: [0, -1],
  // in front of the gates and machines; the waiting area by the escalators; the paid walkway. People coming
  // out to the notice pass through the gate lane at x = 0.45.
  zones: {
    at_the_place: { rects: atPlace, gate: [0.45, 1.0, -2.6] },
    lives_beside: { rects: waiting, from: 12.6 },
    passing_through: { rects: walk, fromX: 31.5 },
    everywhere: { rects: [...atPlace, ...walk, ...waiting] },
  },
  camBounds: { x0: -29, x1: 29, z0: -13.6, z1: 13.6, y0: 0.45, y1: 4.5 },
  light: { keyDir: [2.5, 10, -3], target: [0, 0, 0], extent: 30, indoor: true },
  cameras: {
    wide: { pos: [-2.0, 3.3, -13.3], look: [0.6, 1.45, 0.5], mm: 22 },
    wideCourt: { pos: [-2.0, 3.3, -13.3], look: [0.6, 1.45, 0.5], mm: 22 },
    widePortrait: { pos: [0.5, 3.6, -6.0], look: [0.5, 1.1, 3.0], mm: 18 },
  },
};
