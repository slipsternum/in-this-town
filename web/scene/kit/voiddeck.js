// The open ground floor of an HDB slab block: the void deck. A grid of rectangular columns and end shear
// walls with a painted dado band, a low soffit with downstand beams, surface conduit and tube-light battens,
// a lift lobby (two stainless lift doors, call buttons, a blank indicator over each door), a glazed notice
// board with blank sheets, a bank of letterboxes, a staircase entry, homogeneous floor tiles with a grated
// drain round the edge. Fixed terrazzo tables with stools, a bench, a bicycle rack and a covered-linkway
// floor are separate pieces. Each function returns a THREE.Group in local space (origin on the ground);
// voidDeck() is built in world coordinates and placed at the origin. No text, numbers or emblems.
import * as THREE from '../../vendor/three/build/three.module.js';
import { flat, planarUV } from './materials.js';
import { rng } from '../lib/rng.js';
import { slabBlock } from './court.js';

// Dimensions (metres). Floor top, soffit and the block's footprint; the open long sides face -z and +z.
export const VD = 0.3;
export const SOFFIT = VD + 3.3;
export const BEAM_D = 0.5;
export const X0 = -25.2, X1 = 25.2, Z0 = -0.4, Z1 = 13.6;
export const COL_X = [-18.0, -10.8, -3.6, 3.6, 10.8, 18.0];
export const COL_Z = [0.2, 6.6, 13.0];
export const CORE = { x0: -7.2, x1: 7.2, z0: 9.4, z1: 13.3 };
export const LIFTS = [-2.6, -0.5];
export const NOTICE = { x: 2.3, y: VD + 1.55, z: CORE.z0 - 0.07 };
export const STAIR = { x0: 4.6, x1: 7.0 };

const M = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; };
const boxAt = (x0, y0, z0, x1, y1, z1, sx = 1, sz = 1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, sx, 1, sz).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const quadY = (x0, z0, x1, z1, y, down = false, step = 0) => new THREE.PlaneGeometry(x1 - x0, z1 - z0, step ? Math.ceil((x1 - x0) / step) : 1, step ? Math.ceil((z1 - z0) / step) : 1).rotateX(down ? Math.PI / 2 : -Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
const segs = (a, b, step = 1) => Math.max(1, Math.ceil(Math.abs(b - a) / step));

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const cache = {};
const memo = (k, f) => cache[k] || (cache[k] = f());

// Materials. Textured ones get planar UVs from the geometry (metres / size) and keep no userData.size.
export const VMAT = {
  // homogeneous floor tiles 300 x 300, warm grey, slight tone per tile, darker joints, faint scuffing
  floor: () => memo('floor', () => { const r = rng(41), S = 512, size = 2.4, n = 8;
    const map = canvasTex(S, S, (g, w, h) => {
      const t = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = 0.95 + r() * 0.08; g.fillStyle = `rgb(${168 * k | 0},${163 * k | 0},${152 * k | 0})`; g.fillRect(i * t, j * t, t, t); }
      for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,55,48' : '230,226,215'},${0.04 + r() * 0.06})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 2); }
      for (let i = 0; i < 40; i++) { const x = r() * w, y = r() * h, rr = 10 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(70,64,55,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
      g.fillStyle = 'rgba(95,90,82,0.75)'; for (let i = 0; i <= n; i++) { g.fillRect(i * t - 1, 0, 2, h); g.fillRect(0, i * t - 1, w, 2); }
    });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0 }); m.userData.uv = size; return m; }),
  // ceramic wall tiles 300 x 600 (stack bond), pale grey, for the lift lobby
  lobbyTile: () => memo('lobbyTile', () => { const r = rng(43), S = 256, size = 1.2;
    const map = canvasTex(S, S, (g, w, h) => {
      const tw = w / 4, th = h / 2;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const k = 0.96 + r() * 0.05; g.fillStyle = `rgb(${206 * k | 0},${205 * k | 0},${199 * k | 0})`; g.fillRect(i * tw, j * th, tw, th); }
      g.fillStyle = 'rgba(150,148,140,0.9)'; for (let i = 0; i <= 4; i++) g.fillRect(i * tw - 1, 0, 2, h); for (let j = 0; j <= 2; j++) g.fillRect(0, j * th - 1, w, 2);
    });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.35, metalness: 0 }); m.userData.uv = size; return m; }),
  // grey terrazzo for the fixed tables, stools and bench top
  terrazzo: () => memo('terrazzo', () => { const r = rng(47), S = 256;
    const map = canvasTex(S, S, (g, w, h) => {
      g.fillStyle = '#9a9890'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) { const c = r(); g.fillStyle = c < 0.4 ? '#e6e2d8' : c < 0.7 ? '#5b5a55' : c < 0.85 ? '#b7a98f' : '#7d8682'; const s = 1 + r() * 3.5; g.fillRect(r() * w, r() * h, s, s * (0.6 + r() * 0.8)); }
    });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.38, metalness: 0 }); m.userData.uv = 0.8; return m; }),
  // grated drain: galvanised bars over a dark channel
  grate: () => memo('grate', () => { const S = 128;
    const map = canvasTex(S, S, (g, w, h) => { g.fillStyle = '#26292a'; g.fillRect(0, 0, w, h); g.fillStyle = '#8b8f90'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h); g.fillRect(0, 0, w, 4); g.fillRect(0, h / 2, w, 3); });
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0.35 }); m.userData.uv = 0.4; return m; }),
  paint: () => flat('#e6e0d1', { rough: 0.9 }),          // cream emulsion, columns and walls above the dado
  dado: () => flat('#7f8f86', { rough: 0.75 }),          // grey-green dado band
  skirt: () => flat('#5c605d', { rough: 0.6 }),          // dark skirting tile
  soffit: () => flat('#efeee8', { rough: 0.95, emissive: '#1c1b18' }), // white soffit; a little self light for the bounce
  concrete: () => flat('#a9a59b', { rough: 0.9 }),
  galv: () => flat('#9ba0a3', { metal: 0.55, rough: 0.45 }),
  steel: () => flat('#c4c8cb', { metal: 0.85, rough: 0.3 }),
  steelDark: () => flat('#8e9397', { metal: 0.8, rough: 0.35 }),
  dark: () => flat('#202325', { rough: 0.4 }),
  tube: () => flat('#f4f2ec', { emissive: '#3a352a', rough: 0.4 }), // switches on with the lamps
  housing: () => flat('#d9dad6', { rough: 0.5 }),
  board: () => flat('#a7ae9f', { rough: 0.95 }),
  alu: () => flat('#b5b9bb', { metal: 0.6, rough: 0.4 }),
  glass: () => memo('glass', () => new THREE.MeshStandardMaterial({ color: '#dfe8ec', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false })),
};
// UVs in metres / the material's tile size
function uv(geo, mat, axis = 'auto') { if (mat.userData.uv) planarUV(geo, mat.userData.uv, axis); return geo; }
// Baked sky occlusion under the slab, as vertex colours: full light at the open long sides, falling to about
// half deep inside; the lift core closes the back behind the lobby, the end walls partly close the ends.
function ao(x, y, z) {
  let d = Math.min(z - Z0, Z1 - z);
  if (x > CORE.x0 - 1.5 && x < CORE.x1 + 1.5 && z < CORE.z0 + 0.05) d = z - Z0;
  d = Math.min(d, Math.min(x - X0, X1 - x) + 2.5);
  const k = 0.5 + 0.5 * Math.exp(-Math.max(0, d) / 2.4);
  return y < VD + 0.25 && d > 0.5 ? k * 0.97 : k;
}
let shading = false;
const vcMats = new Map();
function vc(m) { if (!vcMats.has(m)) { const v = m.clone(); v.vertexColors = true; vcMats.set(m, v); } return vcMats.get(m); }
function add(g, geo, mat, cast = true, axis) {
  uv(geo, mat, axis);
  if (shading) {
    const p = geo.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const k = ao(p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); mat = vc(mat);
  }
  g.add(M(geo, mat, cast));
}

// A painted pier from the floor to the soffit: skirting, dado band to 1.05 m, cream above.
function pier(g, x0, z0, x1, z1, top = SOFFIT) {
  const sx = segs(x0, x1), sz = segs(z0, z1);
  add(g, boxAt(x0 - 0.008, VD, z0 - 0.008, x1 + 0.008, VD + 0.12, z1 + 0.008, sx, sz), VMAT.skirt());
  add(g, boxAt(x0, VD + 0.12, z0, x1, VD + 1.05, z1, sx, sz), VMAT.dado());
  add(g, boxAt(x0, VD + 1.05, z0, x1, top, z1, sx, sz), VMAT.paint());
}
function drain(g, x0, z0, x1, z1) {
  add(g, boxAt(x0, 0.0, z0, x1, VD - 0.05, z1), VMAT.dark(), false);
  add(g, quadY(x0, z0, x1, z1, VD - 0.04), VMAT.grate(), false, 'y');
  const along = x1 - x0 > z1 - z0;
  for (const s of [0, 1]) add(g, along ? boxAt(x0, VD - 0.06, s ? z1 - 0.02 : z0, x1, VD, s ? z1 : z0 + 0.02) : boxAt(s ? x1 - 0.02 : x0, VD - 0.06, z0, s ? x1 : x0 + 0.02, VD, z1), VMAT.galv(), false);
}

// The void deck shell: floor, drains, columns, end walls, soffit, beams, lights, conduit, lift core with
// lifts, call panel, indicators, letterboxes, notice board and the staircase, and the slab block above.
export function voidDeck(o = {}) {
  const g = new THREE.Group(), cols = [];
  shading = true;
  // floor: slab body, tiles, drains round the edge
  add(g, boxAt(X0 - 0.3, 0, Z0 - 0.25, X1 + 0.3, VD - 0.004, Z1 + 0.25), VMAT.concrete(), false);
  add(g, quadY(X0 - 0.3, Z0 - 0.25, X1 + 0.3, Z1 + 0.25, VD, false, 0.8), VMAT.floor(), false, 'y');
  drain(g, X0 - 0.75, Z0 - 0.6, X1 + 0.75, Z0 - 0.25); drain(g, X0 - 0.75, Z1 + 0.25, X1 + 0.75, Z1 + 0.6);
  drain(g, X0 - 0.75, Z0 - 0.25, X0 - 0.3, Z1 + 0.25); drain(g, X1 + 0.3, Z0 - 0.25, X1 + 0.75, Z1 + 0.25);

  // columns 0.5 x 0.8 (long across the block); none in the lift lobby
  for (const x of COL_X) for (const z of COL_Z) {
    if (z === COL_Z[1] && Math.abs(x) < 4) continue;
    if (z === COL_Z[2] && x >= CORE.x0 && x <= CORE.x1) continue;
    pier(g, x - 0.25, z - 0.4, x + 0.25, z + 0.4); cols.push([x, z]);
  }
  // end shear walls with the same dado
  pier(g, X0 + 0.1, 2.0, X0 + 0.35, 11.2); pier(g, X1 - 0.35, 3.0, X1 - 0.1, 10.2);
  for (let z = 2.2; z <= 11.0; z += 0.6) cols.push([X0 + 0.25, z]);
  for (let z = 3.2; z <= 10.0; z += 0.6) cols.push([X1 - 0.25, z]);

  // slab and soffit; downstand beams on the column lines both ways; a drip upstand along the long edges
  add(g, boxAt(X0, SOFFIT, Z0, X1, SOFFIT + 0.3, Z1), VMAT.paint());
  add(g, quadY(X0 + 0.01, Z0 + 0.01, X1 - 0.01, Z1 - 0.01, SOFFIT - 0.002, true, 1.0), VMAT.soffit(), false);
  for (const z of COL_Z) add(g, boxAt(X0, SOFFIT - BEAM_D, z - 0.2, X1, SOFFIT, z + 0.2, segs(X0, X1)), VMAT.soffit());
  add(g, boxAt(X0, SOFFIT - 0.35, Z0, X1, SOFFIT, Z0 + 0.12), VMAT.paint());
  add(g, boxAt(X0, SOFFIT - 0.35, Z1 - 0.12, X1, SOFFIT, Z1), VMAT.paint());
  for (const x of [X0 + 0.2, ...COL_X, X1 - 0.2]) add(g, boxAt(x - 0.18, SOFFIT - BEAM_D, Z0, x + 0.18, SOFFIT, Z1, 1, segs(Z0, Z1)), VMAT.soffit());

  // tube-light battens (1.2 m) in each bay between the beams, with surface conduit linking them
  const bayX = [X0, ...COL_X, X1], lightZ = [3.4, 9.8];
  for (let i = 0; i < bayX.length - 1; i++) {
    const cx = (bayX[i] + bayX[i + 1]) / 2;
    for (const lz of lightZ) {
      if (lz > CORE.z0 - 0.3 && cx > CORE.x0 && cx < CORE.x1) continue;
      add(g, boxAt(cx - 0.62, SOFFIT - 0.07, lz - 0.05, cx + 0.62, SOFFIT - 0.002, lz + 0.05), VMAT.housing());
      add(g, boxAt(cx - 0.6, SOFFIT - 0.085, lz - 0.025, cx + 0.6, SOFFIT - 0.06, lz + 0.025), VMAT.tube(), false);
    }
  }
  for (const lz of lightZ) {
    const segs = lz > CORE.z0 - 0.3 ? [[X0 + 0.3, CORE.x0], [CORE.x1, X1 - 0.3]] : [[X0 + 0.3, X1 - 0.3]];
    for (const [a, b] of segs) add(g, boxAt(a, SOFFIT - 0.03, lz + 0.14, b, SOFFIT - 0.002, lz + 0.17), VMAT.galv(), false);
  }
  // conduit drops on two columns to switch boxes, and on the lobby wall to the fire alarm box
  for (const [x, z] of [[-14.4, 6.6], [14.4, 6.6]]) {
    add(g, boxAt(x + 0.25, VD + 1.35, z - 0.03, x + 0.28, SOFFIT - BEAM_D, z), VMAT.galv(), false);
    add(g, boxAt(x + 0.25, VD + 1.2, z - 0.07, x + 0.33, VD + 1.4, z + 0.04), VMAT.housing(), false);
  }

  // lift core: lobby wall tiled to 2.7 m, painted above; side and back walls painted with the dado
  const cz = CORE.z0;
  add(g, boxAt(CORE.x0, VD, cz, STAIR.x0 - 0.2, VD + 2.7, CORE.z1), VMAT.lobbyTile(), true, 'z');
  add(g, boxAt(CORE.x0, VD + 2.7, cz, STAIR.x0 - 0.2, SOFFIT, CORE.z1), VMAT.paint());
  add(g, boxAt(CORE.x0 - 0.01, VD, cz - 0.01, STAIR.x0 - 0.19, VD + 0.12, cz + 0.2), VMAT.skirt(), false);
  pier(g, STAIR.x0 - 0.2, cz, STAIR.x0, CORE.z1); pier(g, STAIR.x1, cz, CORE.x1, CORE.z1);
  pier(g, STAIR.x0, CORE.z1 - 0.25, STAIR.x1, CORE.z1);
  for (let x = CORE.x0; x <= CORE.x1; x += 0.6) cols.push([x, cz + 0.2]);

  // lifts: brushed stainless doors (two leaves, centre joint), proud architrave, sill, blank indicator
  for (const lx of LIFTS) {
    add(g, boxAt(lx - 0.5, VD, cz - 0.012, lx - 0.004, VD + 2.1, cz), VMAT.steel());
    add(g, boxAt(lx + 0.004, VD, cz - 0.012, lx + 0.5, VD + 2.1, cz), VMAT.steel());
    add(g, boxAt(lx - 0.004, VD, cz - 0.008, lx + 0.004, VD + 2.1, cz), VMAT.dark(), false);
    for (const s of [-1, 1]) add(g, boxAt(lx + s * 0.5 - (s < 0 ? 0.11 : 0), VD, cz - 0.04, lx + s * 0.5 + (s > 0 ? 0.11 : 0), VD + 2.21, cz), VMAT.steelDark());
    add(g, boxAt(lx - 0.61, VD + 2.1, cz - 0.04, lx + 0.61, VD + 2.21, cz), VMAT.steelDark());
    add(g, boxAt(lx - 0.5, VD, cz - 0.12, lx + 0.5, VD + 0.006, cz), VMAT.alu(), false);
    add(g, boxAt(lx - 0.2, VD + 2.36, cz - 0.03, lx + 0.2, VD + 2.5, cz), VMAT.steelDark(), false);
    add(g, boxAt(lx - 0.17, VD + 2.38, cz - 0.033, lx + 0.17, VD + 2.48, cz - 0.03), VMAT.dark(), false);
  }
  // call panel between the lifts: plate with an up and a down button
  const bx = (LIFTS[0] + LIFTS[1]) / 2;
  add(g, boxAt(bx - 0.06, VD + 0.95, cz - 0.012, bx + 0.06, VD + 1.25, cz), VMAT.steel(), false);
  for (const by of [1.15, 1.05]) { const b = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 12).rotateX(Math.PI / 2).translate(bx, VD + by, cz - 0.018); add(g, b, VMAT.steelDark(), false); }

  // letterboxes: a stainless bank proud of the wall, 9 x 10 small doors each with a slot and a lock
  const lb = { x0: -5.2, x1: -3.35, y0: VD + 0.45, y1: VD + 1.95 }, nc = 7, nr = 10;
  add(g, boxAt(lb.x0 - 0.04, lb.y0 - 0.06, cz - 0.3, lb.x1 + 0.04, lb.y1 + 0.06, cz), VMAT.steelDark());
  const dw = (lb.x1 - lb.x0) / nc, dh = (lb.y1 - lb.y0) / nr;
  for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) {
    const x = lb.x0 + i * dw, y = lb.y0 + j * dh;
    add(g, boxAt(x + 0.008, y + 0.008, cz - 0.312, x + dw - 0.008, y + dh - 0.008, cz - 0.3), VMAT.steel(), false);
    add(g, boxAt(x + 0.05, y + dh - 0.04, cz - 0.315, x + dw - 0.05, y + dh - 0.028, cz - 0.312), VMAT.dark(), false);
    add(g, boxAt(x + dw - 0.04, y + 0.03, cz - 0.316, x + dw - 0.025, y + 0.05, cz - 0.312), VMAT.dark(), false);
  }
  for (let x = lb.x0; x <= lb.x1; x += 0.4) cols.push([x, cz - 0.3]);

  // notice board: aluminium-framed glazed case on the lobby wall, a pinboard with blank sheets
  const nb = { x: NOTICE.x, y: NOTICE.y, w: 1.8, h: 1.2 };
  add(g, boxAt(nb.x - nb.w / 2, nb.y - nb.h / 2, cz - 0.07, nb.x + nb.w / 2, nb.y + nb.h / 2, cz), VMAT.alu());
  add(g, boxAt(nb.x - nb.w / 2 + 0.04, nb.y - nb.h / 2 + 0.04, cz - 0.071, nb.x + nb.w / 2 - 0.04, nb.y + nb.h / 2 - 0.04, cz - 0.07), VMAT.board(), false);
  const r = rng(53), sheetCols = ['#f4f2ec', '#f6f1dc', '#e9eef2', '#f3e9e4', '#eef1e6'];
  const sheets = [[-0.62, 0.22, 0.21, 0.297], [-0.36, 0.25, 0.21, 0.297], [-0.08, 0.2, 0.297, 0.42], [0.25, 0.26, 0.21, 0.297], [0.55, 0.22, 0.21, 0.297],
    [-0.6, -0.2, 0.297, 0.21], [-0.27, -0.22, 0.21, 0.297], [0.04, -0.27, 0.21, 0.297], [0.33, -0.18, 0.297, 0.21], [0.62, -0.25, 0.21, 0.297]];
  sheets.forEach(([x, y, w, h], i) => {
    const m = flat(sheetCols[i % sheetCols.length], { rough: 0.85 });
    add(g, boxAt(nb.x + x - w / 2, nb.y + y - h / 2, cz - 0.074 - r() * 0.002, nb.x + x + w / 2, nb.y + y + h / 2, cz - 0.071), m, false);
  });
  g.add(M(boxAt(nb.x - nb.w / 2 + 0.03, nb.y - nb.h / 2 + 0.03, cz - 0.09, nb.x + nb.w / 2 - 0.03, nb.y + nb.h / 2 - 0.03, cz - 0.085), VMAT.glass(), false));
  add(g, boxAt(nb.x + nb.w / 2 - 0.08, nb.y - 0.05, cz - 0.1, nb.x + nb.w / 2 - 0.05, nb.y + 0.05, cz - 0.07), VMAT.steelDark(), false);

  // staircase: a flight of ten risers rising into the core, nosings, galvanised handrails each side
  const sx0 = STAIR.x0, sx1 = STAIR.x1, rise = 0.16, tread = 0.28, zs = cz + 0.5;
  for (let i = 0; i < 10; i++) add(g, boxAt(sx0, VD, zs + i * tread, sx1, VD + (i + 1) * rise, zs + (i + 1) * tread), VMAT.concrete());
  add(g, boxAt(sx0, VD, zs + 10 * tread, sx1, VD + 10 * rise, CORE.z1 - 0.25), VMAT.concrete());
  for (let i = 0; i < 10; i++) add(g, boxAt(sx0, VD + (i + 1) * rise, zs + i * tread - 0.005, sx1, VD + (i + 1) * rise + 0.006, zs + i * tread + 0.04), VMAT.dark(), false);
  for (const hx of [sx0 + 0.06, sx1 - 0.06]) {
    const L = Math.hypot(10 * tread, 10 * rise), a = Math.atan2(10 * rise, 10 * tread);
    const rail = new THREE.CylinderGeometry(0.022, 0.022, L, 8).rotateX(Math.PI / 2 - a).translate(hx, VD + 5 * rise + 0.9, zs + 5 * tread);
    add(g, rail, VMAT.galv());
    for (const k of [0.5, 9.5]) add(g, boxAt(hx - 0.012, VD + (k + 0.5) * rise, zs + k * tread - 0.012, hx + 0.012, VD + (k + 0.5) * rise + 0.9, zs + k * tread + 0.012), VMAT.galv());
  }
  add(g, boxAt(sx0, SOFFIT - 0.6, cz, sx1, SOFFIT, cz + 0.2), VMAT.paint());

  shading = false;
  // the slab block above, its ground floor removed (this kit is its ground floor)
  const blk = slabBlock(X1 - X0, Z1 - Z0, { floors: o.floors ?? 12, groundH: SOFFIT + 0.3, corridor: true, wall: o.wall || '#e4ded0', accent: o.accent || '#9fb0a8' });
  for (const c of [...blk.children]) { c.geometry.computeBoundingBox(); if (c.geometry.boundingBox.max.y + c.position.y <= SOFFIT + 0.31) blk.remove(c); }
  blk.position.set(0, 0, Z0); blk.rotation.y = Math.PI; g.add(blk);

  g.userData.columns = cols;
  return g;
}

// Fixed round terrazzo table (0.9 m) on a pedestal, with four drum stools.
export function stoneTable(o = {}) {
  const g = new THREE.Group(), t = VMAT.terrazzo(), n = o.stools ?? 4, a0 = o.a0 ?? Math.PI / 4;
  add(g, new THREE.CylinderGeometry(0.45, 0.45, 0.06, 24).translate(0, 0.74, 0), t);
  add(g, new THREE.CylinderGeometry(0.42, 0.44, 0.02, 24).translate(0, 0.7, 0), t);
  add(g, new THREE.CylinderGeometry(0.13, 0.2, 0.7, 12).translate(0, 0.35, 0), t);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * Math.PI * 2 / n, x = Math.sin(a) * 0.78, z = Math.cos(a) * 0.78;
    add(g, new THREE.CylinderGeometry(0.17, 0.15, 0.42, 14).translate(x, 0.21, z), t);
    add(g, new THREE.CylinderGeometry(0.18, 0.18, 0.03, 14).translate(x, 0.435, z), t);
  }
  g.userData.keep = 1.25;
  return g;
}

// Bench along a wall: concrete pedestals with a terrazzo seat slab, L long, facing +z.
export function wallBench(L = 3) {
  const g = new THREE.Group();
  add(g, boxAt(-L / 2, 0.4, -0.2, L / 2, 0.46, 0.22), VMAT.terrazzo());
  for (let x = -L / 2 + 0.3; x <= L / 2 - 0.29; x += (L - 0.6) / Math.max(1, Math.round((L - 0.6) / 1.2))) add(g, boxAt(x - 0.12, 0, -0.15, x + 0.12, 0.4, 0.15), VMAT.concrete());
  g.userData.keep = 0.6; g.userData.keepLine = [-L / 2, 0.1, L / 2, 0.1];
  return g;
}

// A plain bicycle (wheels 0.66 m), frame colour hex, standing upright along local z.
function bicycle(hex, lean = 0) {
  const g = new THREE.Group(), fr = flat(hex, { metal: 0.3, rough: 0.45 }), tyre = flat('#1d1e1f', { rough: 0.8 }), st = VMAT.galv();
  const wheel = z => { add(g, new THREE.TorusGeometry(0.31, 0.022, 6, 20).rotateY(Math.PI / 2).translate(0, 0.33, z), tyre); add(g, new THREE.TorusGeometry(0.27, 0.006, 4, 16).rotateY(Math.PI / 2).translate(0, 0.33, z), st, false); };
  wheel(-0.52); wheel(0.52);
  const tube = (a, b, r = 0.016, m = fr) => { const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), L = va.distanceTo(vb); const geo = new THREE.CylinderGeometry(r, r, L, 6); geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize())); geo.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); add(g, geo, m); };
  const bb = [0, 0.3, -0.02], seat = [0, 0.82, -0.2], head = [0, 0.8, 0.36];
  tube(bb, seat); tube(seat, head); tube(bb, head, 0.018); tube(bb, [0, 0.33, -0.52], 0.01); tube(seat, [0, 0.33, -0.52], 0.01); tube(head, [0, 0.33, 0.52], 0.013);
  tube([0, 0.8, 0.36], [0, 0.98, 0.32], 0.014, st); tube([-0.26, 0.98, 0.3], [0.26, 0.98, 0.3], 0.012, st);
  add(g, boxAt(-0.07, 0.86, -0.32, 0.07, 0.9, -0.08), VMAT.dark());
  tube([0, 0.82, -0.2], [0, 0.86, -0.2], 0.012, st);
  g.rotation.z = lean;
  return g;
}
// Bicycle rack: a galvanised rail with wheel loops every 0.6 m along x, rack against a wall at its back;
// bikes lists slot indices and frame colours for parked bicycles (front wheel in the loop).
export function bikeRack(n = 8, bikes = []) {
  const g = new THREE.Group(), L = (n - 1) * 0.6;
  add(g, boxAt(-0.3, 0.02, -0.04, L + 0.3, 0.06, 0.04), VMAT.galv());
  add(g, boxAt(-0.3, 0.02, 0.5, L + 0.3, 0.06, 0.58), VMAT.galv());
  for (let i = 0; i < n; i++) {
    const x = i * 0.6;
    for (const s of [-0.045, 0.045]) add(g, new THREE.TorusGeometry(0.26, 0.012, 5, 12, Math.PI).rotateY(Math.PI / 2).translate(x + s, 0.06, 0.27), VMAT.galv());
  }
  for (const [i, hex, lean] of bikes) { const b = bicycle(hex, lean || 0); b.position.set(i * 0.6, 0, 0.62); g.add(b); }
  g.userData.keepLine = [0, 0.6, L, 0.6];
  return g;
}

// Covered-linkway floor: an in-situ concrete strip L long (along x) by W, rising over its length from the
// footpath to the void deck floor.
export function linkFloor(L, W, y0 = 0.15, y1 = VD) {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(L, W).rotateX(-Math.PI / 2).translate(L / 2, 0, W / 2);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, y0 + (y1 - y0) * p.getX(i) / L);
  geo.computeVertexNormals(); add(g, geo, VMAT.floor(), false, 'y');
  add(g, boxAt(0, 0, -0.08, L, (y0 + y1) / 2, 0), VMAT.concrete(), false); add(g, boxAt(0, 0, W, L, (y0 + y1) / 2, W + 0.08), VMAT.concrete(), false);
  return g;
}
