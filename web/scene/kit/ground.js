// Ground elements. Each function returns a THREE.Group covering x in [0, L] (along the street) and z in
// [0, W] (across it, +z towards the viewer side of the band), with its top surface at userData.top.
// Road level is y = 0; footpaths sit on top of a 150 mm kerb.
import * as THREE from '../../vendor/three/build/three.module.js';
import { MAT, flat, markWhite, markYellow, planarUV } from './materials.js';

export const FOOT_H = 0.15; // kerb upstand: footpath top above the road
const mesh = (geo, mat, o = {}) => { if (mat.userData && mat.userData.size) planarUV(geo, mat.userData.size, o.axis || 'auto'); const m = new THREE.Mesh(geo, mat); m.castShadow = o.cast ?? false; m.receiveShadow = true; return m; };
const boxAt = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const quad = (x0, z0, x1, z1, y) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
const group = (top, ...kids) => { const g = new THREE.Group(); kids.flat().forEach(k => k && g.add(k)); g.userData.top = top; return g; };

// Footpath paving, a slab of the chosen surface: insitu (broom-finished concrete, saw cuts at 1.5 m), slab
// (400 mm precast), pavers (herringbone interlocking), granite (600 x 300 running bond).
export function paving(L, W, o = {}) {
  const h = o.h ?? FOOT_H, mat = MAT[o.type || 'insitu']();
  const g = group(h, mesh(boxAt(0, h - 0.12, 0, L, h, W), mat));
  // a band of a second surface parallel to the kerb (e.g. light/dark granite chevrons on a shopping street)
  if (o.band) {
    const { z0, w, a = 'graniteLight', b = 'graniteDark', tooth = 1.2 } = o.band;
    const n = Math.ceil(L / tooth);
    const ga = [], gb = [];
    for (let i = 0; i < n; i++) {
      const x0 = i * tooth, x1 = Math.min(L, x0 + tooth);
      // zig-zag: each tooth is a parallelogram, alternating light and dark
      const s = new THREE.Shape(); const up = i % 2 === 0;
      // drawn with y = -z, so rotating by -90 degrees about x lays it face up at the right z
      s.moveTo(x0, -z0); s.lineTo(x0, -(z0 + w * (up ? 0.5 : 1))); s.lineTo(x1, -(z0 + w * (up ? 1 : 0.5))); s.lineTo(x1, -(z0 + (up ? w * 0.5 : 0))); s.closePath();
      const geo = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, h + 0.002, 0);
      ga.push(geo);
    }
    const strip = (geos, m) => { const merged = new THREE.Group(); geos.forEach(ge => merged.add(mesh(ge, MAT[m](), { axis: 'y' }))); return merged; };
    // a dark granite band with a light zig-zag stripe on it
    g.add(mesh(quad(0, z0, L, z0 + w, h + 0.001), MAT[b](), { axis: 'y' }), strip(ga, a));
  }
  return g;
}

// Kerb: precast or granite unit (default 125 wide, 150 exposed, top front arris chamfered), extruded along
// x, its road face at z = 0, back face at z = w. Optional painted blocks (alternate black and white, 1 m).
export function kerb(L, o = {}) {
  const h = o.h ?? FOOT_H, w = o.w ?? 0.125, c = o.chamfer ?? 0.025, base = -0.1;
  const prof = new THREE.Shape(); prof.moveTo(0, base); prof.lineTo(0, h - c); prof.lineTo(c, h); prof.lineTo(w, h); prof.lineTo(w, base); prof.closePath();
  const piece = (x0, x1, mat) => mesh(extrudeX(prof, x0, x1), mat, { cast: true });
  const g = group(h);
  if (o.paint) for (let x = 0, i = 0; x < L; x += 1, i++) g.add(piece(x, Math.min(L, x + 1), flat(i % 2 ? '#1d1e20' : '#e9e7e1', { rough: 0.6 })));
  else g.add(piece(0, L, o.granite ? MAT.kerbGranite() : MAT.kerb()));
  // channel: a 300 mm concrete gutter strip at road level in front of the kerb, with a grime line
  if (o.channel !== false) { g.add(mesh(quad(0, -0.3, L, 0, 0.004), MAT.kerb(), { axis: 'y' })); g.add(mesh(quad(0, -0.05, L, 0, 0.005), flat('#5d5a54', { rough: 0.95 }))); }
  return g;
}
// extrude a profile drawn in (z, y) along x from x0 to x1. Swapping axes mirrors the mesh, so the triangle
// winding is reversed to keep the faces pointing out.
export function extrudeX(prof, x0, x1) {
  let geo = new THREE.ExtrudeGeometry(prof, { depth: x1 - x0, bevelEnabled: false, curveSegments: 4 });
  if (geo.index) geo = geo.toNonIndexed();
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const sx = p.getX(i), sy = p.getY(i), sz = p.getZ(i); p.setXYZ(i, x0 + sz, sy, sx); }
  for (let i = 0; i < p.count; i += 3) { const ax = p.getX(i + 1), ay = p.getY(i + 1), az = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, ax, ay, az); }
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv'); geo.computeVertexNormals();
  return geo;
}

// Kerb ramp (drop kerb): width along x, the footpath ramps down at 1:12 to a 20 mm lip over depth d, flared
// sides, two rows of tactile tiles (600 mm) at the foot. Covers x in [0, wr + 2 flare], z in [0, d].
export function dropKerb(wr = 1.8, o = {}) {
  const h = o.h ?? FOOT_H, d = o.depth ?? h * 12, lip = 0.02, fl = o.flare ?? 0.9, mat = MAT[o.type || 'insitu']();
  const g = group(h);
  // ramp surface: grid of 2 x 2 quads, heights by position
  const ht = (x, z) => {
    const center = lip + (h - lip) * Math.min(1, z / d);
    if (x < fl) return h + (center - h) * (x / fl); // flare: back up to full height at the outer edge
    if (x > fl + wr) return center + (h - center) * ((x - fl - wr) / fl);
    return center;
  };
  const Wt = wr + 2 * fl, NX = 12, NZ = 6, pos = [], idx = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const x = Wt * i / NX, z = d * j / NZ; pos.push(x, ht(x, z), z); }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const top = new THREE.BufferGeometry(); top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); top.setIndex(idx); top.computeVertexNormals();
  g.add(mesh(top, mat, { axis: 'y' }));
  g.add(mesh(boxAt(0, -0.1, 0, Wt, lip - 0.001, d), mat));
  // tactile tiles: two rows at the foot of the ramp, across its full width
  const tq = quad(fl, 0.05, fl + wr, 0.65, 0).toNonIndexed(); const tp = tq.attributes.position; for (let i = 0; i < tp.count; i++) tp.setY(i, ht(tp.getX(i), tp.getZ(i)) + 0.004);
  tq.computeVertexNormals(); g.add(mesh(tq, o.steelStuds ? MAT.tactileSteel() : MAT.tactile(), { axis: 'y' }));
  // the lowered kerb lip
  g.add(mesh(boxAt(0, -0.1, -0.0, Wt, lip, 0.125), MAT[o.granite ? 'kerbGranite' : 'kerb']()));
  g.add(mesh(quad(0, -0.3, Wt, 0, 0.004), MAT.kerb(), { axis: 'y' }));
  g.userData.span = Wt;
  return g;
}

// Road: asphalt from z = 0 to W with lanes (laneW each, from the near kerb), lane lines (white dashed),
// centre line (double white, or double yellow for no stopping), kerb-side single yellow line.
export function road(L, W, o = {}) {
  const laneW = o.laneW ?? 3.4, g = group(0, mesh(quad(0, 0, L, W, 0), MAT.asphalt(), { axis: 'y' }));
  const marks = [], yel = [];
  const dashes = (z, dash, gap, w, phase = 0) => { for (let x = phase; x < L; x += dash + gap) marks.push(quad(x, z - w / 2, Math.min(L, x + dash), z + w / 2, 0.004)); };
  const nl = Math.round(W / laneW), centre = o.centre ?? (o.twoWay ? Math.floor(nl / 2) : null);
  for (let i = 1; i < nl; i++) {
    const z = i * W / nl;
    if (i === centre) { marks.push(quad(0, z - 0.2, L, z - 0.08, 0.004), quad(0, z + 0.08, L, z + 0.2, 0.004)); }
    else dashes(z, o.dash ?? 2, o.gap ?? 4, 0.12, (i * 1.3) % 3);
  }
  // kerb-side yellow line(s), 350 mm off the kerb
  for (const z of o.kerbLines ?? [0.35, W - 0.35]) { yel.push(quad(0, z - 0.05, L, z + 0.05, 0.004)); if (o.doubleYellow) yel.push(quad(0, z + (z < W / 2 ? 0.15 : -0.25), L, z + (z < W / 2 ? 0.25 : -0.15), 0.004)); }
  // lane arrows (straight), simple shapes
  if (o.arrows) for (const [x, i, dir] of o.arrows) { const z = (i + 0.5) * W / nl; marks.push(arrowGeo(x, z, dir)); }
  const mg = g; marks.forEach(m => mg.add(mesh(m, markWhite()))); yel.forEach(m => mg.add(mesh(m, markYellow())));
  g.userData.lanes = nl; g.userData.laneW = W / nl;
  return g;
}
function arrowGeo(x, z, dir) {
  const s = new THREE.Shape(), L = 5, sw = 0.15, hw = 0.45, hl = 1.6;
  s.moveTo(0, -sw); s.lineTo(L - hl, -sw); s.lineTo(L - hl, -hw); s.lineTo(L, 0); s.lineTo(L - hl, hw); s.lineTo(L - hl, sw); s.lineTo(0, sw); s.closePath();
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(dir > 0 ? 0 : Math.PI).translate(x, 0.004, z);
}

// Pedestrian crossing markings across a road of width W, centred at x = cx, crossing width cw. 'signal':
// two rows of white dashes (450 x 200, 450 gaps) and stop lines 1.2 m back; 'zebra': 600 mm bars.
export function crossing(W, cx, cw = 4, o = {}) {
  const g = group(0), marks = [];
  if ((o.type || 'signal') === 'signal') {
    for (const ex of [cx - cw / 2, cx + cw / 2]) for (let z = 0.3; z < W - 0.3; z += 0.9) marks.push(quad(ex - 0.1, z, ex + 0.1, z + 0.45, 0.005));
    // stop lines across each half, 1.2 m before the crossing on the approach side
    const half = W / 2;
    marks.push(quad(cx - cw / 2 - 1.5, 0.2, cx - cw / 2 - 1.2, half - 0.2, 0.005));
    marks.push(quad(cx + cw / 2 + 1.2, half + 0.2, cx + cw / 2 + 1.5, W - 0.2, 0.005));
  } else for (let z = 0.4; z < W - 0.4; z += 1.2) marks.push(quad(cx - cw / 2, z, cx + cw / 2, z + 0.6, 0.005));
  marks.forEach(m => g.add(mesh(m, markWhite())));
  return g;
}

// Drain grating in a steel frame (default 700 x 850), flush with the surface at y.
export function grating(w = 0.85, d = 0.7, y = 0) {
  const g = group(y, mesh(quad(0.04, 0.04, w - 0.04, d - 0.04, y + 0.003), MAT.grating(), { axis: 'y' }));
  for (const [x0, z0, x1, z1] of [[0, 0, w, 0.04], [0, d - 0.04, w, d], [0, 0, 0.04, d], [w - 0.04, 0, w, d]]) g.add(mesh(boxAt(x0, y - 0.02, z0, x1, y + 0.006, z1), flat('#6e7275', { metal: 0.5, rough: 0.5 })));
  return g;
}

// Open U-drain (precast, 150 mm walls) along x, inner width w, depth d, top flush with the ground at y.
export function openDrain(L, o = {}) {
  const w = o.w ?? 0.9, d = o.d ?? 0.8, t = 0.15, y = o.y ?? FOOT_H, cm = MAT.kerb();
  const g = group(y,
    mesh(boxAt(0, y - d - t, 0, L, y, t), cm), mesh(boxAt(0, y - d - t, t + w, L, y, 2 * t + w), cm),
    mesh(boxAt(0, y - d - t, t, L, y - d, t + w), cm),
    mesh(quad(0, t, L, t + w, y - d + 0.03), flat('#3a3e38', { rough: 0.25 })), // a skin of standing water
  );
  // unit joints every metre
  for (let x = 1; x < L; x += 1) for (const z of [0, t + w]) g.add(mesh(boxAt(x - 0.006, y - 0.002, z - 0.001, x + 0.006, y + 0.001, z + t + 0.001), flat('#7a776f')));
  g.userData.width = w + 2 * t;
  return g;
}

// Cycling path: brown-red surface, flush, with the cyclist symbol (yellow) and a centre dashed line.
export function cyclePath(L, W = 2, o = {}) {
  const h = o.h ?? FOOT_H, g = group(h, mesh(boxAt(0, h - 0.1, 0, L, h, W), MAT.red()));
  for (let x = 0.5; x < L; x += 3) g.add(mesh(quad(x, W / 2 - 0.05, Math.min(L, x + 1.5), W / 2 + 0.05, h + 0.003), markWhite()));
  for (let x = o.logoAt ?? 6; x < L - 1; x += o.logoEvery ?? 20) g.add(cyclistSymbol(x, W * 0.28, h + 0.004), cyclistSymbol(x + 2.2, W * 0.72, h + 0.004, Math.PI));
  return g;
}
// a generic cyclist pictogram as flat yellow shapes: two wheels, frame, rider (about 1.0 x 0.6 m)
function cyclistSymbol(x, z, y, rot = 0) {
  const g = new THREE.Group(), m = markYellow();
  const ring = r => new THREE.RingGeometry(r - 0.035, r, 16).rotateX(-Math.PI / 2);
  for (const dx of [-0.32, 0.32]) { const w = new THREE.Mesh(ring(0.2), m); w.position.set(dx, 0, 0); g.add(w); }
  const bar = (x0, z0, x1, z1, t = 0.035) => { const l = Math.hypot(x1 - x0, z1 - z0), b = new THREE.Mesh(new THREE.PlaneGeometry(l, t).rotateX(-Math.PI / 2), m); b.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); b.rotation.y = -Math.atan2(z1 - z0, x1 - x0); g.add(b); };
  bar(-0.32, 0, -0.02, 0); bar(-0.02, 0, 0.2, -0.18); bar(-0.32, 0, -0.08, -0.22); bar(-0.08, -0.22, 0.2, -0.18); bar(0.2, -0.18, 0.32, 0);
  bar(-0.08, -0.22, 0.02, -0.5, 0.07); const head = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10).rotateX(-Math.PI / 2), m); head.position.set(0.1, 0, -0.6); g.add(head);
  g.position.set(x, y, z); g.rotation.y = rot; g.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  return g;
}

// Shared path (park connector): 4 m dark asphalt, red edge lines, a white dashed centre line.
export function sharedPath(L, W = 4, o = {}) {
  const h = o.h ?? 0.05, g = group(h, mesh(boxAt(0, h - 0.1, 0, L, h, W), MAT.asphalt()));
  const red = flat('#9a3a2c', { rough: 0.7 });
  g.add(mesh(quad(0, 0.15, L, 0.27, h + 0.003), red), mesh(quad(0, W - 0.27, L, W - 0.15, h + 0.003), red));
  for (let x = 0.5; x < L; x += 4) g.add(mesh(quad(x, W / 2 - 0.05, Math.min(L, x + 2), W / 2 + 0.05, h + 0.003), markWhite()));
  // concrete edge strips
  g.add(mesh(boxAt(0, h - 0.12, -0.1, L, h + 0.01, 0), MAT.kerb()), mesh(boxAt(0, h - 0.12, W, L, h + 0.01, W + 0.1), MAT.kerb()));
  return g;
}

// Grass verge: a gently undulating turf surface set 25 mm below the path, its colour varied per vertex.
export function verge(L, W, o = {}) {
  const h = (o.h ?? FOOT_H) - 0.025, NX = Math.max(2, Math.round(L / 1.5)), NZ = Math.max(2, Math.round(W / 1.5));
  const geo = new THREE.PlaneGeometry(L, W, NX, NZ).rotateX(-Math.PI / 2).translate(L / 2, h, W / 2);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), edge = Math.min(x, L - x, z, W - z);
    const u = Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 1.3 - x * 0.2);
    p.setY(i, h + (edge > 0.3 ? 0.03 * u + 0.02 : 0));
    const k = 0.85 + 0.15 * u + (edge < 0.4 ? -0.08 : 0);
    col.set([k, k * (1 + 0.04 * u), k * 0.95], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = MAT.grass(); if (!m.vertexColors) { m.vertexColors = true; m.needsUpdate = true; }
  const g = group(h, mesh(geo, m, { axis: 'y' }));
  g.add(mesh(boxAt(0, h - 0.3, 0, L, h - 0.01, W), MAT.soil()));
  return g;
}
