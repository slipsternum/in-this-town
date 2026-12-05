// Street furniture and structures. Each returns a THREE.Group in local space (origin on the ground at the
// item's base, +z = front). userData carries what people can use: seats [{x, z, yaw, h}], lean spots
// [{x, z, yaw, railH, railD}], shelter rectangles, and keep-out radii for placing people.
import * as THREE from '../../vendor/three/build/three.module.js';
import { MAT, flat, planarUV } from './materials.js';

const galv = () => flat('#9a9ea2', { metal: 0.6, rough: 0.45 });
const steel = () => flat('#c8ccd0', { metal: 0.85, rough: 0.28 });
const dark = () => flat('#2e3234', { metal: 0.4, rough: 0.5 });
const M = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, s = 8) => new THREE.CylinderGeometry(r1, r0, h, s).translate(0, h / 2, 0);
const G = (...k) => { const g = new THREE.Group(); k.flat().forEach(c => c && g.add(c)); return g; };

// Bollard: brushed stainless, 150 mm diameter, 0.9 m, cap and round base flange.
export function bollard(o = {}) {
  const h = o.h ?? 0.9, r = (o.d ?? 0.15) / 2;
  const g = G(M(cyl(r, r, h, 12), steel()), M(cyl(r * 1.02, r * 0.9, 0.025, 12), flat('#b39a5e', { metal: 0.8, rough: 0.35 }), 0, h), M(cyl(r * 1.7, r * 1.7, 0.012, 12), steel()));
  g.userData.keep = 0.35; return g;
}

// Lamp post: galvanised octagonal tapered pole (9 m) with a cranked arm and a flat luminaire; or the 4.5 m
// pedestrian pole with two short arms ('ped').
export function lampPost(o = {}) {
  const g = new THREE.Group();
  if (o.kind === 'ped') {
    const h = 4.6; g.add(M(cyl(0.07, 0.05, h, 8), galv()));
    for (const s of [1, -1]) { g.add(M(box(0.6, 0.05, 0.05), galv(), s * 0.3, h - 0.05, 0)); g.add(M(box(0.34, 0.08, 0.22), dark(), s * 0.62, h - 0.1, 0)); g.add(M(box(0.3, 0.01, 0.18), flat('#f4efe2', { emissive: '#3a352a' }), s * 0.62, h - 0.145, 0, false)); }
  } else {
    const h = o.h ?? 9; g.add(M(cyl(0.11, 0.06, h, 8), galv()), M(cyl(0.16, 0.16, 0.5, 8), galv()));
    const arm = M(box(0.06, 0.06, 1.6), galv(), 0, h + 0.03, 0.78); arm.rotation.x = -0.09; g.add(arm); // 5 degree tilt up
    g.add(M(box(0.3, 0.1, 0.6), dark(), 0, h - 0.08, 1.55), M(box(0.26, 0.01, 0.52), flat('#f4efe2', { emissive: '#3a352a' }), 0, h - 0.135, 1.55, false));
    if (o.banner) for (const y of [4.2, 5.4]) g.add(M(box(0.03, 0.03, 0.55), galv(), 0, y, 0.28));
  }
  g.userData.keep = 0.35; return g;
}

// Benches. 'slab': backless aluminium-slat bench 1.8 x 0.4 x 0.45 m, grey. 'back': timber slats on cast
// metal ends with a backrest and arm rests, 1.8 m. Seats are listed for people.
export function bench(o = {}) {
  const kind = o.kind || 'back', L = o.L ?? 1.8, h = 0.44, g = new THREE.Group();
  const slat = kind === 'slab' ? flat('#9a9b98', { metal: 0.6, rough: 0.4 }) : flat('#a5734c', { rough: 0.65 });
  const nS = kind === 'slab' ? 6 : 4, D = kind === 'slab' ? 0.42 : 0.44;
  for (let i = 0; i < nS; i++) g.add(M(box(L, 0.035, D / nS - 0.012), slat, 0, h - 0.018, -D / 2 + (i + 0.5) * D / nS));
  const leg = dark();
  for (const x of [-L / 2 + 0.12, L / 2 - 0.12]) {
    if (kind === 'slab') { g.add(M(box(0.06, h - 0.035, D * 0.8), leg, x, (h - 0.035) / 2, 0)); }
    else {
      g.add(M(box(0.05, h, 0.05), leg, x, h / 2, D / 2 - 0.05), M(box(0.05, 0.84, 0.05), leg, x, 0.42, -D / 2 + 0.03).rotateX(-0.1));
      g.add(M(box(0.05, 0.05, D + 0.04), leg, x, h - 0.05, 0), M(box(0.06, 0.04, D * 0.8), leg, x, h + 0.2, 0.02)); // arm rest
      g.add(M(box(0.04, 0.2, 0.04), leg, x, h + 0.1, D / 2 - 0.08));
    }
  }
  if (kind === 'back') for (let i = 0; i < 2; i++) { const b = M(box(L, 0.1, 0.03), slat, 0, h + 0.17 + i * 0.15, -D / 2 - 0.0 - i * 0.025); b.rotation.x = -0.14; g.add(b); }
  const n = Math.max(1, Math.floor(L / 0.6));
  g.userData.seats = Array.from({ length: n }, (_, i) => ({ x: -L / 2 + (i + 0.5) * L / n, z: kind === 'slab' ? -0.02 : -0.06, yaw: 0, h }));
  g.userData.seatInfo = { seat: h, depth: D, front: D / 2, back: kind === 'back' };
  g.userData.keep = 0.6; g.userData.size = [L, D];
  return g;
}

// Litter bin: round, dark green-grey body, a lid with a slot (0.5 m diameter, 0.95 m).
export function bin(o = {}) {
  const c = flat(o.color || '#3f4b45', { rough: 0.5, metal: 0.3 });
  const g = G(M(cyl(0.24, 0.25, 0.85, 12), c), M(cyl(0.27, 0.22, 0.1, 12), c, 0, 0.85), M(box(0.2, 0.02, 0.06), flat('#1a1b1b'), 0, 0.95, 0.12));
  g.userData.keep = 0.45; return g;
}

// Railing along x (length L): square posts every `post` m, top and bottom rails, vertical bars. Defaults
// follow the drain-side railing (1.0 m, 75 mm posts at 1.5 m, 20 mm bars at 120 mm). Lean spots face +z.
export function railing(L, o = {}) {
  const h = o.h ?? 1.0, ps = o.post ?? 1.5, mat = flat(o.color || '#3c4a44', { metal: 0.4, rough: 0.5 }), g = new THREE.Group();
  const n = Math.max(1, Math.round(L / ps));
  for (let i = 0; i <= n; i++) g.add(M(box(0.075, h, 0.075), mat, i * L / n, h / 2, 0));
  g.add(M(box(L, 0.05, 0.06), mat, L / 2, h - 0.025, 0), M(box(L, 0.04, 0.04), mat, L / 2, 0.12, 0));
  if (o.bars !== false) {
    const bars = []; const gap = o.bar ?? 0.12;
    for (let x = gap; x < L - 0.04; x += gap) bars.push(new THREE.BoxGeometry(0.02, h - 0.17, 0.02).translate(x, 0.12 + (h - 0.17) / 2, 0));
    g.add(M(mergeGeos(bars), mat));
  }
  g.userData.lean = Array.from({ length: Math.max(1, Math.floor(L / 0.8)) }, (_, i) => ({ x: 0.4 + i * 0.8, z: 0.42, yaw: Math.PI, railH: h, railD: 0.42 }));
  g.userData.keepLine = [0, 0, L, 0];
  return g;
}
function mergeGeos(geos) { const pos = []; for (const g of geos) { const ng = g.toNonIndexed(); pos.push(...ng.attributes.position.array); } const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.computeVertexNormals(); return out; }

// Generic sign pole: galvanised 76 mm pole with a plain blue sign plate (white arrow pictogram only).
export function signPole(o = {}) {
  const h = o.h ?? 2.8, g = G(M(cyl(0.038, 0.038, h, 8), galv()));
  const plate = M(box(0.6, 0.45, 0.02), flat('#1f4f9a', { rough: 0.5 }), 0, h - 0.3, 0.04);
  const arrow = M(box(0.3, 0.06, 0.005), flat('#f2f2ee'), 0, h - 0.3, 0.053, false), head = M(new THREE.ConeGeometry(0.07, 0.12, 3).rotateZ(-Math.PI / 2), flat('#f2f2ee'), 0.18, h - 0.3, 0.053, false);
  g.add(plate, arrow, head); g.userData.keep = 0.3; return g;
}

// Pedestrian signal pole: round grey pole 3 m, pedestrian head (red and green figures), a blue sign plate,
// a push-button unit at 1.1 m (black oval plate, blue disc). Faces +z (towards the crossing).
export function pedSignalPole(o = {}) {
  const g = G(M(cyl(0.075, 0.07, 3.0, 10), galv()));
  // black-and-white banded base
  for (let i = 0; i < 3; i++) g.add(M(cyl(0.078, 0.078, 0.15, 10), flat(i % 2 ? '#e8e6e0' : '#1d1e20'), 0, 0.15 * i, 0));
  const head = G(M(box(0.3, 0.62, 0.2), flat('#1b1c1e', { rough: 0.5 })), M(box(0.2, 0.22, 0.01), flat('#3a1010', { emissive: o.green ? '#000000' : '#c4271c', ei: 1.4 }), 0, 0.15, 0.105, false), M(box(0.2, 0.22, 0.01), flat('#0d2a18', { emissive: o.green ? '#2fbf5a' : '#000000', ei: 1.4 }), 0, -0.15, 0.105, false));
  head.position.set(0, 2.45, 0.2); g.add(head);
  g.add(M(box(0.6, 0.45, 0.02), flat('#1f4f9a'), 0, 2.95, 0.09));
  const pb = G(M(box(0.11, 0.18, 0.05), flat('#141516')), M(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12).rotateX(Math.PI / 2), flat('#2457b0'), 0, 0.03, 0.028, false), M(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10).rotateX(Math.PI / 2), steel(), 0, -0.045, 0.03, false));
  pb.position.set(0, 1.1, 0.1); g.add(pb);
  g.userData.keep = 0.4; return g;
}
// Vehicle signal mast: grey pole with a curved arm reaching over the road (+z) and two 3-aspect heads.
export function signalMast(o = {}) {
  const reach = o.reach ?? 7, g = G(M(cyl(0.12, 0.1, 6.2, 10), galv()));
  const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(0, 6.0 + Math.sin(t * Math.PI / 2) * 0.6 - t * t * 0.3, t * reach)); }
  g.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.07, 6), galv()));
  const head = z => { const h = G(M(box(0.36, 1.0, 0.25), flat('#1b1c1e', { rough: 0.5 }))); [['#c4271c', 0.3, 1], ['#3a2c0c', 0, 0], ['#0c2a14', -0.3, 0]].forEach(([c, y, on]) => h.add(M(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12).rotateX(Math.PI / 2), flat(c, { emissive: on ? c : '#000000', ei: 1.5 }), 0, y, 0.13, false))); h.position.set(0, 5.6, z); h.rotation.y = Math.PI / 2; return h; };
  g.add(head(reach * 0.55), head(reach * 0.95), head(0.25));
  g.add(M(box(0.6, 1.2, 0.4), flat('#8f9497', { metal: 0.3, rough: 0.5 }), 0.6, 0.6, -0.4));
  g.userData.keep = 0.8; return g;
}

// Bus-stop style shelter: 3 m modules (n), 2.2 m deep here, mono-pitch roof falling to the back (3 degrees),
// eave 2.7 m, columns at the back on module lines, a rear screen of panels, a long bench, an info panel.
export function busShelter(o = {}) {
  const n = o.modules ?? 3, L = n * 3, D = o.depth ?? 2.2, H = 2.75, g = new THREE.Group(), col = flat('#4a5054', { metal: 0.4, rough: 0.45 });
  const roof = M(box(L + 0.3, 0.12, D + 0.5), flat('#d9dbd6', { rough: 0.6 }), 0, H + 0.1, 0); roof.rotation.x = -0.05; g.add(roof);
  g.add(M(box(L + 0.32, 0.22, 0.06), flat('#3f6e8f', { rough: 0.5 }), 0, H + 0.06, D / 2 + 0.25)); // fascia
  for (let i = 0; i <= n; i++) { const x = -L / 2 + i * 3; g.add(M(box(0.12, H + 0.1, 0.12), col, x, (H + 0.1) / 2, -D / 2 + 0.1)); g.add(M(box(0.1, 0.1, D + 0.2), col, x, H - 0.02, 0)); }
  for (let i = 0; i < n; i++) { if (i === n - 1 && o.panel !== false) continue; g.add(M(box(2.9, 1.9, 0.02), flat('#9fb2ba', { rough: 0.15, metal: 0.2 }), -L / 2 + 1.5 + i * 3, 1.15, -D / 2 + 0.06)); }
  if (o.panel !== false) g.add(M(box(1.3, 1.9, 0.18), flat('#2b2f33'), L / 2 - 0.9, 1.15, -D / 2 + 0.2), M(box(1.1, 1.6, 0.01), flat('#e7e9e4', { emissive: '#40423e' }), L / 2 - 0.9, 1.2, -D / 2 + 0.295, false));
  const b = bench({ kind: 'slab', L: 3.6 }); b.position.set(-L / 2 + 2.4, 0, -D / 2 + 0.45); g.add(b);
  g.userData.seats = b.userData.seats.map(s => ({ ...s, x: s.x + b.position.x, z: s.z + b.position.z }));
  g.userData.seatInfo = b.userData.seatInfo; g.userData.benchAt = [b.position.x, b.position.z, b.userData.size];
  g.userData.shelter = [-L / 2 + 0.3, -D / 2 + 0.7, L / 2 - 0.3, D / 2 + 0.1];
  g.userData.columns = Array.from({ length: n + 1 }, (_, i) => [-L / 2 + i * 3, -D / 2 + 0.1]);
  return g;
}

// Covered walkway (linkway) along x, width W: flat roof (3 degree fall), columns on one or both sides at
// `bay` spacing, fascia, light fittings under the roof. Headroom 2.4 m.
export function coveredWalkway(L, o = {}) {
  const W = o.W ?? 3, bay = o.bay ?? 6, H = 2.55, g = new THREE.Group(), col = flat(o.colColor || '#5a6166', { metal: 0.4, rough: 0.45 });
  const roof = M(box(L, 0.1, W + 0.3), flat('#cfd2cc', { rough: 0.55 }), L / 2, H + 0.12, W / 2); roof.rotation.x = 0.05; g.add(roof);
  g.add(M(box(L, 0.28, 0.08), flat(o.fascia || '#6f8f7a', { rough: 0.5 }), L / 2, H + 0.06, W + 0.15), M(box(L, 0.2, 0.08), flat(o.fascia || '#6f8f7a', { rough: 0.5 }), L / 2, H + 0.1, -0.15));
  const nb = Math.max(1, Math.round(L / bay)), cols = [];
  for (let i = 0; i <= nb; i++) {
    const x = i * L / nb;
    for (const z of o.bothSides === false ? [W - 0.12] : [0.12, W - 0.12]) { g.add(M(box(0.15, H + 0.1, 0.15), col, x, (H + 0.1) / 2, z)); cols.push([x, z]); }
    g.add(M(box(0.12, 0.16, W), col, x, H - 0.02, W / 2));
    if (i < nb) g.add(M(box(0.5, 0.05, 0.14), flat('#f3efe4', { emissive: '#4a463c' }), x + L / nb / 2, H - 0.03, W / 2, false));
  }
  g.add(M(box(L, 0.12, 0.12), col, L / 2, H - 0.02, 0.12), M(box(L, 0.12, 0.12), col, L / 2, H - 0.02, W - 0.12));
  g.userData.shelter = [0.3, 0.3, L - 0.3, W - 0.3]; g.userData.columns = cols;
  return g;
}

// Plain building massing: a podium (floors x floorH) with a glazing grid on its street face, an optional
// recessed ground floor under a canopy, and an optional tower above set back. Faces +z.
export function building(L, D, o = {}) {
  const floors = o.floors ?? 3, fh = o.floorH ?? 4.5, H = floors * fh, g = new THREE.Group();
  const gl = MAT.glazing(fh, o.mod ?? 1.6, o.glass || '#9cb2b8');
  const body = new THREE.BoxGeometry(L, H - (o.recess ? fh : 0), D).translate(0, (H + (o.recess ? fh : 0)) / 2, -D / 2);
  planarUV(body, gl.userData.size, 'z'); g.add(M(body, gl));
  if (o.recess) {
    const r = o.recess; const gf = new THREE.BoxGeometry(L, fh, D - r).translate(0, fh / 2, -r - (D - r) / 2); planarUV(gf, gl.userData.size, 'z'); g.add(M(gf, gl));
    g.add(M(box(L, 0.3, r + 0.2), flat('#d6d4cd'), 0, fh - 0.15, -r / 2 + 0.1));
    for (let x = -L / 2 + 0.6; x <= L / 2; x += o.colBay ?? 8.4) g.add(M(cyl(0.45, 0.45, fh, 12), flat('#cfc8b8', { rough: 0.6 }), x, 0, -0.5));
  }
  if (o.tower) { const t = new THREE.BoxGeometry(L * 0.8, o.tower, D * 0.7).translate(0, H + o.tower / 2, -D * 0.45); planarUV(t, gl.userData.size, 'z'); g.add(M(t, MAT.glazing(fh * 0.8, 1.5, o.towerGlass || '#4f6a6f'))); }
  return g;
}
// Two-storey corner shophouse block as massing: plastered volume, arcade of arches at 3.2 m, hip roof.
export function shophouse(L, o = {}) {
  const D = o.D ?? 12, H = 9, g = new THREE.Group(), pl = MAT.plaster(o.color || '#a9c2ad');
  const upper = new THREE.BoxGeometry(L, H - 3.6, D).translate(0, 3.6 + (H - 3.6) / 2, -D / 2); planarUV(upper, 2, 'auto'); g.add(M(upper, pl));
  const back = new THREE.BoxGeometry(L, 3.6, D - 1.8).translate(0, 1.8, -1.8 - (D - 1.8) / 2); planarUV(back, 2, 'auto'); g.add(M(back, pl));
  for (let x = -L / 2; x <= L / 2 + 0.01; x += 3.2) { const p = new THREE.BoxGeometry(0.5, 3.6, 0.5).translate(x, 1.8, -0.25); planarUV(p, 2, 'auto'); g.add(M(p, pl)); }
  for (let x = -L / 2 + 1.6; x < L / 2; x += 3.2) { const a = M(new THREE.CylinderGeometry(1.35, 1.35, 0.45, 12, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), pl, x, 2.6, -0.25); a.rotation.set(Math.PI / 2, 0, 0); a.scale.set(1, 1, 0.55); g.add(a); }
  for (let x = -L / 2 + 1.6; x < L / 2; x += 3.2) g.add(M(box(1.4, 2.4, 0.06), flat('#3d4a46', { rough: 0.3 }), x, 5.8, 0.02));
  const roof = new THREE.ConeGeometry(Math.hypot(L, D) / 2 * 1.02, 2.4, 4, 1).rotateY(Math.PI / 4); roof.scale(L / Math.hypot(L, D) * 1.41, 1, D / Math.hypot(L, D) * 1.41); roof.translate(0, H + 1.2, -D / 2);
  g.add(M(roof, flat('#9b5a45', { rough: 0.7, flatShading: true })));
  return g;
}
// Overhead glass tube bridge spanning along z (length L) at height y, diameter dm.
export function tubeBridge(L, y, dm = 5.5) {
  const g = new THREE.Group();
  const tube = new THREE.CylinderGeometry(dm / 2, dm / 2, L, 16, 6, true).rotateX(Math.PI / 2);
  tube.scale(1.1, 0.8, 1);
  g.add(M(tube, flat('#5f8079', { rough: 0.12, metal: 0.35, side: THREE.DoubleSide }), 0, y + dm * 0.4, 0));
  const frame = flat('#2e3a38', { metal: 0.5, rough: 0.4 });
  for (let z = -L / 2; z <= L / 2; z += 1.6) { const r = new THREE.TorusGeometry(dm / 2 + 0.02, 0.05, 4, 16); r.scale(1.1, 0.8, 1); g.add(M(r, frame, 0, y + dm * 0.4, z)); }
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.add(M(box(0.06, 0.06, L), frame, Math.cos(a) * dm / 2 * 1.1, y + dm * 0.4 + Math.sin(a) * dm / 2 * 0.8, 0)); }
  return g;
}
