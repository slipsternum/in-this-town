// Procedural materials for the public-realm kit: canvas textures for colour, roughness and (where cheap) a
// normal map from a height canvas. Each texture covers a known physical size, and kit geometry gets planar
// UVs in metres divided by that size, so joints and units keep their real dimensions.
import * as THREE from '../../vendor/three/build/three.module.js';

let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
// value noise in [0,1], tileable over the canvas
function noise(w, h, cell) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = Array.from({ length: gw * gh }, rnd);
  const at = (x, y) => g[((y % gh + gh) % gh) * gw + ((x % gw + gw) % gw)];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  }
  return out;
}
function fbm(w, h, cells) { const o = new Float32Array(w * h); let amp = 1, tot = 0; for (const c of cells) { const n = noise(w, h, c); for (let i = 0; i < o.length; i++) o[i] += n[i] * amp; tot += amp; amp *= 0.55; } for (let i = 0; i < o.length; i++) o[i] /= tot; return o; }
// paint per-pixel: f(x, y, i) -> [r, g, b] (0-255) and optional height (0-1) for the normal map
function paint(S, f) {
  const c = canvas(S, S), g = c.getContext('2d'), id = g.createImageData(S, S), hgt = new Float32Array(S * S), rough = canvas(S, S), rg = rough.getContext('2d'), rd = rg.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, [r, gg, b, h = 0.5, ro = 0.85] = f(x, y, i);
    id.data[i * 4] = r; id.data[i * 4 + 1] = gg; id.data[i * 4 + 2] = b; id.data[i * 4 + 3] = 255; hgt[i] = h;
    rd.data[i * 4] = rd.data[i * 4 + 1] = rd.data[i * 4 + 2] = Math.round(ro * 255); rd.data[i * 4 + 3] = 255;
  }
  g.putImageData(id, 0, 0); rg.putImageData(rd, 0, 0);
  return { c, hgt, rough };
}
function normalMap(hgt, S, strength = 2) {
  const c = canvas(S, S), g = c.getContext('2d'), id = g.createImageData(S, S);
  const H = (x, y) => hgt[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    id.data[i] = (-dx / l * 0.5 + 0.5) * 255; id.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; id.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); return tex(c, false);
}
const clamp255 = v => Math.max(0, Math.min(255, v));
const rgb = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * 255 * k, c.g * 255 * k, c.b * 255 * k]; };
function std(p, size, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex(p.c), roughnessMap: tex(p.rough, false), roughness: 1, metalness: o.metal || 0, color: o.tint || '#ffffff' });
  if (o.normal) { m.normalMap = normalMap(p.hgt, p.c.width, o.normal); m.normalScale.set(1, 1); }
  m.userData.size = size; // metres covered by one texture repeat
  return m;
}

// ---- surfaces ----
// Units are laid in the texture at real sizes; `size` = metres per texture.
function units(S, size, uw, ul, bond, base, o = {}) {
  // rectangular units uw x ul metres (along x, along y of the texture), joint jw metres, bond: 'stack' | 'running' | 'herring'
  const px = S / size, jw = (o.joint || 0.005) * px, n = fbm(S, S, [S / 4, S / 16, 4]), tint = {};
  const tone = (a, b) => { const k = a + ',' + b; if (!(k in tint)) tint[k] = (rnd() - 0.5) * (o.vary ?? 0.08); return tint[k]; };
  return paint(S, (x, y, i) => {
    let u = x / px, v = y / px, col, row;
    if (bond === 'herring') {
      // 2:1 herringbone pavers, unit ul x uw, rotated by 45 degrees in the texture
      const a = (u + v) / Math.SQRT2, b = (u - v) / Math.SQRT2, k = Math.floor(a / uw), shift = ((k % 2) + 2) % 2 ? uw : 0;
      const bb = b + shift + k * uw, m = Math.floor(bb / ul); row = k; col = m;
      const fa = a - k * uw, fb = bb - m * ul, edge = Math.min(fa, uw - fa, fb, ul - fb) * px;
      return shadeUnit(edge, col, row, i);
    }
    row = Math.floor(v / ul); const off = bond === 'running' ? (row % 2) * uw / 2 : 0;
    col = Math.floor((u + off) / uw);
    const fu = u + off - col * uw, fv = v - row * ul, edge = Math.min(fu, uw - fu, fv, ul - fv) * px;
    return shadeUnit(edge, col, row, i);
  });
  function shadeUnit(edge, col, row, i) {
    const t = tone(col, row), j = edge < jw ? 1 : 0, bev = Math.min(1, edge / (jw * 2.5 + 1));
    const speck = n[i] > 0.7 ? 0.93 : 1, k = (1 + t) * (0.9 + 0.16 * n[i]) * speck * (j ? o.jointK ?? 0.6 : 1) * (0.94 + 0.06 * bev);
    const [r, g, b] = o.pick ? o.pick(col, row, base) : base;
    return [clamp255(r * k), clamp255(g * k), clamp255(b * k), j ? 0.2 : 0.5 + 0.2 * bev + 0.05 * n[i], j ? 1 : (o.rough ?? 0.8) + 0.12 * n[i]];
  }
}

const cache = {};
const memo = (k, f) => cache[k] || (cache[k] = f());

export const MAT = {
  // cast-in-situ broom-finished concrete footpath with saw-cut joints every 1.5 m
  insitu: () => memo('insitu', () => { seed = 11; const S = 512, size = 3, px = S / size, n = fbm(S, S, [128, 32, 8]), br = noise(S, S, 2);
    return std(paint(S, (x, y, i) => { const j = (x % (1.5 * px)) < 2 || (y % (1.5 * px)) < 2; const k = (0.86 + 0.2 * n[i]) * (0.96 + 0.06 * br[(y * S + ((x * 7) % S))]) * (j ? 0.7 : 1); const [r, g, b] = rgb('#b9b5ab'); return [r * k, g * k, b * k, j ? 0.2 : 0.5 + 0.05 * br[i], 0.88]; }), size, { normal: 1.5 }); }),
  // precast concrete slabs 400 x 400, stack bond
  slab: () => memo('slab', () => { seed = 12; return std(units(512, 2.4, 0.4, 0.4, 'stack', rgb('#aaa79f'), { joint: 0.006, vary: 0.1 }), 2.4, { normal: 2 }); }),
  // interlocking concrete pavers 200 x 100, herringbone, mixed red-grey
  pavers: () => memo('pavers', () => { seed = 13; return std(units(1024, 2.4, 0.1, 0.2, 'herring', rgb('#9c6a58'), { joint: 0.004, vary: 0.14, pick: (c, r) => ((c * 7 + r * 13) % 9 < 2 ? rgb('#8d8a84') : rgb('#9c6a58')) }), 2.4, { normal: 2 }); }),
  // granite slabs 600 x 300 in running bond, pale grey (shopping-street footpath)
  granite: () => memo('granite', () => { seed = 14; return std(units(1024, 3.6, 0.6, 0.3, 'running', rgb('#9a9ea1'), { joint: 0.004, vary: 0.07, rough: 0.6 }), 3.6, { normal: 1.2 }); }),
  graniteDark: () => memo('graniteDark', () => { seed = 15; return std(units(512, 3.6, 0.6, 0.3, 'running', rgb('#5a5e63'), { joint: 0.004, vary: 0.05, rough: 0.55 }), 3.6, { normal: 1.2 }); }),
  graniteLight: () => memo('graniteLight', () => { seed = 16; return std(units(512, 3.6, 0.6, 0.3, 'running', rgb('#c3c5c4'), { joint: 0.004, vary: 0.05, rough: 0.6 }), 3.6, { normal: 1.2 }); }),
  graniteBandLight: () => memo('gbl', () => { seed = 28; return std(units(512, 3.6, 0.6, 0.3, 'running', rgb('#aeb0b0'), { joint: 0.004, vary: 0.05, rough: 0.6 }), 3.6, { normal: 1.2 }); }),
  graniteBandDark: () => memo('gbd', () => { seed = 29; return std(units(512, 3.6, 0.6, 0.3, 'running', rgb('#74787c'), { joint: 0.004, vary: 0.05, rough: 0.55 }), 3.6, { normal: 1.2 }); }),
  // asphalt: near-black, weathered to charcoal, fine aggregate speckle, a few darker patches
  asphalt: () => memo('asphalt', () => { seed = 17; const S = 1024, size = 12, n = fbm(S, S, [256, 64, 16]), ag = noise(S, S, 1.5), patches = Array.from({ length: 5 }, () => [rnd() * S, rnd() * S, 60 + rnd() * 140, 40 + rnd() * 90]);
    return std(paint(S, (x, y, i) => { let k = 0.8 + 0.3 * n[i] + (ag[i] > 0.82 ? 0.25 : ag[i] < 0.12 ? -0.12 : 0); for (const [px, py, w, h] of patches) if (Math.abs(x - px) < w && Math.abs(y - py) < h) k *= 0.82; const v = 64 * k; return [v, v * 1.01, v * 1.04, 0.5 + 0.3 * ag[i], 0.9]; }), size, { normal: 0.8 }); }),
  // cycling path: brown-red surfacing (RAL 3011 family), worn lighter in the wheel tracks
  red: () => memo('red', () => { seed = 18; const S = 512, size = 4, n = fbm(S, S, [128, 32, 8]), ag = noise(S, S, 1.5);
    return std(paint(S, (x, y, i) => { const k = 0.85 + 0.25 * n[i] + (ag[i] > 0.85 ? 0.15 : 0); const [r, g, b] = rgb('#8a3328'); return [r * k, g * k, b * k, 0.5 + 0.2 * ag[i], 0.85]; }), size, { normal: 0.8 }); }),
  // concrete kerb and channel: grey, a darker grime line along the bottom
  kerb: () => memo('kerb', () => { seed = 19; const S = 256, size = 1, n = fbm(S, S, [64, 16, 4]); return std(paint(S, (x, y, i) => { const k = 0.85 + 0.2 * n[i]; const [r, g, b] = rgb('#b4b0a6'); return [r * k, g * k, b * k, 0.5, 0.85]; }), size); }),
  kerbGranite: () => memo('kerbGranite', () => { seed = 20; const S = 256, size = 1, n = fbm(S, S, [64, 8, 2]); return std(paint(S, (x, y, i) => { const k = 0.88 + 0.18 * n[i] + (n[i] > 0.72 ? -0.1 : 0); const [r, g, b] = rgb('#c9c7c1'); return [r * k, g * k, b * k, 0.5, 0.7]; }), size); }),
  // tactile tiles 300 x 300 with dome studs (yellow) or stainless studs on grey slab
  tactile: () => memo('tactile', () => { seed = 21; const S = 256, size = 0.6, px = S / size; return std(paint(S, (x, y) => { const u = (x / px) % 0.3, v = (y / px) % 0.3, j = u < 0.004 || v < 0.004; const du = ((u % 0.06) - 0.03), dv = ((v % 0.06) - 0.03), d = Math.hypot(du, dv), dome = d < 0.0125 ? Math.sqrt(1 - (d / 0.0125) ** 2) : 0; const [r, g, b] = rgb('#d9a92a', j ? 0.7 : 0.95 + 0.08 * dome); return [r, g, b, 0.3 + 0.7 * dome, 0.7]; }), size, { normal: 6 }); }),
  tactileSteel: () => memo('tactileSteel', () => { seed = 22; const S = 256, size = 0.6, px = S / size; return std(paint(S, (x, y) => { const u = (x / px) % 0.3, v = (y / px) % 0.3, j = u < 0.004 || v < 0.004; const du = ((u % 0.06) - 0.03), dv = ((v % 0.06) - 0.03), d = Math.hypot(du, dv), stud = d < 0.012; const [r, g, b] = stud ? rgb('#d7d9db') : rgb('#7d8084', j ? 0.7 : 1); return [r, g, b, stud ? 1 : 0.3, stud ? 0.35 : 0.75]; }), size, { normal: 5 }); }),
  // galvanised drain grating: 25 x 5 mm bars at 25 mm centres, cross bars every 100 mm, dark void below
  grating: () => memo('grating', () => { seed = 23; const S = 256, size = 0.5, px = S / size; return std(paint(S, (x, y) => { const u = (x / px) % 0.025, v = (y / px) % 0.1, bar = u < 0.006 || v < 0.008; const [r, g, b] = bar ? rgb('#8e9296') : rgb('#1c1d1e'); return [r, g, b, bar ? 1 : 0, bar ? 0.5 : 1]; }), size, { normal: 3, metal: 0.4 }); }),
  // grass: blade noise, low-frequency patches of yellowed and bare turf
  grass: () => memo('grass', () => { seed = 24; const S = 1024, size = 6, n = fbm(S, S, [256, 64]), bl = noise(S, S, 1.2), cl = fbm(S, S, [32, 8]);
    return std(paint(S, (x, y, i) => { const dry = Math.max(0, n[i] - 0.58) * 2.2, bare = Math.max(0, cl[i] - 0.74) * 2.5; let c = rgb('#76983f'); const d = rgb('#a8a462'), s = rgb('#7a6a50'); c = c.map((v, j) => v * (1 - dry) + d[j] * dry); c = c.map((v, j) => v * (1 - bare) + s[j] * bare); const k = 0.8 + 0.35 * bl[i]; return [c[0] * k, c[1] * k, c[2] * k, bl[i], 0.95]; }), size, { normal: 1 }); }),
  soil: () => memo('soil', () => { seed = 25; const S = 256, size = 2, n = fbm(S, S, [32, 8, 2]); return std(paint(S, (x, y, i) => { const k = 0.8 + 0.3 * n[i]; return [92 * k, 74 * k, 56 * k, n[i], 0.95]; }), size, { normal: 1.5 }); }),
  // glazing for building massing: mullion grid 1.5 m x floor height, spandrel bands
  glazing: (floorH = 4.2, mod = 1.5, glass = '#5d7078') => memo('glazing' + floorH + mod + glass, () => { seed = 26; const S = 512, size = mod * 4, px = S / size; const fh = floorH * px;
    const n = fbm(S, S, [128, 32]);
    return std(paint(S, (x, y, i) => { const u = (x % (mod * px)), v = y % fh, mull = u < 5 || u > mod * px - 4, span = v < 0.6 * px * (fh / (floorH * px)); const sky = 0.75 + 0.35 * (1 - y / S) + 0.1 * n[i];
      const c = mull ? rgb('#5a6066') : span ? rgb('#a3a8ad') : rgb(glass, sky); return [...c, mull ? 0.7 : 0.5, mull || span ? 0.6 : 0.12]; }), [size, floorH], { metal: 0.25 }); }),
  plaster: hex => memo('plaster' + hex, () => { seed = 27; const S = 256, size = 2, n = fbm(S, S, [64, 16, 4]); return std(paint(S, (x, y, i) => { const k = 0.9 + 0.15 * n[i]; const [r, g, b] = rgb(hex); return [r * k, g * k, b * k, 0.5, 0.9]; }), size); }),
};

// plain materials (no texture), shared by key
const plain = {};
export function flat(hex, o = {}) {
  const k = hex + JSON.stringify(o);
  return plain[k] || (plain[k] = new THREE.MeshStandardMaterial({ color: hex, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, flatShading: o.flatShading ?? false, vertexColors: !!o.vc, emissive: o.emissive || '#000000', emissiveIntensity: o.ei ?? 1, side: o.side ?? THREE.FrontSide }));
}
export const markWhite = () => flat('#e6e3da', { rough: 0.6 });
export const markYellow = () => flat('#d9ac2c', { rough: 0.6 });

// planar UVs in metres / texture size on the xz plane (top faces) or along the dominant axis for sides
export function planarUV(geo, size, axis = 'y') {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  const [sx, sy] = Array.isArray(size) ? size : [size, size];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let ax = axis;
    if (axis === 'auto' && n) { const ny = Math.abs(n.getY(i)), nx = Math.abs(n.getX(i)), nz = Math.abs(n.getZ(i)); ax = ny > nx && ny > nz ? 'y' : nx > nz ? 'x' : 'z'; }
    const [u, v] = ax === 'y' ? [x, -z] : ax === 'x' ? [z, y] : [x, y];
    uv[i * 2] = u / sx; uv[i * 2 + 1] = v / sy;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
