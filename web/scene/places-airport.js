// Airport departure hall, check-in row, in the shape of PLACES.court. Coordinates: metres, y up. The
// glazed kerbside wall runs along x = -30 with doors at z = 2 and z = 14. The check-in island runs along x
// (x -16 to 9.2) with its counter front at z = -2.5 facing +z: the six counters towards the glass are open,
// the six nearer the camera are shut. In front of the open counters: the queue snake and the self-service
// kiosks; bag-drop units in front of the shut ones. Behind the queue (+z): the hall floor and a seating
// cluster. The concourse walkway runs along the glass. The wide camera stands at the +x, +z corner and looks
// down the counter row towards the glass.
import * as AP from './kit/airport.js';

const PI = Math.PI;
const IX = -16, IZ = -2.5; // island: first counter edge, counter front line
const atPlace = [{ x0: -15.6, x1: 3.2, z0: -1.4, z1: 8.6 }];
const behind = [{ x0: -16, x1: 10, z0: 9.6, z1: 18.5 }];
const concourse = [{ x0: -28.2, x1: -22.8, z0: -1.5, z1: 26 }];

// queue snake: four switchback lanes in front of the open counters, entry at the +x end
const QX0 = -15.2, QX1 = -5.0, qz = [0.2, 1.6, 3.0, 4.4];
const queue = [
  [[QX0, -0.9], [QX0, qz[3]]],
  [[QX0, qz[3]], [QX1 + 1.4, qz[3]]],
  ...qz.slice(0, 3).map((z, i) => (i % 2 ? [[QX0 + 1.4, z], [QX1, z]] : [[QX0, z], [QX1 - 1.4, z]])),
  [[QX1, -0.9], [QX1, qz[2]]],
];

export const airport = {
  name: 'Airport departure hall',
  indoor: true,
  walk: [{ x0: -30, z0: -14, x1: 30, z1: 28, y: 0, kind: 'floor' }],
  items: [
    [AP.hall, [{ x0: -30, x1: 30, z0: -14, z1: 28, ch: 13, doors: [2, 14, 26], carpet: [-19, -1.6, 12, 19] }], 0, 0, 0, 0],
    [AP.checkinIsland, [{ n: AP.COUNTERS, pitch: 2.1, closed: 6 }], IX, IZ, 0, 0],
    [AP.hangingSign, [{ w: 5.6, y: 7.0, k: 0 }], -3.4, IZ - 1.9, 0, 0],
    [AP.hangingSign, [{ w: 4.4, y: 6.4, k: 0 }], IX - 1.4, IZ - 1.9, PI / 2, 0],
    [AP.fidsBoard, [{ w: 7.2, y0: 2.6 }], -21.5, 8.5, PI / 2, 0],
    ...queue.map(seg => [AP.queueLine, [seg], 0, 0, 0, 0]),
    ...[-14.6, -13.2, -11.8, -10.4, -9.0, -7.6].map(x => [AP.kiosk, [], x, 7.0, 0, 0]),
    [AP.postSign, [{ k: 2 }], -16.2, 7.4, 0.4, 0],
    ...[-2.6, -0.4, 1.8].map(x => [AP.bagDrop, [], x, 6.2, 0, 0]),
    [AP.postSign, [{ k: 3 }], -4.2, 8.2, 0.2, 0],
    [AP.noticeStand, [], 5.6, 4.2, 0.75, 0],
    ...[-18, -6, 6, 18].map(x => [AP.column, [{ h: 13 }], x, -10, 0, 0]),
    ...[-24, -24, -24].map((x, i) => [AP.column, [{ h: 13 }], x, [-6, 10.8, 22][i], 0, 0]),
    ...[-4, 12].map(x => [AP.column, [{ h: 13 }], x, 23, 0, 0]),
    // seating cluster behind the queue
    ...[[-12, 12.8], [-12, 15.6], [-5.5, 12.8], [-5.5, 15.6]].map(([x, z]) => [AP.beamSeats, [{ n: 5, double: true }], x, z, 0, 0]),
    // trolleys: a nested row by the kerbside doors and a few loose, some loaded
    [AP.trolley, [{ count: 7 }], 15.8, 9.6, 0, 0],
    [AP.trolley, [{ count: 5 }], -25.4, 18.2, PI / 2, 0],
    [AP.trolley, [{ load: 1 }], -1.2, 9.4, 2.4, 0],
    [AP.trolley, [{ load: 2 }], 7.6, 2.4, 1.2, 0],
    [AP.trolley, [{ load: 3 }], -17.6, 4.2, -0.3, 0],
    [AP.trolley, [{}], 10.6, 12.4, 0.5, 0],
    // suitcases standing in the queue and by the seats
    ...[[-13.6, 0.9, 1, 0.3], [-10.2, 0.9, 3, 1.2], [-7.4, 2.3, 2, 0.2], [-12.4, 3.7, 1, 2.0], [-8.2, 3.7, 3, 0.7], [-13.9, 2.3, 2, 1.4],
      [-9.0, 11.6, 1, 0.4], [-3.4, 11.6, 2, 2.2], [-14.6, 17.0, 3, 0.1], [0.6, 8.6, 1, 0.9], [-6.2, 9.4, 3, 2.6]]
      .map(([x, z, k, yaw]) => [AP.suitcase, [{ k }], x, z, yaw, 0]),
  ],
  stand: [
    { ...atPlace[0], y: 0, kind: 'floor' }, { ...behind[0], y: 0, kind: 'floor' }, { ...concourse[0], y: 0, kind: 'floor' },
  ],
  notice: { x: 5.6, z: 4.2, y: 1.32, yaw: 0.75 },
  centre: [-5, 4],
  // in the queue lane and at the kiosks in front of the open counters; the seats and hall floor behind the
  // queue; the concourse along the glass. Arrivals come through the kerbside doors (x = -31) and along the
  // concourse from the far end of the hall.
  zones: {
    at_the_place: { rects: atPlace, gate: [-4.2, 8.8, 6.2] },
    lives_beside: { rects: behind, from: 26.5 },
    passing_through: { rects: concourse, fromX: 31 },
    everywhere: { rects: [...atPlace, ...behind, ...concourse] },
  },
  camBounds: { x0: -29, x1: 29, z0: -1.8, z1: 27.5, y0: 0.45, y1: 11 },
  light: {
    keyDir: [-10, 6.5, 3.5], target: [-4, 0, 4], extent: 34, indoor: true,
    // daylight from the glass (cool key), warm downlight fill from the ceiling
    mood: ({ scene, hemi, key, fill, rim }) => {
      scene.background.set('#d9d3c8'); scene.fog.color.set('#d9d3c8'); scene.fog.near = 45; scene.fog.far = 160;
      hemi.color.set('#ffe6c2'); hemi.groundColor.set('#6d5f50'); hemi.intensity = 0.95;
      key.color.set('#e4eeff'); key.intensity = 2.3;
      fill.color.set('#ffd29a'); fill.intensity = 0.5; fill.position.set(6, 10, 8);
      rim.color.set('#dfe9ff'); rim.intensity = 0.55;
      scene.environmentIntensity = 0.5;
    },
  },
  cameras: {
    wide: { pos: [17.5, 3.0, 15.5], look: [-8, 1.3, 1.5], mm: 22 },
    wideCourt: { pos: [24, 11, 25], look: [-7, 0, 2], mm: 20 },
    widePortrait: { pos: [9.0, 3.0, 13.5], look: [-6, 1.5, 2.5], mm: 18 },
  },
};
