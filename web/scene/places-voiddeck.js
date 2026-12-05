// The void deck of an HDB slab block, described as data in the shape of PLACES.court: the open ground floor
// with its lift lobby and notice board, tables and stools under the block, a covered linkway out to the
// footpath, grass, trees and a neighbouring block. Coordinates: metres, y up; the block's long open side
// faces -z, where the footpath runs and the wide camera stands looking in (+z).
import * as GR from './kit/ground.js';
import * as PL from './kit/plants.js';
import * as FU from './kit/furniture.js';
import * as CO from './kit/court.js';
import * as VK from './kit/voiddeck.js';

const F = GR.FOOT_H;
const PI = Math.PI;
const { VD } = VK;

export const voiddeck = {
  name: 'Void deck and lift lobby',
  // kit functions this place uses beyond the shared kit
  kit: {
    voidDeck: VK.voidDeck, stoneTable: VK.stoneTable, wallBench: VK.wallBench, bikeRack: VK.bikeRack, linkFloor: VK.linkFloor,
    verge: GR.verge, coveredWalkway: FU.coveredWalkway, bin: FU.bin, tree: PL.tree, shrubs: PL.shrubs, slabBlock: CO.slabBlock,
  },
  // outside the open front: grass, the footpath, a grass strip up to the void deck's edge drain
  bands: { x0: -80, x1: 80, z0: -45, list: [
    { kind: 'verge', w: 38 },
    { kind: 'footpath', w: 2.6, type: 'insitu' },
    { kind: 'verge', w: 3.4 },
  ] },
  items: [
    ['voidDeck', [{ floors: 12 }], 0, 0, 0, 0],
    ['verge', [160, 30], -80, VK.Z1 + 0.6, 0, 0],
    ['verge', [54.05, 15.2], -80, -1.0, 0, 0], ['verge', [54.05, 15.2], VK.X1 + 0.75, -1.0, 0, 0],
    // covered linkway from the footpath to the void deck
    ['coveredWalkway', [3.75, { W: 3.0, bay: 6, fascia: '#7d8f86' }], 12.2, -0.65, PI / 2, 0],
    ['linkFloor', [3.75, 3.0, VD, F + 0.01], 12.2, -0.65, PI / 2, 0],
    // under the block: fixed tables, benches, bicycles, a bin by the lifts
    ['stoneTable', [], -18.2, 3.7, 0, VD], ['stoneTable', [{ a0: 0.3 }], -11.0, 4.0, 0, VD], ['stoneTable', [{ a0: 0.6 }], -17.8, 9.6, 0, VD],
    ['stoneTable', [{ a0: 0.15 }], 11.2, 3.7, 0, VD],
    ['wallBench', [3.6], -24.55, 6.6, PI / 2, VD], ['wallBench', [2.4], -7.62, 11.4, -PI / 2, VD],
    ['bikeRack', [9, [[1, '#4a5a6a'], [2, '#7a2e2a', 0.03], [5, '#2f3f35'], [6, '#8c8c86', -0.03], [8, '#3b3f63']]], 24.8, 4.0, -PI / 2, VD],
    ['bin', [], 3.5, 9.0, 0, VD],
    // planting along the front edge, trees on the grass, the neighbouring blocks
    ['shrubs', [10, 1.0, { y: F, seed: 3 }], -25.6, -2.3, 0, 0], ['shrubs', [9.6, 1.0, { y: F, seed: 5 }], 16.2, -2.3, 0, 0],
    ['tree', ['rain', { seed: 31, scale: 0.75 }], -22, -11.5, 0, F - 0.02], ['tree', ['rain', { seed: 47, scale: 0.7 }], 24, -12.5, 0, F - 0.02],
    ['tree', ['young', { seed: 7 }], -15.5, -8.6, 0, F - 0.02], ['tree', ['young', { seed: 9 }], 17.5, -8.6, 0, F - 0.02],
    ['tree', ['angsana', { seed: 12, scale: 0.62 }], -17, 19.5, 0, F - 0.02], ['tree', ['angsana', { seed: 19, scale: 0.6 }], -2, 21, 0, F - 0.02],
    ['tree', ['rain', { seed: 23, scale: 0.65 }], 13, 20, 0, F - 0.02], ['tree', ['columnar', { seed: 5 }], 29, 6, 0, F - 0.02], ['tree', ['columnar', { seed: 6 }], -30, 8, 0, F - 0.02],
    ['slabBlock', [60, 12, { floors: 12, corridor: false, wall: '#ddd6c6', accent: '#b9aa94' }], 6, 31, PI, 0],
    ['slabBlock', [44, 11, { floors: 11, corridor: true, wall: '#e0dbd0', accent: '#a6b3b9' }], -50, 2, PI / 2, 0],
  ],
  // walkable surfaces the shared bands do not cover: the void deck floor and the linkway
  walk: [
    { x0: VK.X0 - 0.3, z0: VK.Z0 - 0.25, x1: VK.X1 + 0.3, z1: VK.Z1 + 0.25, y: VD, kind: 'deck' },
    { x0: 12.2, z0: -4.4, x1: 15.2, z1: -0.65, y: 0.22, kind: 'linkway' },
  ],
  stand: [
    { x0: -6.4, x1: 4.2, z0: 5.0, z1: 8.8, y: VD, kind: 'lobby' },
    { x0: -23.6, x1: 23.0, z0: 1.0, z1: 9.0, y: VD, kind: 'deck' },
    { x0: -24, x1: 24, z0: -6.7, z1: -4.7, y: F, kind: 'footpath' },
  ],
  notice: { x: VK.NOTICE.x, z: VK.NOTICE.z, y: VK.NOTICE.y, yaw: PI },
  centre: [0, 3],
  // zones by stake: the lift lobby in front of the notice board; the tables under the block; the footpath,
  // the grass strip and the linkway outside. `entries` are the ways in (waypoints, then the person's spot):
  // out of the lifts, down the stairs, along the footpath, in from the linkway or the block's ends.
  zones: {
    at_the_place: { rects: [{ x0: -6.4, x1: 4.2, z0: 5.0, z1: 8.8 }],
      entries: [[[VK.LIFTS[0], 9.3], [VK.LIFTS[0], 8.4]], [[VK.LIFTS[1], 9.3], [VK.LIFTS[1], 8.4]], [[5.8, 11.4], [5.8, 8.9]], [[13.7, -4.0], [13.7, 2.0], [6.0, 4.5]]] },
    lives_beside: { rects: [{ x0: -23.6, x1: -8.0, z0: 1.0, z1: 11.8 }, { x0: 8.0, x1: 23.0, z0: 1.0, z1: 9.0 }],
      entries: [[[VK.LIFTS[0], 9.3], [-4.0, 7.8], [-9.5, 7.8]], [[VK.LIFTS[1], 9.3], [3.0, 7.8], [9.5, 7.8]], [[-31, 13.0], [-24.0, 12.4]], [[13.7, -4.0], [13.7, 1.5]]] },
    passing_through: { rects: [{ x0: -24, x1: 24, z0: -6.7, z1: -4.7 }, { x0: -14, x1: 11.6, z0: -4.0, z1: -1.4 }, { x0: 12.6, x1: 14.8, z0: -4.2, z1: -1.0 }],
      entries: [[[-34, -5.8], [-16, -5.8]], [[34, -5.6], [16, -5.6]], [[13.7, 4.0], [13.7, -1.2]]] },
    everywhere: { rects: [{ x0: -6.4, x1: 4.2, z0: 5.0, z1: 8.8 }, { x0: -23.6, x1: -8.0, z0: 1.0, z1: 11.8 }, { x0: 8.0, x1: 23.0, z0: 1.0, z1: 9.0 }, { x0: -24, x1: 24, z0: -6.7, z1: -4.7 }, { x0: -14, x1: 11.6, z0: -4.0, z1: -1.4 }] },
  },
  // free camera box; under the slab the camera stays below the beams
  camBounds: { x0: -38, x1: 38, z0: -27, z1: 24, y0: 0.45, y1: 14,
    roof: { x0: VK.X0 - 0.3, x1: VK.X1 + 0.3, z0: VK.Z0 - 0.2, z1: VK.Z1 + 0.2, y: VK.SOFFIT - VK.BEAM_D - 0.25 } },
  light: { keyDir: [-7, 6.5, -9], target: [0, 0, 3], extent: 30 },
  cameras: {
    wide: { pos: [0.4, 4.3, -15.5], look: [0, 0.9, 5.0], mm: 28 },
    overview: { pos: [-13, 7.5, -24], look: [0, 1.0, 3], mm: 24 },
    widePortrait: { pos: [0.3, 3.4, -11], look: [0, 1.2, 6], mm: 22 },
  },
};
