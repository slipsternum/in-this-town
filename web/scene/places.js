// Places, described as data and built from the kit. A place lists ground bands (KitScene.bands), placed
// items (kit function name, arguments, position, yaw), where the crowd may stand, and the camera set-ups.
// Coordinates: metres, y up; the court lies at -z, the crowd stands outside it at +z, and the wide camera
// looks from above the court towards +z, so people who face the court face the camera.
import { KitScene } from './kit/layout.js';
import * as GR from './kit/ground.js';
import * as PL from './kit/plants.js';
import * as FU from './kit/furniture.js';
import * as CO from './kit/court.js';
import { airport } from './places-airport.js';
import { station } from './places-station.js';
import { voiddeck } from './places-voiddeck.js';

const KIT = {
  bench: FU.bench, bin: FU.bin, railing: FU.railing, lampPost: FU.lampPost, bollard: FU.bollard, coveredWalkway: FU.coveredWalkway,
  tree: PL.tree, treePit: PL.treePit, shrubs: PL.shrubs, hedge: PL.hedge,
  courtSlab: CO.courtSlab, meshFence: CO.meshFence, hoopPost: CO.hoopPost, noticeBoard: CO.noticeBoard, floodLight: CO.floodLight, slabBlock: CO.slabBlock, plinth: CO.plinth,
};
const F = GR.FOOT_H;
const PI = Math.PI;

// An estate multipurpose hard court: painted court slab inside a low railing on the residents' side and a
// high mesh fence at the ends, flood lights, a basketball post at each end, a notice board by the entrance,
// a paved apron with benches facing the court, a grass verge with trees and path lamps, a covered walkway,
// and two plain residential slab blocks close by.
export const PLACES = {
  court: {
    name: 'Estate multipurpose court',
    bands: { x0: -30, x1: 30, z0: -1, list: [
      { kind: 'footpath', w: 5.2, type: 'insitu' },
      { kind: 'verge', w: 4.8, items: [{ fn: 'lampPost', args: [{ kind: 'ped' }], every: 16, offset: 6, at: 0.5, skip: [[-26, 2]] }] },
      { kind: 'footpath', w: 3.4, type: 'insitu' },
      { kind: 'verge', w: 3.6 },
      { kind: 'footpath', w: 2.0, type: 'insitu' },
      { kind: 'verge', w: 3.2 },
    ] },
    items: [
      ['courtSlab', [30, 16], -15, -17, 0, 0],
      ['railing', [13.4, { h: 1.0, post: 1.5, color: '#3d4b45', bar: 0.13 }], -15, -1, 0, 0.02],
      ['railing', [13.4, { h: 1.0, post: 1.5, color: '#3d4b45', bar: 0.13 }], 1.6, -1, 0, 0.02],
      ['meshFence', [16, { h: 3.6 }], -15, -1, PI / 2, 0],
      ['meshFence', [16, { h: 3.6 }], 15, -17, -PI / 2, 0],
      ['meshFence', [30, { h: 3.6 }], -15, -17, 0, 0],
      ['hoopPost', [], -14.7, -9, PI / 2, 0.06],
      ['hoopPost', [], 14.7, -9, -PI / 2, 0.06],
      ['floodLight', [], -15.6, -0.5, 2.5, 0], ['floodLight', [], 15.6, -0.5, -2.5, 0],
      ['floodLight', [], -15.6, -17.5, 0.6, 0], ['floodLight', [], 15.6, -17.5, -0.6, 0],
      ['noticeBoard', [], 7.4, 0.05, -2.45, F],
      ['bench', [{ kind: 'back' }], -8.5, 3.7, PI, F], ['bench', [{ kind: 'back' }], -4.6, 3.7, PI, F],
      ['bench', [{ kind: 'back' }], 6.2, 3.7, PI, F], ['bench', [{ kind: 'back' }], 10.1, 3.7, PI, F],
      ['bin', [], -6.55, 3.75, 0, F], ['bin', [], 12.0, 3.75, 0, F],
      ['coveredWalkway', [48, { W: 3.4, bay: 6, fascia: '#7d8f86' }], -24, 9.0, 0, F],
      ['bench', [{ kind: 'slab', L: 2.4 }], -3, 11.85, PI, F], ['bench', [{ kind: 'slab', L: 2.4 }], 5, 11.85, PI, F],
      ['tree', ['rain', { seed: 31, scale: 0.72 }], -19, 6.2, 0, F - 0.02], ['tree', ['rain', { seed: 47, scale: 0.68 }], 18.5, 6.6, 0, F - 0.02],
      ['tree', ['angsana', { seed: 12, scale: 0.6 }], -12.5, 15.5, 0, F - 0.02], ['tree', ['angsana', { seed: 19, scale: 0.6 }], 12, 15.6, 0, F - 0.02],
      ['tree', ['young', { seed: 7 }], 13.6, 7.3, 0, F - 0.02], ['tree', ['young', { seed: 9 }], -14, 7.2, 0, F - 0.02],
      ['shrubs', [6, 1.2, { y: F, seed: 3 }], -27, 4.6, 0, 0], ['shrubs', [6, 1.2, { y: F, seed: 5 }], 21, 4.6, 0, 0],
      ['slabBlock', [66, 12, { floors: 12, corridor: true, wall: '#e3ddcf', accent: '#a6b6bb' }], 0, 21.2, PI, 0],
      ['slabBlock', [48, 11, { floors: 10, wall: '#ddd6c6', accent: '#b9aa94' }], -36, -6, PI / 2, 0],
      ['slabBlock', [40, 11, { floors: 11, corridor: true, wall: '#e0dbd0', accent: '#9fb0a6' }], 8, -42, 0, 0],
    ],
    // where people may stand: rectangles in priority order (front first); seats and lean spots come from items
    stand: [
      { x0: -16.5, x1: 16.5, z0: -0.45, z1: 4.0, y: F, kind: 'apron' },
      { x0: -16.5, x1: 16.5, z0: 4.3, z1: 8.8, y: F - 0.02, kind: 'verge' },
      { x0: -16.5, x1: 16.5, z0: 9.3, z1: 12.1, y: F, kind: 'walkway' },
    ],
    leanFrom: { z: -0.58, yaw: PI }, // lean spots on the court railing
    notice: { x: 7.4, z: 0.05, y: F + 1.55, yaw: -2.45 },
    centre: [0.5, 3.5],
    // zones by stake: on the court; by the block (the covered walkway in front of the flats); along the
    // footpaths and by the notice board. `everywhere` is used when no resident has a stake.
    zones: {
      at_the_place: { rects: [{ x0: -11, x1: 5.5, z0: -10.5, z1: -2.6 }], gate: [0, 0.4, -2.2] },
      lives_beside: { rects: [{ x0: -15.5, x1: 15.5, z0: 9.7, z1: 12.0 }], from: 15.0 },
      passing_through: { rects: [{ x0: -16, x1: 16, z0: -0.2, z1: 3.6 }, { x0: -16, x1: 16, z0: 4.8, z1: 8.4 }], fromX: 19.5 },
      everywhere: { rects: [{ x0: -11, x1: 5.5, z0: -10.5, z1: -2.6 }, { x0: -16, x1: 16, z0: -0.2, z1: 3.6 }, { x0: -16, x1: 16, z0: 4.8, z1: 8.4 }, { x0: -15.5, x1: 15.5, z0: 9.7, z1: 12.0 }] },
    },
    // the opening ball game: two a side across x = netX at the court's east end, clear of the court zone
    vignette: { netX: 10.2, players: [[7.4, -4.8], [7.2, -8.2], [13.0, -5.0], [13.2, -8.0]] },
    // free camera box: above ground, inside the estate, in front of the blocks
    camBounds: { x0: -28, x1: 28, z0: -16, z1: 14.4, y0: 0.45, y1: 14 },
    light: { keyDir: [9, 4.6, -4.2], target: [0, 0, 2], extent: 24 },
    cameras: {
      wide: { pos: [3.6, 4.4, -8.6], look: [0.4, 0.9, 4.6], mm: 28 },
      wideCourt: { pos: [2.5, 9.2, -19.5], look: [0.4, 0.4, 0.5], mm: 24 },
      widePortrait: { pos: [1.8, 5.2, -7.5], look: [0.4, 1.2, 4.6], mm: 22 },
    },
  },
};
PLACES.airport = airport;
PLACES.station = station;
PLACES.void_deck = voiddeck;

export function buildPlace(name = 'court') {
  const P = PLACES[name] || PLACES.court;
  const S = new KitScene(), K = { ...KIT, ...(P.kit || {}) }; // a place may bring its own kit functions
  if (P.bands) S.bands(P.bands.x0, P.bands.x1, P.bands.z0, P.bands.list.map(b => ({ ...b, items: (b.items || []).map(it => ({ ...it, fn: () => K[it.fn](...(it.args || [])) })) })));
  for (const w of P.walk || []) S.walk.push(w);
  const objs = {};
  for (const [fn, args, x, z, yaw, y] of P.items) {
    const f = typeof fn === 'function' ? fn : K[fn], k = typeof fn === 'function' ? fn.name : fn;
    (objs[k] = objs[k] || []).push(S.place(f(...args), x, z, yaw, y));
  }
  // the railing's lean spots: the kit puts them on the +z side facing -z, which is the residents' side here
  return { P, S, objs };
}
