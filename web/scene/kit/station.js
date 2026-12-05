// Underground station kit: the platform hall of an island platform, a bank of escalators with a fixed
// stair rising to the concourse through a ceiling well, platform screen doors, clad columns, a glass lift
// shaft, a blank information totem and a blank notice stand. Each function returns a THREE.Group in local
// space (origin on the floor, +z = front) with the userData conventions of furniture.js (keep radii,
// keepLine). No text, logos, line colours or emblems anywhere.
import * as THREE from '../../vendor/three/build/three.module.js';
import { rng } from '../lib/rng.js';

const PI = Math.PI;
const M = (geo, mat, x = 0, y = 0, z = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; };
const boxAt = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const G = () => new THREE.Group();

// ---- materials ----
const cache = {};
const memo = (k, f) => cache[k] || (cache[k] = f());
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
export const SM = {
  // large pale granite tiles 600 x 600, stack bond, salt-and-pepper speckle, honed (slight sheen)
  floor: () => memo('floor', () => { const r = rng(401); const map = canvasTex(1024, 1024, (g, w) => {
    const px = w / 2.4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = 0.96 + r() * 0.06; g.fillStyle = `rgb(${136 * k},${131 * k},${124 * k})`; g.fillRect(i * 0.6 * px, j * 0.6 * px, 0.6 * px, 0.6 * px); }
    for (let n = 0; n < 26000; n++) { const v = r(); g.fillStyle = v < 0.55 ? `rgba(70,72,75,${0.25 + r() * 0.35})` : v < 0.8 ? `rgba(245,245,242,${0.4 + r() * 0.4})` : `rgba(150,140,130,${0.3 + r() * 0.3})`; const s = 1 + r() * 2.2; g.fillRect(r() * w, r() * w, s, s); }
    g.fillStyle = 'rgba(95,97,98,0.75)'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 0.6 * px - 1, 0, 2, w); g.fillRect(0, i * 0.6 * px - 1, w, 2); }
  }); const m = std({ map, roughness: 0.3, metalness: 0, envMapIntensity: 1.4 }); m.userData.uv = 2.4; return m; }),
  floorDark: () => memo('floorDark', () => { const r = rng(402); const map = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#5f6366'; g.fillRect(0, 0, w, w);
    for (let n = 0; n < 9000; n++) { g.fillStyle = r() < 0.6 ? `rgba(30,32,34,${0.4 * r()})` : `rgba(200,200,200,${0.35 * r()})`; g.fillRect(r() * w, r() * w, 1.5, 1.5); }
    g.fillStyle = 'rgba(40,42,44,0.8)'; for (let i = 0; i <= 2; i++) { g.fillRect(i * w / 2 - 1, 0, 2, w); g.fillRect(0, i * w / 2 - 1, w, 2); }
  }); const m = std({ map, roughness: 0.28, envMapIntensity: 1.3 }); m.userData.uv = 1.2; return m; }),
  // line-type tactile guidance tiles (300 mm, four raised bars along the walking direction)
  tactile: () => memo('tactile', () => { const map = canvasTex(128, 128, (g, w) => {
    g.fillStyle = '#c99a1e'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 4; i++) { const y = (i + 0.5) * w / 4; g.fillStyle = '#e8bb3a'; g.fillRect(4, y - 7, w - 8, 14); g.fillStyle = 'rgba(255,240,190,0.6)'; g.fillRect(4, y - 7, w - 8, 3); }
    g.fillStyle = 'rgba(90,70,20,0.7)'; g.fillRect(0, 0, 2, w); g.fillRect(0, 0, w, 2);
  }); const m = std({ map, roughness: 0.55 }); m.userData.uv = 0.3; return m; }),
  // vitreous-enamel wall panels 1200 x 2400 with open joints
  enamel: () => memo('enamel', () => { const map = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#d3d0c8'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.05)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8d8f90'; g.fillRect(0, 0, 3, h); g.fillRect(0, 0, w, 3);
  }); const m = std({ map, roughness: 0.35, envMapIntensity: 1.2 }); m.userData.uv = [1.2, 2.4]; return m; }),
  // perforated metal ceiling panels 600 x 1200, light grey
  ceiling: () => memo('ceiling', () => { const map = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#c9cbcb'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(120,124,126,0.18)'; for (let y = 6; y < h; y += 6) for (let x = (y / 6) % 2 ? 3 : 6; x < w; x += 6) g.fillRect(x, y, 1.5, 1.5);
    g.fillStyle = '#9da1a3'; g.fillRect(0, 0, 3, h); g.fillRect(0, 0, w, 3);
  }); const m = std({ map, roughness: 0.6, metalness: 0.1, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.06 }); m.userData.uv = [0.6, 1.2]; return m; }),
  dado: () => memo('dado', () => { const map = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#7d7973'; g.fillRect(0, 0, w, w); g.fillStyle = '#4f4c48'; g.fillRect(0, 0, 3, w);
  }); const m = std({ map, roughness: 0.35, envMapIntensity: 1.1 }); m.userData.uv = [1.2, 1.2]; return m; }),
  lineBand: () => memo('lineBand', () => std({ color: '#9e28b5', roughness: 0.4, emissive: '#9e28b5', emissiveIntensity: 0.15 })),
  slot: () => memo('slot', () => std({ color: '#2a2d30', roughness: 0.9 })),
  light: () => memo('light', () => std({ color: '#ffffff', emissive: '#f4f8ff', emissiveIntensity: 2.4, roughness: 0.5 })),
  steel: () => memo('steel', () => { const map = canvasTex(256, 256, (g, w) => {
    const r = rng(77); g.fillStyle = '#b9bdc0'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < w; y++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,44,48'},${0.05 + r() * 0.08})`; g.fillRect(0, y, w, 1); }
  }); const m = std({ map, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.3 }); m.userData.uv = 0.25; return m; }),
  steelDark: () => memo('steelDark', () => std({ color: '#3c4246', roughness: 0.45, metalness: 0.5 })),
  stepMetal: () => memo('stepMetal', () => { const map = canvasTex(64, 64, (g, w) => {
    g.fillStyle = '#5c6064'; g.fillRect(0, 0, w, w); g.fillStyle = '#2f3235'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, w);
  }); const m = std({ map, roughness: 0.45, metalness: 0.6 }); m.userData.uv = 0.08; return m; }),
  yellow: () => memo('yellow', () => std({ color: '#e2b324', roughness: 0.5 })),
  black: () => memo('black', () => std({ color: '#141516', roughness: 0.35 })),
  glass: () => memo('glass', () => std({ color: '#d5e6e2', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 })),
  void: () => memo('void', () => std({ color: '#26292c', roughness: 0.9 })),
  track: () => memo('track', () => std({ color: '#191b1d', roughness: 0.9 })),
  column: () => memo('column', () => std({ color: '#c8c5bd', roughness: 0.3, envMapIntensity: 1.2 })),
  panelGlow: () => memo('panelGlow', () => std({ color: '#f2f4f5', emissive: '#e8eef2', emissiveIntensity: 1.1, roughness: 0.4 })),
  board: () => memo('board', () => { const map = canvasTex(256, 360, (g, w, h) => {
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4c5a66'; g.fillRect(0, 0, w, 54);
    g.fillStyle = '#c9ced2'; for (const [y, l] of [[86, 0.8], [104, 0.66], [122, 0.74], [158, 0.8], [176, 0.5]]) g.fillRect(22, y, (w - 44) * l, 9);
    g.fillStyle = '#dfe3e6'; g.fillRect(22, 212, w - 44, 104);
  }); return std({ map, roughness: 0.6 }); }),
  stairTread: () => memo('stairTread', () => std({ color: '#b9bab6', roughness: 0.4 })),
  panelDim: () => memo('panelDim', () => std({ color: '#1d2226', emissive: '#6f8a99', emissiveIntensity: 0.35, roughness: 0.2 })),
  screen: () => memo('screen', () => std({ color: '#20262b', emissive: '#bcd0de', emissiveIntensity: 0.55, roughness: 0.15 })),
  glassFlap: () => memo('glassFlap', () => std({ color: '#c9dbe0', roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })),
};

// planar UVs in metres / size, per face orientation
function uvs(geo, size) {
  const [sx, sy] = Array.isArray(size) ? size : [size, size];
  const g = geo.index ? geo.toNonIndexed() : geo; g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay > ax && ay > az ? [p.getX(i), -p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / sx; uv[i * 2 + 1] = v / sy;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const T = (geo, mat, x, y, z, cast) => M(mat.userData.uv ? uvs(geo, mat.userData.uv) : geo, mat, x, y, z, cast);

// ---- the hall ----
// Concourse hall: floor (x0..x1, z0..z1) in pale granite with a dark border, enamel-panelled walls with
// corridor openings in the end walls (o.openings: [[za, zb], ...], 3.0 m high, short lit corridor beyond),
// a suspended ceiling at `ch` with linear lights, an open service void with baffles (o.service = [za, zb]),
// and a ceiling well over the escalators (o.well = {x0, x1, z0, z1, top, slab, slabSide}).
export function hall(o) {
  const g = G(), { x0, x1, z0, z1 } = o, ch = o.ch ?? 4.4, W = o.well, sv = o.service;
  g.add(T(boxAt(x0, -0.3, z0, x1, 0, z1), SM.floor()));
  for (const [a, b] of [[z0, z0 + 1.2], [z1 - 1.2, z1]]) g.add(T(boxAt(x0, 0, a, x1, 0.002, b), SM.floorDark()));
  for (const [a, b] of [[x0, x0 + 1.2], [x1 - 1.2, x1]]) g.add(T(boxAt(a, 0, z0 + 1.2, b, 0.002, z1 - 1.2), SM.floorDark()));
  // dado: darker enamel to 1.2 m with the line-colour band above it, on the long walls
  for (const zi of [z0, z1]) { const s = zi === z0 ? 1 : -1, zf = zi + s * 0.012;
    g.add(T(boxAt(x0, 0.12, Math.min(zi, zf), x1, 1.2, Math.max(zi, zf)), SM.dado()), M(boxAt(x0, 1.2, Math.min(zi, zf + s * 0.004), x1, 1.36, Math.max(zi, zf + s * 0.004)), SM.lineBand())); }
  for (const t of o.tactile || []) g.add(T(boxAt(t[0], 0, t[1], t[2], 0.004, t[3]), SM.tactile()));
  // long walls
  for (const [za, zb] of [[z0 - 0.3, z0], [z1, z1 + 0.3]]) {
    g.add(T(boxAt(x0, 0, za, x1, ch, zb), SM.enamel()));
    const zi = za < z0 ? zb : za;
    g.add(M(boxAt(x0, 0, zi - 0.01, x1, 0.12, zi + 0.01), SM.steel()));
  }
  // end walls with corridor openings
  const ops = (o.openings || []).slice().sort((a, b) => a[0] - b[0]);
  for (const [x, s] of [[x0, -1], [x1, 1]]) {
    const xa = Math.min(x, x + s * 0.3), xb = Math.max(x, x + s * 0.3);
    let zc = z0;
    for (const [oa, ob] of [...ops, [z1, z1]]) {
      if (oa > zc) { g.add(T(boxAt(xa, 0, zc, xb, ch, oa), SM.enamel()), M(boxAt(xa - 0.01, 0, zc, xb + 0.01, 0.12, oa), SM.steel())); }
      if (ob > oa) {
        g.add(T(boxAt(xa, 3.0, oa, xb, ch, ob), SM.enamel()));
        const xo = x + s * 0.3, xc = x + s * 8, ca = Math.min(xo, xc), cb = Math.max(xo, xc);
        g.add(T(boxAt(ca, -0.3, oa, cb, 0, ob), SM.floor()), T(boxAt(ca, 3.0, oa, cb, 3.1, ob), SM.ceiling()));
        g.add(T(boxAt(ca, 0, oa - 0.2, cb, 3.0, oa), SM.enamel()), T(boxAt(ca, 0, ob, cb, 3.0, ob + 0.2), SM.enamel()), T(boxAt(Math.min(xc, xc + s * 0.2), 0, oa, Math.max(xc, xc + s * 0.2), 3.0, ob), SM.enamel()));
        g.add(M(boxAt(ca, 2.98, (oa + ob) / 2 - 0.08, cb, 3.0, (oa + ob) / 2 + 0.08), SM.light()));
      }
      zc = ob;
    }
  }
  // ceiling pieces: rectangles in z, skipping the service void and the well
  const zs = [...new Set([z0, W.z0, W.z1, sv[0], sv[1], z1])].filter(z => z >= z0 && z <= z1).sort((a, b) => a - b);
  const pieces = [];
  for (let i = 0; i < zs.length - 1; i++) {
    const a = zs[i], b = zs[i + 1];
    if (a >= sv[0] && b <= sv[1]) continue;
    if (a >= W.z0 && b <= W.z1) { pieces.push([x0, a, W.x0, b], [W.x1, a, x1, b]); continue; }
    pieces.push([x0, a, x1, b]);
  }
  for (const [a, za, b, zb] of pieces) {
    g.add(T(boxAt(a, ch, za, b, ch + 0.04, zb), SM.ceiling()));
    for (let z = za + 1.2; z < zb - 0.3; z += 2.4) g.add(M(boxAt(a + 0.6, ch - 0.02, z - 0.05, b - 0.6, ch, z + 0.05), SM.light()), M(boxAt(a + 0.4, ch - 0.012, z - 0.2, b - 0.4, ch - 0.004, z + 0.2), SM.slot()));
  }
  // service void: dark slab above, a duct and a cable tray, baffles along x at 300 mm, two linear pendants
  g.add(M(boxAt(x0, ch + 1.6, sv[0], x1, ch + 1.7, sv[1]), SM.void()));
  for (const [za, zb] of [[sv[0] - 0.02, sv[0]], [sv[1], sv[1] + 0.02]]) g.add(M(boxAt(x0, ch, za, x1, ch + 1.6, zb), SM.void()));
  g.add(M(boxAt(x0, ch + 0.7, sv[0] + 0.5, x1, ch + 1.3, sv[0] + 1.7), SM.steelDark()));
  g.add(M(boxAt(x0, ch + 0.9, sv[1] - 1.4, x1, ch + 0.95, sv[1] - 0.6), SM.steelDark()));
  for (let z = sv[0] + 0.15; z < sv[1] - 0.1; z += 0.3) g.add(M(boxAt(x0, ch - 0.05, z - 0.02, x1, ch + 0.25, z + 0.02), SM.ceiling()));
  for (const z of [sv[0] + 0.9, sv[1] - 0.9]) g.add(M(boxAt(x0 + 1, ch - 0.16, z - 0.05, x1 - 1, ch - 0.1, z + 0.05), SM.light()), M(boxAt(x0 + 1, ch - 0.1, z - 0.06, x1 - 1, ch - 0.05, z + 0.06), SM.steelDark()));
  // the well over the escalators: clad walls up to the upper ceiling, the upper slab at the top landing
  const top = W.top, wt = top + 4;
  g.add(T(boxAt(W.x0, ch, W.z0 - 0.2, W.x1, wt, W.z0), SM.enamel()), T(boxAt(W.x0, ch, W.z1, W.x1, wt, W.z1 + 0.2), SM.enamel()));
  g.add(T(boxAt(W.x0 - 0.2, ch, W.z0, W.x0, wt, W.z1), SM.enamel()), T(boxAt(W.x1, ch, W.z0, W.x1 + 0.2, wt, W.z1), SM.enamel()));
  g.add(T(boxAt(W.x0, wt, W.z0, W.x1, wt + 0.05, W.z1), SM.ceiling()));
  for (let x = W.x0 + 1.2; x < W.x1; x += 2.4) g.add(M(boxAt(x - 0.06, wt - 0.02, W.z0 + 0.4, x + 0.06, wt, W.z1 - 0.4), SM.light()));
  const [sa, sb] = W.slabSide > 0 ? [W.slab, W.x1] : [W.x0, W.slab];
  g.add(T(boxAt(sa, top - 0.4, W.z0, sb, top, W.z1), SM.floor()));
  g.add(M(boxAt(W.slab - 0.01, top - 0.4, W.z0, W.slab + 0.01, top, W.z1), SM.steel()));
  // well rim trim at the ceiling, on the side facing the hall
  g.add(M(boxAt(W.x0, ch - 0.15, W.z0 - 0.05, W.x1, ch, W.z0), SM.steel()));
  return g;
}

// Fare gate row along x, the unpaid side at -z: stainless cabinets 1.8 m long with dark glass tops and a
// reader pad at each end, glass flap leaves closed across each lane, a wide lane, and glass barrier panels
// (1.1 m, stainless posts and top rail) out to x0 and x1. lanes: [x centres]; wide: [x centre, width].
export function fareGates(o) {
  const g = G(), D = 1.8, cw = 0.22, h = 1.0, lw = o.lane ?? 0.62, st = SM.steel();
  const lanes = o.lanes, edges = [];
  for (const c of lanes) edges.push(c - lw / 2 - cw / 2, c + lw / 2 + cw / 2);
  if (o.wide) { const [c, w] = o.wide; edges.push(c - w / 2 - cw / 2, c + w / 2 + cw / 2); }
  const cab = [...new Set(edges.map(e => +e.toFixed(3)))].sort((a, b) => a - b);
  for (const x of cab) {
    g.add(M(boxAt(x - cw / 2, 0, -D / 2, x + cw / 2, h - 0.04, D / 2), st, 0, 0, 0, true));
    g.add(M(boxAt(x - cw / 2 + 0.01, h - 0.04, -D / 2 + 0.02, x + cw / 2 - 0.01, h, D / 2 - 0.02), SM.black()));
    for (const s of [-1, 1]) {
      g.add(M(boxAt(x - 0.08, h, s * (D / 2 - 0.22) - 0.08, x + 0.08, h + 0.012, s * (D / 2 - 0.22) + 0.08), SM.panelDim()));
      g.add(M(boxAt(x - 0.05, 0.75, s * D / 2 - 0.004, x + 0.05, 0.85, s * D / 2 + 0.004), SM.panelDim()));
    }
  }
  // flap leaves: for each lane, two glass leaves from the cabinets meeting in the middle
  const flap = (xa, xb) => { g.add(M(boxAt(xa, 0.45, -0.01, xb, 1.05, 0.01), SM.glassFlap())); };
  for (const c of lanes) { flap(c - lw / 2, c - 0.01); flap(c + 0.01, c + lw / 2); }
  if (o.wide) { const [c, w] = o.wide; flap(c - w / 2, c - 0.01); flap(c + 0.01, c + w / 2); }
  // barrier panels out to the ends
  const glass = SM.glass();
  for (const [a, b] of [[o.x0, cab[0] - cw / 2], [cab[cab.length - 1] + cw / 2, o.x1]]) {
    if (b - a < 0.1) continue;
    g.add(M(new THREE.PlaneGeometry(b - a, 0.95).translate((a + b) / 2, 0.6, 0), glass));
    g.add(M(boxAt(a, 1.08, -0.025, b, 1.12, 0.025), st, 0, 0, 0, true), M(boxAt(a, 0.06, -0.02, b, 0.1, 0.02), st));
    const n = Math.max(1, Math.round((b - a) / 1.5));
    for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; g.add(M(boxAt(x - 0.025, 0, -0.025, x + 0.025, 1.12, 0.025), st, 0, 0, 0, true)); }
  }
  g.userData.keepLine = [o.x0, 0, o.x1, 0];
  return g;
}

// Ticketing and top-up machine: a stainless-and-grey cabinet with a hood, a recessed blank screen (faint
// glow), a reader pad, slots and a collection tray. Faces +z.
export function ticketMachine() {
  const g = G(), w = 0.9, d = 0.5;
  g.add(M(boxAt(-w / 2, 0, -d, w / 2, 1.85, 0), SM.steelDark(), 0, 0, 0, true));
  g.add(M(boxAt(-w / 2 - 0.02, 0, -0.03, w / 2 + 0.02, 1.95, 0.0), SM.steel()));
  g.add(M(boxAt(-w / 2 - 0.02, 1.85, -d - 0.02, w / 2 + 0.02, 2.0, 0.08), SM.steel(), 0, 0, 0, true));
  const scr = M(boxAt(-0.3, -0.21, -0.01, 0.3, 0.21, 0.01), SM.screen()); scr.position.set(0, 1.45, 0.02); scr.rotation.x = -0.15; g.add(scr);
  g.add(M(boxAt(-0.33, 1.2, 0.0, 0.33, 1.72, 0.02), SM.black()));
  g.add(M(boxAt(0.12, 1.02, 0.0, 0.3, 1.14, 0.05), SM.panelDim()), M(boxAt(-0.3, 1.02, 0.0, -0.08, 1.08, 0.03), SM.black()));
  g.add(M(boxAt(-0.25, 0.55, 0.0, 0.25, 0.72, 0.06), SM.black()), M(boxAt(-0.24, 0.57, 0.04, 0.24, 0.6, 0.065), SM.steel()));
  g.add(M(boxAt(-w / 2, 0, -0.04, w / 2, 0.12, 0.01), SM.black()));
  g.userData.keep = 0.7; return g;
}

// Platform screen doors along x from 0 to L, the platform side at +z: full-height glass in stainless
// mullions at 1.44 m, door leaves at 5.76 m centres with dark frames, a header box above, a sill, and the
// dark track trench and tunnel wall behind.
export function screenDoors(L, o = {}) {
  const g = G(), h = 2.55, hd = 3.1, mod = 1.44;
  g.add(M(boxAt(0, h, -0.3, L, hd, 0.05), SM.steelDark()));
  g.add(M(boxAt(0, h - 0.04, 0.04, L, h, 0.07), SM.steel()));
  g.add(M(boxAt(0, 0, -0.15, L, 0.03, 0.12), SM.steel()));
  g.add(M(new THREE.PlaneGeometry(L, h - 0.03).translate(L / 2, (h + 0.03) / 2, -0.04), SM.glass()));
  for (let x = 0; x <= L + 0.01; x += mod) g.add(M(boxAt(x - 0.03, 0.03, -0.08, x + 0.03, h, 0.0), SM.steel()));
  for (let x = (o.door0 ?? 2.88); x < L; x += 5.76) {
    for (const s of [-1, 1]) g.add(M(boxAt(x + s * 1.0 - 0.05, 0.03, -0.07, x + s * 1.0 + 0.05, h, 0.01), SM.steelDark()));
    g.add(M(boxAt(x - 0.012, 0.03, -0.06, x + 0.012, h, 0.0), SM.black()));
    g.add(M(boxAt(x - 1.0, 0.03, -0.07, x + 1.0, 0.11, 0.0), SM.steelDark()));
    g.add(M(boxAt(x - 0.25, h + 0.12, 0.05, x + 0.25, h + 0.28, 0.07), SM.black())); // blank door display
  }
  g.add(M(boxAt(0, -1.2, -4.2, L, -1.1, -0.15), SM.track()), M(boxAt(0, -1.2, -4.4, L, 4.4, -4.2), SM.track()));
  g.add(M(boxAt(0, -1.2, -0.3, L, 0, -0.15), SM.track()));
  for (const z of [-1.4, -2.9]) g.add(M(boxAt(0, -1.1, z - 0.04, L, -0.95, z + 0.04), SM.steelDark()));
  g.add(M(boxAt(0, 3.2, -4.2, L, 3.25, -0.3), SM.track()));
  g.userData.keepLine = [0, 0.3, L, 0.3];
  return g;
}

export function column(o = {}) {
  const g = G(), r = o.r ?? 0.45, h = o.h ?? 4.4;
  g.add(M(new THREE.CylinderGeometry(r, r, h, 28).translate(0, h / 2, 0), SM.column(), 0, 0, 0, true));
  g.add(M(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.15, 28).translate(0, 0.075, 0), SM.steel()));
  g.add(M(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.03, 28).translate(0, 2.4, 0), SM.steel()));
  g.userData.keep = r + 0.35; return g;
}

// ---- the escalator bank ----
// A profile: [x, y] points from +x to -x (the bank rises towards -x). Region between two vertical offsets
// of it, extruded across z from za to zb.
function band(pts, off0, off1, za, zb) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1] + off0);
  for (const [x, y] of pts.slice(1)) s.lineTo(x, y + off0);
  for (const [x, y] of pts.slice().reverse()) s.lineTo(x, y + off1);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: zb - za, bevelEnabled: false, steps: 1 }).translate(0, 0, za);
}
// steps: sawtooth of treads and risers between xs and xe (flat landings sit at 0 and H)
function stepProfile(x1, run, rise, n, flat0, flatT) {
  const pts = [[flat0, 0]]; let x = x1, y = 0;
  for (let k = 0; k < n; k++) { pts.push([x, y]); y += rise; pts.push([x, y]); x -= run; }
  pts.push([x - flatT, y]);
  return pts;
}
function sawtooth(pts, depth, za, zb) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
  const last = pts[pts.length - 1];
  s.lineTo(last[0], last[1] - depth);
  // underside: straight lines under the flats and the incline
  const x1 = pts[1][0], xTop = pts[pts.length - 2][0];
  s.lineTo(xTop, last[1] - depth); s.lineTo(x1, -depth); s.lineTo(pts[0][0], -depth); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: zb - za, bevelEnabled: false }).translate(0, 0, za);
}
class Poly extends THREE.Curve {
  constructor(pts) { super(); this.pts = pts; this.len = [0]; for (let i = 1; i < pts.length; i++) this.len.push(this.len[i - 1] + pts[i].distanceTo(pts[i - 1])); }
  getPoint(t, out = new THREE.Vector3()) {
    const L = this.len[this.len.length - 1] * t; let i = 1; while (i < this.len.length - 1 && this.len[i] < L) i++;
    const a = this.len[i - 1], b = this.len[i], f = b > a ? (L - a) / (b - a) : 0;
    return out.copy(this.pts[i - 1]).lerp(this.pts[i], f);
  }
}
// glass balustrade outline with rounded newel ends: bottom at yb, top at yt above the profile
function balustradeShape(pts, yb, yt, xLow, xHigh) {
  const r = (yt - yb) / 2, s = new THREE.Shape(), H = pts[pts.length - 1][1];
  const inner = pts.filter(p => p[0] < xLow && p[0] > xHigh);
  s.moveTo(xLow, yb); for (const [x, y] of inner) s.lineTo(x, y + yb); s.lineTo(xHigh, H + yb);
  s.absarc(xHigh, H + yb + r, r, -PI / 2, PI / 2, true);
  for (const [x, y] of inner.slice().reverse()) s.lineTo(x, y + yt); s.lineTo(xLow, yt);
  s.absarc(xLow, yb + r, r, PI / 2, -PI / 2, true);
  return s;
}
function railPath(pts, yr, yb, xLow, xHigh, z) {
  const H = pts[pts.length - 1][1], r = (yr - yb) / 2, out = [], V = (x, y) => new THREE.Vector3(x, y, z);
  for (let i = 0; i <= 8; i++) { const a = -PI / 2 + i * PI / 8; out.push(V(xLow + Math.cos(a) * r, yb + r + Math.sin(a) * r)); }
  for (const [x, y] of pts.filter(p => p[0] < xLow && p[0] > xHigh)) out.push(V(x, y + yr));
  for (let i = 0; i <= 8; i++) { const a = PI / 2 + i * PI / 8; out.push(V(xHigh + Math.cos(a) * r, H + yb + r + Math.sin(a) * r)); }
  return new Poly(out);
}
// smooth the knees of a profile with a few points
// round the knees of a polyline profile with quadratic curves (R metres either side of each interior point)
function knee(pts, R = 0.6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const la = Math.hypot(bx - ax, by - ay), lc = Math.hypot(cx - bx, cy - by), r = Math.min(R, la / 2, lc / 2);
    const p0 = [bx + (ax - bx) * r / la, by + (ay - by) * r / la], p2 = [bx + (cx - bx) * r / lc, by + (cy - by) * r / lc];
    for (let k = 0; k <= 4; k++) { const t = k / 4, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * bx + t * t * p2[0], u * u * p0[1] + 2 * u * t * by + t * t * p2[1]]); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Bank of escalators (count, centres listed from z = 0 towards -z) and a fixed stair, rising H towards -x
// at 30 degrees. Local origin: the lower comb line of the escalators, at the bank's +z face.
export function escalatorBank(o = {}) {
  const g = G(), H = o.H ?? 6.4, n = o.count ?? 3, tan = Math.tan(PI / 6), run = 0.4, rise = run * tan;
  const x1 = -1.2, nSteps = Math.round(H / rise), x2 = x1 - nSteps * run, xT = x2 - 1.2, Wb = n * 1.6 + (o.stair ? 2.2 : 0);
  const prof = [[2.2, 0], [0, 0], [x1, 0], [x2, H], [xT, H], [xT - 2.2, H]];
  const yb = 0.14, yt = 0.94;
  // truss band under the steps (brushed stainless on the faces) and the panelled enclosure below it
  g.add(T(band(prof.slice(1, 5), -1.15, -0.06, -Wb, 0), SM.steel()));
  const encl = new THREE.Shape(), xs = x1 - 1.15 / tan;
  encl.moveTo(xs, 0); encl.lineTo(x2 - 1.15 / tan * 0, 0); encl.lineTo(xT - 1.0, 0); encl.lineTo(xT - 1.0, H - 1.15); encl.lineTo(x2, H - 1.15); encl.closePath();
  g.add(T(new THREE.ExtrudeGeometry(encl, { depth: Wb - 0.02, bevelEnabled: false }).translate(0, 0, -Wb + 0.01), SM.enamel()));
  g.add(M(boxAt(xT - 1.0, 0, -0.01, xs, 0.12, 0.005), SM.steel()));
  const steps = stepProfile(x1, run, rise, nSteps, 0, 1.2), sm = SM.stepMetal(), ye = SM.yellow();
  for (let e = 0; e < n; e++) {
    const c = -0.8 - e * 1.6;
    g.add(T(sawtooth(steps, 0.35, c - 0.5, c + 0.5), sm, 0, 0, 0, true));
    // yellow demarcation: nose of every step (flats included) and both side edges
    const noses = [];
    for (let x = -0.4; x > x1 - 0.01; x -= run) noses.push([x, 0]);
    for (let k = 0; k < nSteps; k++) noses.push([x1 - k * run, (k + 1) * rise]);
    for (let x = x2 - 0.0; x > xT; x -= run) noses.push([x, H]);
    for (const [x, y] of noses) {
      g.add(M(boxAt(x - 0.045, y, c - 0.5, x, y + 0.004, c + 0.5), ye));
      for (const s of [-1, 1]) g.add(M(boxAt(x - run, y, c + s * 0.5 - (s > 0 ? 0.035 : 0), x, y + 0.004, c + s * 0.5 + (s < 0 ? 0.035 : 0)), ye));
    }
    // comb plates and landing plates top and bottom
    g.add(M(boxAt(-0.02, 0, c - 0.5, 0.22, 0.02, c + 0.5), ye), M(boxAt(0.22, -0.01, c - 0.7, 1.6, 0.012, c + 0.7), SM.steel()));
    g.add(M(boxAt(xT - 0.22, H, c - 0.5, xT + 0.02, H + 0.02, c + 0.5), ye), M(boxAt(xT - 1.6, H - 0.01, c - 0.7, xT - 0.22, H + 0.012, c + 0.7), SM.steel()));
    // skirt and decking bands, glass balustrades with black handrails, newel ends 1.0 m past the combs
    const bp = knee(prof);
    for (const s of [-1, 1]) {
      const za = s < 0 ? c - 0.8 : c + 0.5, zb = s < 0 ? c - 0.5 : c + 0.8;
      g.add(T(band(bp.filter(p => p[0] <= 0.01 && p[0] >= xT - 0.01), -0.06, yb, za, zb), SM.steel(), 0, 0, 0, true));
      g.add(M(boxAt(-0.02, 0, za, 1.15, yb, zb), SM.steel()), M(boxAt(xT - 1.15, H, za, xT + 0.02, H + yb, zb), SM.steel()));
      const zg = c + s * 0.62;
      const gl = new THREE.ShapeGeometry(balustradeShape(bp, yb, yt, 1.0, xT - 1.0), 6).translate(0, 0, zg);
      g.add(M(gl, SM.glass()));
      g.add(M(new THREE.TubeGeometry(railPath(bp, yt + 0.04, yb, 1.0, xT - 1.0, zg), 150, 0.04, 6), SM.black(), 0, 0, 0, true));
      g.add(M(new THREE.ShapeGeometry(balustradeShape(bp, yb - 0.02, yb + 0.06, 1.0, xT - 1.0), 2).translate(0, 0, zg + s * 0.01), SM.black()));
    }
  }
  // fixed stair: two flights of 20 risers (160 x 280) with a landing, granite treads, dark nosings
  if (o.stair) {
    const za = -Wb + 0.1, zb = -n * 1.6 - 0.1, c = (za + zb) / 2, sx0 = 0.3, tr = 0.28, rr = 0.16, land = 1.5;
    const sp = [[sx0 + 1.2, 0]]; let x = sx0, y = 0;
    for (let k = 0; k < 40; k++) { sp.push([x, y]); y += rr; sp.push([x, y]); x -= k === 19 ? land : tr; }
    sp.push([x - 1.2, y]);
    g.add(T(sawtooth(sp, 0.3, za, zb), SM.stairTread(), 0, 0, 0, true));
    for (let i = 2; i < sp.length - 1; i += 2) { const [nx, ny] = sp[i]; g.add(M(boxAt(nx - 0.05, ny, za, nx, ny + 0.004, zb), SM.steelDark())); }
    const line = [[sx0 + 1.2, 0], [sx0, 0], [sx0 - 19 * tr, 20 * rr], [sx0 - 19 * tr - land, 20 * rr], [x, y], [x - 1.2, y]];
    for (const z of [za, zb]) {
      g.add(T(band(line, -0.4, 0.1, z - 0.08, z + 0.08), SM.steel()));
      g.add(M(new THREE.ShapeGeometry(balustradeShape(line, 0.1, 0.9, sx0 + 0.5, x - 0.5), 4).translate(0, 0, z)));
      g.children[g.children.length - 1].material = SM.glass();
      g.add(M(new THREE.TubeGeometry(railPath(line, 0.95, 0.1, sx0 + 0.5, x - 0.5, z), 90, 0.025, 6), SM.steel(), 0, 0, 0, true));
    }
    g.add(M(new THREE.TubeGeometry(new Poly(line.slice(1, 5).map(([px, py]) => new THREE.Vector3(px, py + 0.9, c))), 60, 0.022, 6), SM.steel(), 0, 0, 0, true));
    for (const [px, py] of line.slice(1, 5)) g.add(M(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6).translate(px, py + 0.45, c), SM.steel()));
  }
  // nobody stands on the bank: a keep line along its front face and over its foot
  g.userData.keepLine = [1.4, 0.35, xT - 2, 0.35];
  g.userData.box = [xT - 2, -Wb, 1.6, 0];
  return g;
}

// Glass lift shaft, w x d, through the ceiling: stainless corner posts and transoms, the car inside, a
// stainless landing door facing +z.
export function liftShaft(o = {}) {
  const g = G(), w = o.w ?? 2.6, d = o.d ?? 2.6, h = o.h ?? 4.4;
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) g.add(M(boxAt(x - 0.06, 0, z - 0.06, x + 0.06, h, z + 0.06), SM.steel(), 0, 0, 0, true));
  for (const y of [0.05, 2.5, h - 0.1]) { g.add(M(boxAt(-w / 2, y - 0.05, d / 2 - 0.05, w / 2, y + 0.05, d / 2 + 0.05), SM.steel()), M(boxAt(-w / 2, y - 0.05, -d / 2 - 0.05, w / 2, y + 0.05, -d / 2 + 0.05), SM.steel()));
    for (const s of [-1, 1]) g.add(M(boxAt(s * w / 2 - 0.05, y - 0.05, -d / 2, s * w / 2 + 0.05, y + 0.05, d / 2), SM.steel())); }
  const glass = SM.glass();
  g.add(M(new THREE.PlaneGeometry(w, h).translate(0, h / 2, -d / 2), glass));
  for (const s of [-1, 1]) g.add(M(new THREE.PlaneGeometry(d, h).rotateY(PI / 2).translate(s * w / 2, h / 2, 0), glass));
  g.add(M(new THREE.PlaneGeometry(w, h - 2.5).translate(0, 2.5 + (h - 2.5) / 2, d / 2), glass));
  g.add(M(boxAt(-w / 2, 0, d / 2 - 0.04, -0.6, 2.5, d / 2), glass), M(boxAt(0.6, 0, d / 2 - 0.04, w / 2, 2.5, d / 2), glass));
  g.add(M(boxAt(-0.6, 0, d / 2 - 0.03, 0.6, 2.2, d / 2 + 0.01), SM.steel()), M(boxAt(-0.005, 0, d / 2, 0.005, 2.2, d / 2 + 0.015), SM.black()));
  g.add(M(boxAt(-0.7, 2.2, d / 2 - 0.03, 0.7, 2.5, d / 2 + 0.01), SM.steelDark()));
  // the car, parked at the platform: steel walls, light ceiling
  const cw = w - 0.5, cd = d - 0.5;
  g.add(M(boxAt(-cw / 2, 0.02, -cd / 2, cw / 2, 0.06, cd / 2), SM.floorDark()));
  g.add(M(boxAt(-cw / 2, 0.06, -cd / 2, cw / 2, 2.35, -cd / 2 + 0.04), SM.steel()), M(boxAt(-cw / 2, 0.06, -cd / 2, -cw / 2 + 0.04, 2.35, cd / 2), SM.steel()), M(boxAt(cw / 2 - 0.04, 0.06, -cd / 2, cw / 2, 2.35, cd / 2), SM.steel()));
  g.add(M(boxAt(-cw / 2, 2.35, -cd / 2, cw / 2, 2.45, cd / 2), SM.panelGlow()));
  g.add(M(boxAt(-0.3, 2.6, -0.3, 0.3, h, 0.3), SM.void()));
  g.userData.keep = Math.max(w, d) / 2 + 0.6; return g;
}

// Information totem: a slim stainless-framed column with a blank backlit face on both sides.
export function infoTotem() {
  const g = G();
  g.add(M(boxAt(-0.45, 0, -0.14, 0.45, 2.3, 0.14), SM.steelDark(), 0, 0, 0, true));
  for (const s of [-1, 1]) g.add(M(boxAt(-0.38, 0.55, s * 0.14 - 0.006, 0.38, 2.15, s * 0.14 + 0.006), SM.panelGlow()));
  g.add(M(boxAt(-0.47, 0, -0.16, 0.47, 0.1, 0.16), SM.steel()));
  g.userData.keep = 0.75; return g;
}

// Notice stand: a weighted stainless base, a post and a portrait A1 board tilted back, blank (a header band
// and grey blocks where the copy would be). userData.board is the board centre. Faces +z.
export function noticeStand() {
  const g = G(), st = SM.steel();
  g.add(M(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 20).translate(0, 0.02, 0), st, 0, 0, 0, true));
  g.add(M(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 10).translate(0, 0.5, 0), st, 0, 0, 0, true));
  const b = G(); b.position.set(0, 1.32, 0.02); b.rotation.x = -0.12;
  b.add(M(boxAt(-0.33, -0.44, -0.02, 0.33, 0.44, 0.0), st, 0, 0, 0, true));
  const face = M(new THREE.PlaneGeometry(0.6, 0.84), SM.board(), 0, 0, 0.002); b.add(face);
  g.add(b);
  g.userData.keep = 0.6; g.userData.board = [0, 1.32, 0.05];
  return g;
}
