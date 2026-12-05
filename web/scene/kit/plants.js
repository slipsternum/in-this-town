// Planting: hedges, shrub clumps and low-poly trees with real trunk and crown shapes. Faceted (flat shaded)
// to match the characters; crowns are clusters of jittered icosahedra with per-vertex colour (lighter on
// top, darker underneath and inside).
import * as THREE from '../../vendor/three/build/three.module.js';
import { flat } from './materials.js';

const rngOf = s => { let v = (s * 9301 + 49297) % 233280 || 1; return () => (v = (v * 16807) % 2147483647) / 2147483647; };
const leafMat = () => flat('#ffffff', { vc: true, flatShading: true, rough: 0.85 });
const barkMat = hex => flat(hex, { flatShading: true, rough: 0.9 });

// a lumpy blob: icosahedron, jittered, coloured by height and facing
function clump(r, sx, sy, sz, base, rnd, detail = 1) {
  let g = new THREE.IcosahedronGeometry(r, detail); if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3);
    if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * 0.32);
    const f = seen.get(k); p.setXYZ(i, p.getX(i) * f * sx, p.getY(i) * f * sy, p.getZ(i) * f * sz);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color(base), hsl = {}; c.getHSL(hsl);
  for (let i = 0; i < p.count; i += 3) {
    const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3, v = 0.62 + 0.38 * (ny * 0.5 + 0.5) + (rnd() - 0.5) * 0.12;
    const cc = new THREE.Color().setHSL(hsl.h + (rnd() - 0.5) * 0.02, hsl.s * (0.9 + rnd() * 0.2), hsl.l * v);
    for (let j = 0; j < 3; j++) col.set([cc.r, cc.g, cc.b], (i + j) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const limb = (a, b, r0, r1, seg = 6) => {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z);
  return g;
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function assemble(trunks, leaves, bark) {
  const g = new THREE.Group();
  const add = (geos, mat) => geos.forEach(geo => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; g.add(m); });
  add(trunks, barkMat(bark)); add(leaves, leafMat());
  return g;
}

// Tree types (heights in metres, scaled by o.scale):
// 'rain'     spreading umbrella crown, short stout trunk forking into 4 to 5 limbs (clear stem 2.5 m)
// 'angsana'  dense dome crown on a straight trunk (clear stem 2.5 m), slightly weeping edge
// 'columnar' narrow upright oval crown, straight trunk (clear stem 2 m)
// 'young'    a newly planted street tree, 1.8 m clear stem, small crown, with a timber stake frame
export function tree(type = 'rain', o = {}) {
  const r = rngOf(o.seed ?? 7), s = o.scale ?? 1, T = [], Lv = [];
  const leaf = o.leaf || { rain: '#55762f', angsana: '#46682a', columnar: '#3f5f2c', young: '#5f8236' }[type];
  const barkC = o.bark || { rain: '#5a4a3c', angsana: '#6b6156', columnar: '#4c4038', young: '#6e5e4c' }[type];
  if (type === 'rain') {
    const fork = 2.6 * s; T.push(limb(V(0, 0, 0), V(0, fork, 0), 0.42 * s, 0.34 * s, 7));
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5, out = (3.2 + r() * 1.4) * s, up = (3.2 + r() * 1.2) * s;
      const tip = V(Math.cos(a) * out, fork + up, Math.sin(a) * out);
      T.push(limb(V(0, fork - 0.2 * s, 0), tip, 0.24 * s, 0.1 * s));
      // secondary branch outward and the crown clump at its tip
      const tip2 = tip.clone().add(V(Math.cos(a + 0.6) * 1.6 * s, 0.6 * s, Math.sin(a + 0.6) * 1.6 * s)); T.push(limb(tip, tip2, 0.1 * s, 0.05 * s, 5));
      Lv.push(clump(1, 2.9 * s, 1.15 * s, 2.9 * s, leaf, r).translate(tip.x * 1.15, tip.y + 0.9 * s, tip.z * 1.15));
    }
    Lv.push(clump(1, 3.4 * s, 1.5 * s, 3.4 * s, leaf, r).translate(0, fork + 4.4 * s, 0));
    for (let i = 0; i < 6; i++) { const a = r() * 6.28, d = (2 + r() * 2.5) * s; Lv.push(clump(1, 2 * s, 0.9 * s, 2 * s, leaf, r).translate(Math.cos(a) * d, fork + (4.6 + r()) * s, Math.sin(a) * d)); }
  } else if (type === 'angsana') {
    const fork = 2.6 * s; T.push(limb(V(0, 0, 0), V(0, fork + 1.2 * s, 0), 0.3 * s, 0.22 * s, 7));
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); T.push(limb(V(0, fork, 0), V(Math.cos(a) * 1.8 * s, fork + 2.6 * s, Math.sin(a) * 1.8 * s), 0.16 * s, 0.07 * s)); }
    Lv.push(clump(1, 3.6 * s, 2.6 * s, 3.6 * s, leaf, r).translate(0, fork + 3.6 * s, 0));
    for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + r() * 0.4; Lv.push(clump(1, 1.6 * s, 1.3 * s, 1.6 * s, leaf, r).translate(Math.cos(a) * 2.9 * s, fork + (2.4 + r() * 1.2) * s, Math.sin(a) * 2.9 * s)); }
  } else if (type === 'columnar') {
    T.push(limb(V(0, 0, 0), V(0, 7 * s, 0), 0.22 * s, 0.1 * s, 6));
    for (let i = 0; i < 4; i++) Lv.push(clump(1, (1.9 - i * 0.3) * s, 1.7 * s, (1.9 - i * 0.3) * s, leaf, r).translate((r() - 0.5) * 0.4 * s, (3.4 + i * 1.7) * s, (r() - 0.5) * 0.4 * s));
  } else {
    T.push(limb(V(0, 0, 0), V(0, 3.4 * s, 0), 0.08 * s, 0.05 * s, 6));
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); T.push(limb(V(0, 1.9 * s, 0), V(Math.cos(a) * 0.8 * s, 3.1 * s, Math.sin(a) * 0.8 * s), 0.05 * s, 0.02 * s, 5)); }
    Lv.push(clump(1, 1.5 * s, 1.3 * s, 1.5 * s, leaf, r).translate(0, 3.5 * s, 0));
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); Lv.push(clump(1, 0.9 * s, 0.8 * s, 0.9 * s, leaf, r).translate(Math.cos(a) * 0.9 * s, 3.0 * s, Math.sin(a) * 0.9 * s)); }
    // stake frame: three timber posts with cross ties
    for (let i = 0; i < 3; i++) { const a = i * 2.09; T.push(limb(V(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35), V(Math.cos(a) * 0.3, 1.5, Math.sin(a) * 0.3), 0.03, 0.03, 4)); }
  }
  const g = assemble(T, Lv, barkC);
  g.userData.trunkR = { rain: 0.45, angsana: 0.32, columnar: 0.24, young: 0.4 }[type] * s; // keep-out radius
  return g;
}

// Tree pit: a square of mulch with a steel grille frame, set in paving (size m), top at y.
export function treePit(size = 1.5, y = 0.15) {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, y - 0.03, 0), flat('#4e3f31', { rough: 1 })); soil.receiveShadow = true; g.add(soil);
  const fm = flat('#45494c', { rough: 0.5, metal: 0.5 });
  for (const [w, d, x, z] of [[size, 0.06, 0, -size / 2], [size, 0.06, 0, size / 2], [0.06, size, -size / 2, 0], [0.06, size, size / 2, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d).translate(x, y - 0.01, z), fm); b.receiveShadow = true; g.add(b); }
  return g;
}

// Hedge: a clipped box along x with a lumpy top and per-vertex colour (length L, height h, depth w).
export function hedge(L, o = {}) {
  const h = o.h ?? 0.9, w = o.w ?? 0.8, r = rngOf(o.seed ?? 3), nx = Math.max(2, Math.round(L / 0.35));
  let g = new THREE.BoxGeometry(L, h, w, nx, 3, 3).translate(L / 2, h / 2, w / 2).toNonIndexed();
  const p = g.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    if (!seen.has(k)) seen.set(k, [(r() - 0.5) * 0.08, (r() - 0.3) * 0.1, (r() - 0.5) * 0.08]);
    const d = seen.get(k), y = p.getY(i); if (y > 0.05) p.setXYZ(i, p.getX(i) + d[0], y + (y > h - 0.05 ? d[1] : 0), p.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(p.count * 3), base = new THREE.Color(o.color || '#476a2b');
  for (let i = 0; i < p.count; i += 3) { const v = 0.7 + 0.3 * (n.getY(i) * 0.5 + 0.5) + (r() - 0.5) * 0.15; for (let j = 0; j < 3; j++) col.set([base.r * v, base.g * v, base.b * v], (i + j) * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, leafMat()); m.castShadow = true; m.receiveShadow = true;
  const grp = new THREE.Group(); grp.add(m); return grp;
}

// Low shrub bed: clumps scattered in a rectangle L x W (heights 0.4 to 0.9 m), mixed greens.
export function shrubs(L, W, o = {}) {
  const r = rngOf(o.seed ?? 5), geos = [], cols = ['#4f7a30', '#3d6328', '#6a8a3a', '#5b6e2e'];
  const n = Math.round(L * W * (o.density ?? 1.6));
  for (let i = 0; i < n; i++) {
    const x = 0.3 + r() * (L - 0.6), z = 0.3 + r() * (W - 0.6), hh = 0.35 + r() * 0.45, rr = 0.3 + r() * 0.25;
    geos.push(clump(1, rr, hh * 0.6, rr, cols[Math.floor(r() * cols.length)], r, 0).translate(x, (o.y ?? 0.15) + hh * 0.45, z));
  }
  return assemble([], geos, '#000');
}
