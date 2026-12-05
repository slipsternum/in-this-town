// Hybrid skin 'h': smooth vinyl head and face on the faceted body of skin B, one SkinnedMesh per person.
// 'hfar' is the same skin built bolder for crowd distance (thicker girth, stronger colour blocks, heavier
// brows and mouth, fewer segments). Both bind to the shared lib2 rig and switch at runtime.
import * as THREE from '../../vendor/three/build/three.module.js';
import { mergeGeometries, mergeVertices } from '../../vendor/three/addons/utils/BufferGeometryUtils.js';
import { EXPR as EXPR1 } from './expr.js';
import { EXPRESSIONS, FINGERS } from './rig.js';

// Round-four expressions: sceptical and confused pushed further so they read at 8 m.
export const EXPR = {
  ...EXPR1,
  sceptical: { brow: { P: [-0.05, 0.34], N: [-0.4, -0.12] }, eye: { P: 1.05, N: 0.42 }, mouth: { w: 0.44, c: 0.22, open: 0, a: 0.42, dx: -0.04 } },
  confused: { brow: { P: [0.6, 0.2], N: [0.6, 0.13] }, eye: { P: 1.1, N: 1.05 }, mouth: { w: 0.24, c: -0.35, open: 0.5, a: -0.4, dx: 0.08 } },
};

export const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
const sat = (hex, s, l = 1) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, Math.min(1, h.s * s), Math.min(0.92, h.l * l)); return '#' + c.getHexString(); };
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
// material classes: [roughness, metalness, detail amount]; detail >= 0.7 marks cloth (saturation boost)
const M = { skin: [0.62, 0, 0.1], cloth: [0.94, 0, 1.0], hair: [0.58, 0, 0.3], leather: [0.45, 0, 0.3], metal: [0.3, 0.9, 0], eye: [0.18, 0, 0], decal: [0.7, 0, 0], sole: [0.85, 0, 0.4], screen: [0.08, 0.1, 0] };
const CFG = {
  h: { lod: 0, seg: 8, headSeg: [24, 18], hairSeg: [64, 16], girth: 1.06, F: 1 },
  hmid: { lod: 0, seg: 8, headSeg: [20, 14], hairSeg: [48, 12], girth: 1.06, F: 1.45, bold: true },
  hfar: { lod: 1, seg: 6, headSeg: [16, 12], hairSeg: [32, 8], girth: 1.1, F: 1.8, bold: true },
};

export const uniforms3 = { uSat: { value: 1 }, uRim: { value: 0.22 }, uRimCol: { value: new THREE.Color('#ffe2c0') } };
let MAT = null;
export function hybridMaterial(detailTex) {
  if (MAT) return MAT;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTex || null, roughness: 1, metalness: 1 });
  if (detailTex) detailTex.repeat.set(5, 5);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms3);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mat; varying vec3 vMat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = mat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMat; uniform float uSat; uniform float uRim; uniform vec3 uRimCol;')
      .replace('#include <map_fragment>', detailTex ? '#ifdef USE_MAP\nvec4 dt = texture2D(map, vMapUv); diffuseColor.rgb *= mix(vec3(1.0), dt.rgb, vMat.z);\n#endif' : '')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, mix(1.0, uSat, step(0.7, vMat.z)));')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      // shared rim: a soft fresnel lift, tinted by albedo so it reads as light on the material, not a glow
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);\ntotalEmissiveRadiance += uRimCol * fr * uRim * diffuseColor.rgb;');
  };
  MAT = m;
  return m;
}

function jitterGeo(geo, amt, seed) {
  if (!amt) return geo;
  let s = seed || 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const p = geo.attributes.position, seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    if (!seen.has(k)) seen.set(k, [(r() - 0.5) * amt, (r() - 0.5) * amt, (r() - 0.5) * amt]);
    const d = seen.get(k); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  return geo;
}
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// piecewise-linear table lookup, table sorted by key
const lut = (tab, x) => { if (x <= tab[0][0]) return tab[0][1]; for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return tab[tab.length - 1][1]; };

// Head surface: an ellipsoid (half-axes a, b, c) whose jaw tapers below the cheekbones. Analytic, so face
// decals are projected exactly onto it (zAt) without raycasts.
function headSurface(a, b, c) {
  const taper = uy => { const t = Math.max(0, (-0.18 - uy) / 0.82); return [1 - 0.3 * t, 1 - 0.12 * t]; };
  const surf = (ux, uy, uz) => { const [sx, sz] = taper(uy); return [ux * a * sx, uy * b, uz * c * sz * (uz < 0 ? 1.05 : 1)]; };
  const zAt = (x, y) => { const uy = y / b, [sx, sz] = taper(uy), ux = x / (a * sx); return Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)) * c * sz; };
  return { a, b, c, surf, zAt };
}
function smoothGeo(g) {
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); return m;
}
function headGeo(S, seg) {
  const g = new THREE.SphereGeometry(1, seg[0], seg[1]), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...S.surf(p.getX(i), p.getY(i), p.getZ(i)));
  return smoothGeo(g);
}

// Hair or head covering as a shell over the head surface, meshed as a grid that starts exactly on the
// hairline: columns run around an axis (azimuth phi), rows run from the edge h = lo(phi) to hi(phi), where h
// is the coordinate along the axis. Thickness ramps up from almost zero at the edge, so the hairline tapers
// into the scalp instead of ending in a lip (the lip is what read as a cap visor in round two).
// axis 'y': crown cap, phi = 0 at the face. axis 'back': -z, for coverings with a face opening.
function shellGeo(S, seg, o) {
  const NC = seg[0], NR = seg[1];
  const pos = [], col = [], idx = [];
  const back = o.axis === 'back';
  for (let j = 0; j <= NC; j++) {
    const ph = -Math.PI + 2 * Math.PI * j / NC;
    const lo = o.lo(ph), hi = Math.max(lo, o.hi ? o.hi(ph) : 1);
    const a0 = Math.acos(Math.max(-1, Math.min(1, lo))), a1 = Math.acos(Math.max(-1, Math.min(1, hi)));
    for (let i = 0; i <= NR; i++) {
      const h = Math.cos(a0 + (a1 - a0) * i / NR), rr = Math.sqrt(Math.max(0, 1 - h * h));
      const ux = rr * Math.sin(ph), uy = back ? rr * Math.cos(ph) : h, uz = back ? -h : rr * Math.cos(ph);
      const th = Math.atan2(ux, uz);
      let m = (h - lo); if (o.hi) m = Math.min(m, hi - h);
      pos.push(...vert(ux, uy, uz, th, m));
      const v = 0.82 + 0.3 * sstep(-0.6, 0.95, uy) + (o.part != null ? -0.25 * Math.exp(-Math.pow((ux - o.part) / 0.05, 2)) * sstep(0.3, 0.6, uy) : 0);
      col.push(v, v, v);
      if (i < NR && j < NC) { const a = j * (NR + 1) + i, b = a + NR + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const out = mergeVertices(g, 1e-6); out.computeVertexNormals();
  return out;
  function vert(ux, uy, uz, th, m) {
    const cv = sstep(0, o.edge || 0.12, m);
    const thick = (typeof o.thick === 'function' ? o.thick(ux, uy, uz, th) : o.thick) * cv;
    const lump = 1 + (o.lump || 0) * cv * Math.sin(th * 11 + uy * 6) * Math.sin(th * 5 - uy * 9);
    let [x, y, z] = S.surf(ux, uy, uz);
    const f = (1.006 + thick) * lump;
    x *= f; y *= f; z *= f;
    if (o.hang && uy < o.hang) {
      // hanging hair: below the hang line, keep the horizontal radius of the hang line (falls straight)
      const [hx, , hz] = S.surf(Math.sin(th), 0, Math.cos(th));
      const want = Math.hypot(hx, hz) * (1 + thick) * (o.flare ? 1 + o.flare * (o.hang - uy) : 1), now = Math.hypot(x, z) || 1;
      const t = sstep(o.hang, o.hang - 0.3, uy), k = 1 + (Math.max(want, now) / now - 1) * t;
      x *= k; z *= k;
      if (o.drop) y -= o.drop * t * cv;
    }
    return [x, y, z];
  }
}

// x-monotone region inside an ellipse between lo(x) and hi(x), as a ShapeGeometry (for face decals)
function region(cx, cy, rx, ry, lo = () => -1e9, hi = () => 1e9, N = 16) {
  const up = [], dn = [];
  for (let i = 0; i <= N; i++) {
    const u = -Math.cos(Math.PI * i / N) * 0.995, x = cx + u * rx, e = ry * Math.sqrt(Math.max(0, 1 - u * u));
    const t = Math.min(cy + e, hi(x)), b = Math.max(cy - e, lo(x));
    if (t > b + 1e-5) { up.push([x, t]); dn.push([x, b]); }
  }
  if (up.length < 2) return null;
  const s = new THREE.Shape(); s.moveTo(...up[0]); for (const q of up.slice(1)) s.lineTo(...q); for (const q of dn.reverse()) s.lineTo(...q);
  return new THREE.ShapeGeometry(s, 1);
}
function strip(pts, thick) { // polyline [x,y] with per-point thickness -> shape
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y + thick[i] / 2) : s.moveTo(x, y + thick[i] / 2)));
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(pts[i][0], pts[i][1] - thick[i] / 2);
  return new THREE.ShapeGeometry(s, 1);
}
function project(S, geo, lift) {
  const p = geo.attributes.position;
  const nrm = new Float32Array(p.count * 3), e = 0.002;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = S.zAt(x, y);
    p.setZ(i, z + lift);
    const n = new THREE.Vector3(-(S.zAt(x + e, y) - S.zAt(x - e, y)) / (2 * e), -(S.zAt(x, y + e) - S.zAt(x, y - e)) / (2 * e), 1).normalize();
    nrm.set([n.x, n.y, n.z], i * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return geo;
}

// spec hair styles understood here: crop, buzz, side, short, bob, long, ponytail, bun, thinning, bald, cap, scarf
function hairParts(S, style, cfg, F) {
  const seg = cfg.hairSeg, out = [];
  const az = th => Math.abs(th);
  const byAz = tab => ph => lut(tab, az(ph));
  const CROP = [[0, 0.56], [0.45, 0.62], [1.0, 0.3], [1.3, 0.02], [1.6, 0.12], [2.2, -0.12], [Math.PI, -0.42]];
  switch (style) {
    case 'buzz': out.push({ geo: shellGeo(S, seg, { lo: byAz(CROP), thick: 0.025, edge: 0.06 }) }); break;
    case 'crop': case 'short':
      out.push({ geo: shellGeo(S, seg, { lo: byAz(CROP), thick: (ux, uy) => 0.035 + 0.075 * sstep(0.25, 0.85, uy) + 0.02 * sstep(0, 0.7, -ux * 0 + uy) * (style === 'short' ? 1 : 0), lump: 0.025 }) }); break;
    case 'side': {
      const t = [[0, 0.5], [0.5, 0.6], [1.0, 0.3], [1.3, 0.02], [1.6, 0.1], [2.2, -0.15], [Math.PI, -0.45]];
      out.push({ geo: shellGeo(S, seg, { lo: ph => lut(t, az(ph)) - (ph > 0 && ph < 1.6 ? 0.07 * Math.sin(ph) : 0), thick: (ux, uy) => 0.04 + 0.09 * sstep(0.2, 0.8, uy) * (1 - 0.8 * Math.exp(-Math.pow((ux + 0.38) / 0.09, 2))) + 0.04 * sstep(0, 0.6, ux) * sstep(0.3, 0.7, uy), lump: 0.02, part: -0.38 }) }); break;
    }
    case 'thinning': {
      const t = [[0, 2], [0.8, 0.75], [1.3, 0.12], [1.7, 0.05], [Math.PI, -0.4]];
      const top = [[0, 0.3], [1.3, 0.42], [2.2, 0.5], [Math.PI, 0.55]];
      out.push({ geo: shellGeo(S, seg, { lo: ph => lut(t, az(ph)), hi: ph => lut(top, az(ph)), thick: 0.035, edge: 0.15, lump: 0.02 }) }); break;
    }
    case 'bald': break;
    case 'bob': {
      const t = [[0, 0.42], [0.55, 0.36], [0.95, -0.1], [1.15, -0.74], [Math.PI, -0.8]];
      out.push({ geo: shellGeo(S, seg, { lo: byAz(t), thick: (ux, uy) => 0.13 + 0.06 * sstep(0.3, 0.9, uy), hang: 0.05, flare: 0.08, lump: 0.02, edge: 0.1 }) }); break;
    }
    case 'long': {
      // the crowd builds enlarge the head with distance, so their side curtains end higher to clear the shoulders
      const t = cfg.bold ? [[0, 0.5], [0.4, 0.44], [0.85, 0.05], [1.05, -0.42], [Math.PI, -0.7]] : [[0, 0.5], [0.4, 0.44], [0.85, 0.05], [1.05, -0.7], [Math.PI, -0.85]];
      out.push({ geo: shellGeo(S, seg, { lo: byAz(t), thick: (ux, uy) => 0.11 + 0.05 * sstep(0.3, 0.9, uy), hang: 0.1, flare: 0.04, drop: 0.08, lump: 0.025, part: 0.0 }) });
      out.push({ long: true }); break;
    }
    case 'ponytail': case 'bun': {
      const t = [[0, 0.56], [0.5, 0.58], [1.0, 0.25], [1.35, 0.05], [1.7, 0.0], [Math.PI, -0.6]];
      out.push({ geo: shellGeo(S, seg, { lo: byAz(t), thick: 0.06, lump: 0.015 }) });
      out.push({ tie: style }); break;
    }
    case 'cap': {
      out.push({ geo: shellGeo(S, seg, { lo: byAz([[0, 1.1], [1.0, 0.1], [1.6, 0.0], [Math.PI, -0.35]]), thick: 0.04, edge: 0.06 }) });
      out.push({ geo: shellGeo(S, seg, { lo: byAz([[0, 0.3], [1.2, 0.22], [Math.PI, 0.02]]), thick: 0.1, edge: 0.03 }), covering: true });
      out.push({ brim: true }); break;
    }
    case 'scarf': {
      // face opening: an oval (0.7 wide, 0.82 tall, centred 0.08 low) seen along -z; lo is its edge in h = -uz
      const lo = ph => { const sn = Math.sin(ph), cs = Math.cos(ph), A = sn * sn / 0.49 + cs * cs / 0.6724, Bq = 2 * cs * 0.08 / 0.6724, C = 0.0064 / 0.6724 - 1;
        const rho = Math.min(0.995, (-Bq + Math.sqrt(Bq * Bq - 4 * A * C)) / (2 * A)); return -Math.sqrt(1 - rho * rho); };
      out.push({ geo: shellGeo(S, seg, { axis: 'back', lo, thick: 0.1, hang: -0.25, flare: 0.25, edge: 0.06, lump: 0.012 }), covering: true });
      out.push({ drape: true }); break;
    }
  }
  return out;
}

export function buildHybrid4(kind, rig, detailTex) {
  let TAG = 'body';
  const cfg = CFG[kind], spec = rig.spec, d = rig.dims, B = rig.bones, bw = d.bw * cfg.girth;
  const k = spec.height / 1.7, s7 = cfg.seg, F = cfg.F, far = cfg.lod > 0;
  const parts = [];
  const boneIndex = new Map(rig.list.map((b, i) => [b, i]));
  const saved = rig.list.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  rig.list.forEach(b => { b.quaternion.identity(); b.scale.set(1, 1, 1); });
  B.hips.position.y = d.hipY;
  if (B.prop.parent !== rig.root) rig.root.add(B.prop);
  B.prop.position.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const rootInv = rig.root.matrixWorld.clone().invert();
  const add = (bone, geo, color, c, pos, rot, scl, flat = true) => {
    if (!geo) return;
    const o = new THREE.Object3D(); if (pos) o.position.set(...pos); if (rot) o.rotation.set(...rot); if (scl) o.scale.set(...scl);
    o.updateMatrix();
    parts.push({ geo, bone, m: new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().multiplyMatrices(rootInv, bone.matrixWorld), o.matrix), color, mat: M[c], flat, tag: TAG });
  };
  const smooth = (bone, geo, color, c, pos, rot, scl) => add(bone, geo, color, c, pos, rot, scl, false);
  const limb = (len, r0, r1, sg = s7) => jitterGeo(new THREE.CylinderGeometry(r0, r1, len, sg, 1), far ? 0 : 0.004, spec.seed).translate(0, -len / 2, 0);
  const lathe = (pts, sg = s7) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sg);
  const cloth = c => far ? sat(c, 1.3, 0.97) : c;
  const top = spec.clothing.top, bot = spec.clothing.bottom, skin = spec.skinTone;
  const topC = cloth(top.color), botC = far ? sat(bot.color, 1.25, 0.85) : bot.color;
  const T = d.torso, fem = spec.fem;

  // ---------- torso (skin B, faceted) ----------
  const wx = (fem ? 0.122 : 0.13) * bw * k, cx = (fem ? 0.14 : 0.155) * bw * k, sx = (fem ? 0.15 : 0.17) * bw * k, hx = (fem ? 0.15 : 0.135) * bw * k;
  const zS = 0.64;
  add(B.hips, lathe([[0, -0.11], [hx * 0.75, -0.11], [hx, -0.03], [hx, 0.06], [0, 0.06]]), botC, 'cloth', null, null, [1, 1, 0.74]);
  if (bot.kind === 'trousers') add(B.hips, lathe([[hx * 1.01, 0.03], [hx * 1.03, 0.035], [hx * 1.03, 0.07], [hx * 1.01, 0.075]]), '#2a2420', 'leather', null, null, [1, 1, 0.75]);
  // the top of the profile slopes from the shoulder up to the neck (trapezius), so the neck rises out of a
  // shoulder line instead of a flat lid
  const tp = [[0, 0.04], [wx * 1.02, 0.04], [wx, T * 0.28], [wx * 0.97, T * 0.4], [cx, T * 0.62], [cx * 1.02, T * 0.78], [sx, T * 0.89], [sx * 0.84, T * 0.95], [sx * 0.52, T * 1.0], [0.07 * k, T * 1.045], [0.064 * k, T * 1.06], [0, T * 1.06]];
  if (top.kind === 'blouse') tp[1] = [wx * 1.12, 0.02];
  add(B.spine, lathe(tp), topC, 'cloth', null, null, [1, 1, zS]);
  if (!far) {
    add(B.spine, lathe([[wx * 1.04, 0.03], [wx * 1.05, 0.03], [wx * 1.035, 0.085], [wx * 1.02, 0.085]]), shade(topC, 0.84), 'cloth', null, null, [1, 1, zS + 0.03]);
    for (const s of [1, -1]) add(B.spine, new THREE.BoxGeometry(0.012, T * 0.62, 0.05 * k), shade(topC, 0.8), 'cloth', [s * wx * 1.0, T * 0.4, 0], [0, 0, -s * 0.05]);
    add(B.spine, new THREE.BoxGeometry(wx * 1.4, 0.012, 0.01), shade(topC, 0.82), 'cloth', [0.01, T * 0.33, wx * zS * 0.98], [0, 0, 0.12]);
  }
  // collar: the join between the faceted torso and the smooth head. Faceted, slightly proud, darker value.
  if (top.kind === 'shirt' || top.kind === 'polo') {
    for (const s of [1, -1]) add(B.spine, new THREE.BoxGeometry(0.08 * k, 0.035 * k, 0.075 * k), shade(topC, 0.9), 'cloth', [s * 0.046 * k, T * 1.03, 0.043 * k], [0.5, 0, s * 0.45]);
    if (!far) add(B.spine, new THREE.BoxGeometry(0.022 * k, T * (top.kind === 'polo' ? 0.2 : 0.85), 0.012), shade(topC, 0.86), 'cloth', [0, T * (top.kind === 'polo' ? 0.88 : 0.52), cx * zS * 0.98 - 0.005]);
  } else add(B.spine, new THREE.TorusGeometry(0.068 * k, 0.012 * k, 3, s7), shade(topC, 0.8), 'cloth', [0, T * 1.045, 0.004], [Math.PI / 2 + 0.22, 0, 0], [1, 0.86, 1]);
  if (spec.accessories.includes('bag')) {
    // cross-body bag: strap from the P shoulder to the N hip, bag riding behind the N hip so the arm swings clear
    // the strap lies on the torso surface and counts as body for the clipping check; the bag is tested
    add(B.spine, new THREE.BoxGeometry(0.03, T * 0.95, 0.008), '#4a3624', 'leather', [0.0, T * 0.64, cx * zS * 1.08], [0, 0, -0.6]);
    add(B.spine, new THREE.BoxGeometry(0.03, T * 0.95, 0.008), '#4a3624', 'leather', [0.0, T * 0.64, -cx * zS * 1.08], [0, 0, -0.6]);
    TAG = 'bag';
    // the bag itself is on its own bone: the rig hangs it behind the N hip, or sets it on the seat when sitting
    add(B.bag, new THREE.BoxGeometry(0.05, 0.18, 0.21), '#5e4630', 'leather');
    add(B.bag, new THREE.BoxGeometry(0.053, 0.065, 0.214), shade('#5e4630', 0.8), 'leather', [-0.002, 0.065, 0]);
    TAG = 'body';
  }
  // neck: tapered (wide where it meets the trapezius, slimmer under the jaw), slightly deeper than wide at the
  // base; the rig leans it forward and the head takes the angle back. Its top sits inside the jaw.
  const nk = d.neck + 0.07;
  add(B.neck, new THREE.LatheGeometry([[0, -0.04], [0.074 * k, -0.04], [0.064 * k, 0.0], [0.054 * k, 0.03 * k], [0.05 * k, nk * 0.7], [0.052 * k, nk], [0, nk]].map(([x, y]) => new THREE.Vector2(x, y)), 8), shade(skin, 0.96), 'skin', null, null, [1, 1, 0.92]);
  // shadow under the jaw, where the neck meets the head
  add(B.neck, new THREE.CylinderGeometry(0.053 * k, 0.051 * k, 0.012, 8), shade(skin, 0.82), 'skin', [0, nk - 0.03, 0.004], [0.2, 0, 0], [1, 1, 0.92]);

  // ---------- head (smooth vinyl) ----------
  const kh = 0.55 + 0.45 * k;
  const S = headSurface(0.108 * kh, 0.143 * kh, 0.124 * kh);
  const { a, b } = S;
  const hy = b * 0.84;
  smooth(B.head, headGeo(S, cfg.headSeg), skin, 'skin', [0, hy, 0]);
  // nose and ears: smooth bumps
  const ey = -0.06 * b, ex = 0.37 * a;
  smooth(B.head, new THREE.SphereGeometry(1, 10, 8), shade(skin, 0.97), 'skin', [0, hy - 0.3 * b, S.zAt(0, -0.3 * b) - 0.006], null, [0.1 * a, 0.13 * a, 0.09 * a]);
  for (const s of [1, -1]) smooth(B.head, new THREE.SphereGeometry(1, 10, 8), shade(skin, 0.93), 'skin', [s * a * 0.93, hy - 0.08 * b, -0.04 * a], [0, s * 0.3, 0], [0.16 * a, 0.3 * a, 0.22 * a]);

  // hair or covering
  const hc = spec.hair.color, cover = spec.hair.coverColor || '#5a6a7a';
  TAG = 'hair';
  for (const hp of hairParts(S, spec.hair.style, cfg, F)) {
    if (hp.geo) smooth(B.head, hp.geo, hp.covering ? cover : hc, hp.covering ? 'cloth' : 'hair', [0, hy, 0]);
    if (hp.brim) {
      const brim = new THREE.CylinderGeometry(a * 1.02, a * 1.02, 0.008, 18, 1, false, -Math.PI / 2, Math.PI);
      smooth(B.head, brim, shade(cover, 0.92), 'cloth', [0, hy + 0.32 * b, S.zAt(0, 0.32 * b) * 0.72], [0.18, 0, 0], [1, 1, 1.05]);
      smooth(B.head, new THREE.SphereGeometry(0.012, 6, 4), shade(cover, 0.85), 'cloth', [0, hy + b * 1.1, -0.01]);
    }
    if (hp.drape) TAG = 'drape';
    if (hp.drape) smooth(B.neck, new THREE.LatheGeometry([[0.06, 0.12], [0.075, 0.06], [0.12, -0.0], [0.19, -0.07], [0.0, -0.075]].map(([x, y]) => new THREE.Vector2(x * k, y)), 16), cover, 'cloth', [0, d.neck - 0.01, -0.005], null, [1, 1, 0.72]);
    // the long back panel hangs from the neck, not the head, so it falls behind the shoulders whatever the head does
    if (hp.long) smooth(B.neck, new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hc, 'hair', [0, d.neck + hy - 0.42 * b, -0.112 * kh], [Math.PI + 0.3, 0, 0], [a * 0.94, 0.25 * k, 0.045 * kh]);
    if (hp.tie === 'ponytail') {
      smooth(B.head, new THREE.CapsuleGeometry(0.028 * kh, 0.14 * kh, 4, 10), hc, 'hair', [0, hy - 0.05 * b, -0.145 * kh], [0.45, 0, 0], [1, 1, 0.8]);
      smooth(B.head, new THREE.TorusGeometry(0.022 * kh, 0.007, 4, 10), '#2a2a30', 'cloth', [0, hy + 0.2 * b, -0.125 * kh], [1.3, 0, 0]);
    }
    if (hp.tie === 'bun') smooth(B.head, new THREE.SphereGeometry(0.042 * kh, 12, 9), hc, 'hair', [0, hy + 0.5 * b, -0.105 * kh], null, [1, 0.85, 0.9]);
    TAG = 'hair';
  }
  TAG = 'body';

  // ---------- face ----------
  // Everything sits on the expr_* bones (only the active one is visible): eye white, iris, pupil, catchlight,
  // upper lid with lash line, brows, mouth, teeth. A closed (pleased) eye has no eyeball, only an arched lash.
  // All are flat decals projected onto the analytic head surface with surface normals, lifted 0.6 to 3.6 mm
  // in layers, so they shade like the skin they sit on.
  const L = n => 0.0006 * n * kh;
  const erx = 0.2 * a * (far ? 1.12 : 1), ery = 0.15 * a * (far ? 1.1 : 1);
  const lidC = shade(skin, 0.97), lash = '#2a1d1a';
  const browC = spec.ageBand === 'older' ? mix(hc, '#4a4540', 0.5) : shade(hc, 0.8);
  const eyes = (bone, s) => {
    const cx0 = s * ex;
    add(bone, project(S, region(cx0, ey, erx, ery), L(1)), '#efebe4', 'eye', [0, hy, 0], null, null, false);
    add(bone, project(S, region(cx0 + s * 0.01 * a, ey - 0.01 * a, (far ? 0.15 : 0.12) * a, (far ? 0.15 : 0.12) * a), L(2)), far ? '#21140e' : '#5a3a26', 'eye', [0, hy, 0], null, null, false);
    if (!far) add(bone, project(S, region(cx0 + s * 0.01 * a, ey - 0.01 * a, 0.065 * a, 0.065 * a, undefined, undefined, 10), L(3)), '#120c0a', 'eye', [0, hy, 0], null, null, false);
    if (!far) add(bone, project(S, region(cx0 - 0.04 * a, ey + 0.04 * a, 0.028 * a, 0.028 * a, undefined, undefined, 6), L(4)), '#ffffff', 'eye', [0, hy, 0], null, null, false);
  };
  for (const e of EXPRESSIONS) {
    const ex0 = EXPR[e], bone = B['expr_' + e];
    for (const s of [1, -1]) {
      const side = s > 0 ? 'P' : 'N', cx0 = s * ex, open = ex0.eye[side];
      // at distance the brow moves are exaggerated (bigger raise, steeper angle)
      const [inner, dy] = ex0.brow[side].map((v, j) => v * (cfg.bold ? [1.2, 1.4][j] : 1));
      const slope = -inner * 0.55; // lid follows the brow: angry lids slope down to the nose
      const out = x => s * (x - cx0);
      const lrx = erx * 1.12, lry = ery * 1.15;
      let upper, lower = null;
      const arc = open === 'arc';
      if (!arc) eyes(bone, s);
      if (arc) upper = x => ey - ery * 0.25 + ery * 0.75 * (1 - Math.pow(out(x) / erx, 2));
      else { const lvl = open >= 1.05 ? 0.85 : open >= 1 ? 0.55 : open >= 0.8 ? 0.15 : -0.1; upper = x => ey + ery * lvl + slope * out(x) * (open >= 1.05 ? 0.3 : 1); }
      const lt = 0.035 * a * F;
      if (!arc) add(bone, project(S, region(cx0, ey, lrx, lry, upper), L(5)), lidC, 'skin', [0, hy, 0], null, null, false);
      add(bone, project(S, region(cx0, ey, lrx * 0.98, lry, x => upper(x) - lt * 0.5, x => upper(x) + lt), L(6)), lash, 'decal', [0, hy, 0], null, null, false);
      if (lower) {
        add(bone, project(S, region(cx0, ey, lrx, lry, undefined, lower), L(5)), lidC, 'skin', [0, hy, 0], null, null, false);
        add(bone, project(S, region(cx0, ey, lrx * 0.9, lry, x => lower(x) - lt * 0.15, x => lower(x) + lt * 0.4), L(6)), shade(skin, 0.7), 'decal', [0, hy, 0], null, null, false);
      }
      // brow: tapered, arched strip; inner end raised or lowered by the expression
      const bl = 0.4 * a, by = ey + 0.42 * a + dy * a * 1.3, pts = [], th = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, x = s * (ex - bl / 2 + bl * t) - s * 0.02 * a;
        pts.push([x, by + Math.tan(inner) * bl * 0.55 * (0.5 - t) + 0.05 * a * 4 * t * (1 - t)]);
        th.push((0.1 * a * (1 - t) + 0.055 * a * t) * F);
      }
      if (s < 0) { pts.reverse(); th.reverse(); }
      add(bone, project(S, strip(pts, th), L(5)), browC, 'hair', [0, hy, 0], null, null, false);
    }
    // mouth
    const m = ex0.mouth, MS = a * 1.35, my = -0.56 * b, w = m.w * MS, hh = 0.22 * MS, lt = 0.075 * MS * F;
    const N = 10, topP = [], botP = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N * 2 - 1, x = u * w / 2 + (m.dx || 0) * MS;
      const y = my + m.c * hh * (u * u - 1) * 0.6 + m.a * hh * u * 0.6;
      const taper = 0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - u * u));
      topP.push([x, y + lt * 0.5 * taper]); botP.push([x, y - lt * 0.5 * taper - m.open * hh * Math.sqrt(Math.max(0, 1 - u * u))]);
    }
    const ms = new THREE.Shape(); ms.moveTo(...topP[0]); topP.slice(1).forEach(q => ms.lineTo(...q)); botP.slice().reverse().forEach(q => ms.lineTo(...q));
    const opened = m.open > 0.2;
    add(bone, project(S, new THREE.ShapeGeometry(ms, 1), L(5)), opened ? '#4a1f1f' : mix(skin, '#5a2420', 0.55), 'decal', [0, hy, 0], null, null, false);
    if (opened) {
      const ty = my + m.c * hh * -0.6 + lt * 0.1;
      add(bone, project(S, region(0 + (m.dx || 0) * MS, ty - 0.012 * MS, w * 0.3, 0.05 * MS, x => ty - 0.045 * MS, x => ty), L(6)), '#efe9df', 'eye', [0, hy, 0], null, null, false);
    }
    // lower-lip shadow: a soft value step under the mouth helps it read at distance
    if (!opened) add(bone, project(S, region(0 + (m.dx || 0) * MS, my - 0.12 * MS - m.c * hh * 0.3, w * 0.28, 0.035 * MS), L(4)), shade(skin, 0.88), 'skin', [0, hy, 0], null, null, false);
  }
  if (spec.accessories.includes('glasses')) {
    const gz = S.zAt(ex, ey) + 0.012 * kh;
    for (const s of [1, -1]) smooth(B.head, new THREE.TorusGeometry(0.26 * a, 0.022 * a, 4, 16), '#24252a', 'metal', [s * ex, hy + ey, gz], null, [1.05, 0.82, 1]);
    smooth(B.head, new THREE.CylinderGeometry(0.02 * a, 0.02 * a, 0.22 * a, 4).rotateZ(Math.PI / 2), '#24252a', 'metal', [0, hy + ey + 0.06 * a, gz + 0.002]);
    for (const s of [1, -1]) smooth(B.head, new THREE.BoxGeometry(0.02 * a, 0.02 * a, 0.95 * a), '#24252a', 'metal', [s * a * 0.88, hy + ey + 0.04 * a, gz - 0.5 * a], [0, -s * 0.12, 0]);
  }

  // ---------- arms (skin B) ----------
  for (const [s, S2] of [[1, 'P'], [-1, 'N']]) {
    add(B['upper' + S2], new THREE.SphereGeometry(0.06 * k * bw, s7, 5), topC, 'cloth', [0, -0.01, 0]);
    add(B['upper' + S2], limb(d.upper, 0.046 * k * bw, 0.038 * k * bw), skin, 'skin');
    const sl = top.sleeves === 'long' ? d.upper * 1.0 : d.upper * 0.5;
    add(B['upper' + S2], limb(sl, 0.06 * k * bw, 0.052 * k * bw), topC, 'cloth');
    if (!far) add(B['upper' + S2], limb(0.02, 0.054 * k * bw, 0.054 * k * bw), shade(topC, 0.82), 'cloth', [0, -sl + 0.012, 0]);
    add(B['fore' + S2], limb(d.fore, 0.038 * k * bw, 0.031 * k * bw), top.sleeves === 'long' ? topC : skin, top.sleeves === 'long' ? 'cloth' : 'skin');
    if (top.sleeves === 'long') add(B['fore' + S2], limb(0.03, 0.035 * k * bw, 0.035 * k * bw), shade(topC, 0.82), 'cloth', [0, -d.fore + 0.02, 0]);
    // hand: palm, thenar pad, two-segment thumb and four two-segment fingers on their own bones, so the hand
    // shape is a pose (finger bone angles), not geometry. The far build fuses middle, ring and little.
    TAG = 'hand';
    const Hn = B['hand' + S2], sk = shade(skin, 0.97), skd = shade(skin, 0.92);
    const palm = new THREE.BoxGeometry(d.palmT, d.palm, d.palmW, 1, 2, 1), pp = palm.attributes.position;
    for (let i = 0; i < pp.count; i++) { const y = pp.getY(i) / d.palm + 0.5; pp.setZ(i, pp.getZ(i) * (0.82 + 0.18 * y)); pp.setX(i, pp.getX(i) * (y > 0.4 && y < 0.6 ? 1.08 : 1)); }
    add(Hn, palm, sk, 'skin', [0, -d.palm / 2, 0.002 * k]);
    add(Hn, new THREE.BoxGeometry(d.palmT * 0.8, d.palm * 0.5, 0.03 * k), skd, 'skin', [-s * d.palmT * 0.3, -d.palm * 0.38, 0.022 * k], [0, 0, 0]);
    const seg = (bone, len, w, t) => add(bone, new THREE.BoxGeometry(t, len, w).translate(0, -len / 2, 0), sk, 'skin');
    seg(B['t' + S2 + 'a'], d.tl[0], 0.022 * k, 0.02 * k);
    seg(B['t' + S2 + 'b'], d.tl[1], 0.019 * k, 0.018 * k);
    for (let i = 0; i < FINGERS; i++) {
      const fa = B[`f${S2}${i}a`], fb = B[`f${S2}${i}b`], [l0, l1] = d.fl[i];
      if (far && i > 1) continue;
      const w = far && i === 1 ? 0.052 * k : (i === 3 ? 0.016 : 0.018) * k;
      add(fa, new THREE.BoxGeometry(0.017 * k, l0, w).translate(0, -l0 / 2, far && i === 1 ? -0.018 * k : 0), sk, 'skin');
      add(fb, new THREE.BoxGeometry(0.0155 * k, l1, w * 0.92).translate(0, -l1 / 2, far && i === 1 ? -0.018 * k : 0), sk, 'skin');
    }
    TAG = 'body';
  }
  { // the phone is always built; the rig scales it to nothing when the pose holds none (no rebuild on change)
    TAG = 'phone';
    add(B.prop, new THREE.BoxGeometry(0.072, 0.15, 0.009), '#1d1e22', 'metal');
    add(B.prop, new THREE.BoxGeometry(0.064, 0.138, 0.002), '#8fb4d8', 'screen', [0, 0, 0.0052]);
    TAG = 'body';
  }

  // ---------- legs (skin B) ----------
  const skirt = bot.kind === 'skirt', shorts = bot.kind === 'shorts';
  const bare = skirt || shorts; // shins show skin
  for (const [s, S2] of [[1, 'P'], [-1, 'N']]) {
    // under a skirt the thighs are skirt-coloured, so a leg swinging through the skirt reads as fabric, not skin
    add(B['thigh' + S2], limb(d.thigh, 0.08 * k * bw, 0.058 * k * bw), shorts ? skin : botC, shorts ? 'skin' : 'cloth');
    if (shorts) {
      // shorts: a sleeve over the thigh from the seat to just above the knee, flared at the hem so the
      // silhouette reads as a garment at thumbnail size (sports shorts end a little higher)
      const sl = d.thigh * (bot.sport ? 0.78 : 0.9), r1 = 0.077 * k * bw;
      add(B['thigh' + S2], limb(sl + 0.04, 0.086 * k * bw, r1), botC, 'cloth', [0, 0.04, 0]);
      add(B['thigh' + S2], limb(0.028, r1 * 1.04, r1 * 1.06), shade(botC, 0.82), 'cloth', [0, -sl + 0.026, 0]);
    }
    add(B['shin' + S2], new THREE.SphereGeometry(0.058 * k * bw, s7, 5), shorts ? skin : botC, shorts ? 'skin' : 'cloth', [0, 0, 0.005]);
    add(B['shin' + S2], limb(d.shin, 0.056 * k * bw, 0.043 * k * bw), bare ? skin : botC, bare ? 'skin' : 'cloth');
    // midi skirt: the hem continues past the knee to mid-calf as a flared cone on each shin
    if (skirt) add(B['shin' + S2], limb(d.shin * 0.45, 0.074 * k * bw, 0.088 * k * bw), botC, 'cloth', [0, 0.02, 0]);
    if (!bare && !far) {
      add(B['shin' + S2], limb(0.03, 0.048 * k * bw, 0.048 * k * bw), shade(botC, 0.8), 'cloth', [0, -d.shin + 0.04, 0]);
      add(B['thigh' + S2], new THREE.BoxGeometry(0.006, d.thigh * 0.85, 0.006), shade(botC, 0.78), 'cloth', [0, -d.thigh * 0.5, 0.068 * k * bw]);
    }
    const sc = spec.clothing.shoes.color, Ft = B['foot' + S2];
    add(Ft, new THREE.BoxGeometry(0.095 * k, 0.025, 0.25 * k), shade(sc, sc === '#ecebe6' ? 0.85 : 0.6), 'sole', [0, -d.ankle + 0.0125, 0.045 * k]);
    add(Ft, jitterGeo(new THREE.BoxGeometry(0.088 * k, 0.065, 0.2 * k, 1, 1, 2), far ? 0 : 0.004, spec.seed), sc, 'leather', [0, -d.ankle + 0.055, 0.03 * k]);
    add(Ft, new THREE.BoxGeometry(0.084 * k, 0.04, 0.07 * k), sc, 'leather', [0, -d.ankle + 0.042, 0.14 * k], [0.25, 0, 0]);
  }
  if (skirt) add(B.hips, lathe([[hx * 1.05, 0.02], [hx * 1.3, -d.thigh * 0.55], [hx * 1.45, -d.thigh * 1.0], [0, -d.thigh * 1.0]], s7 + 2), botC, 'cloth', null, null, [1, 1, 0.8]);

  // ---------- merge into one skinned mesh: faceted parts get face normals, smooth parts keep theirs ----------
  const geos = parts.map(pt => {
    let g = pt.geo.index ? pt.geo.toNonIndexed() : pt.geo.clone();
    const vc = g.attributes.color;
    for (const at of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(at)) g.deleteAttribute(at);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(pt.m);
    if (pt.flat) g.computeVertexNormals();
    const n = g.attributes.position.count, col = new Float32Array(n * 3), mat = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const c = new THREE.Color(pt.color), bi = boneIndex.get(pt.bone);
    for (let i = 0; i < n; i++) {
      const f = vc ? vc.getX(i) : 1;
      col.set([c.r * f, c.g * f, c.b * f], i * 3); mat.set(pt.mat, i * 3); si[i * 4] = bi; sw[i * 4] = 1;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('mat', new THREE.BufferAttribute(mat, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    return g;
  });
  const merged = mergeGeometries(geos);
  const mesh = new THREE.SkinnedMesh(merged, hybridMaterial(detailTex));
  // body volumes matching this geometry, for the clipping check
  mesh.userData.vol = { tp, zS, hx, hz: 0.74, head: { a: S.a, b: S.b, c: S.c, hy }, neckR: 0.056 * k, upperR: [0.06 * k * bw, 0.046 * k * bw], foreR: [0.038 * k * bw, 0.031 * k * bw], thighR: [0.08 * k * bw, 0.058 * k * bw], shinR: [0.056 * k * bw, 0.043 * k * bw], palm: [d.palmT, d.palm, d.palmW] };
  // vertex ranges per part tag (hand, hair, bag, phone, ...) for the clipping check
  let at = 0; mesh.userData.ranges = geos.map((g, i) => { const r = { tag: parts[i].tag, bone: parts[i].bone.name, start: at, count: g.attributes.position.count }; at += r.count; return r; });
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  rig.root.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(rig.list));
  rig.list.forEach((b, i) => { b.position.copy(saved[i][0]); b.quaternion.copy(saved[i][1]); b.scale.copy(saved[i][2]); });
  if (rig.skinMesh) { rig.root.remove(rig.skinMesh); rig.skinMesh.geometry.dispose(); }
  rig.skinMesh = mesh; rig.skinKind = kind;
  return mesh;
}

// Hybrid distance treatment: the head grows a little with distance and the face never fades.
export function hybridMorph(rig, dist) {
  const f = sstep(8, 26, dist);
  rig.bones.head.scale.setScalar(1 + 0.2 * f);
  rig.bones.face.scale.setScalar(1);
  rig.root.updateMatrixWorld(true);
  return f;
}
