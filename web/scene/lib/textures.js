// Procedural canvas textures: value noise, cloth weave detail, concrete pavers, wood grain, contact-shadow blob.
import * as THREE from '../../vendor/three/build/three.module.js';
import { rng } from './rng.js';

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function tex(c, srgb, rep = 1) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }

// tileable value noise into an ImageData-ish float array
function noise(w, h, cell, r) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = [];
  for (let i = 0; i < gw * gh; i++) g.push(r());
  const at = (x, y) => g[((y % gh + gh) % gh) * gw + ((x % gw + gw) % gw)];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  }
  return out;
}
function fbm(w, h, cells, r) { const out = new Float32Array(w * h); let amp = 1, tot = 0; for (const c of cells) { const n = noise(w, h, c, r); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; } for (let i = 0; i < out.length; i++) out[i] /= tot; return out; }
function put(g, w, h, f) { const id = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const [R, G, B] = f(i, i % w, Math.floor(i / w)); id.data[i * 4] = R; id.data[i * 4 + 1] = G; id.data[i * 4 + 2] = B; id.data[i * 4 + 3] = 255; } g.putImageData(id, 0, 0); }

// Grey detail map (around 0.8-1.0) used as a multiplier on character albedo: fine weave plus soft mottling.
export function detailMap() {
  const r = rng(7), S = 256;
  const n = fbm(S, S, [32, 8], r);
  return tex(canvas(S, S, (g, w, h) => put(g, w, h, (i, x, y) => {
    const weave = ((x >> 1) + (y >> 1)) % 2 ? 0.94 : 1.0;
    const v = 255 * (0.82 + 0.16 * n[i]) * weave; return [v, v, v];
  })), false, 1);
}

// Concrete pavers 1 m square, texture covers 4x4 pavers.
export function concrete(rep) {
  const r = rng(3), S = 1024, P = S / 4;
  const n = fbm(S, S, [128, 32, 8, 2], r);
  const tint = []; for (let i = 0; i < 16; i++) tint.push(0.94 + r() * 0.1);
  const albedo = canvas(S, S, (g, w, h) => put(g, w, h, (i, x, y) => {
    const px = x % P, py = y % P, joint = px < 3 || py < 3 ? 0.62 : 1, t = tint[Math.floor(x / P) + 4 * Math.floor(y / P)];
    const speck = n[i] > 0.72 ? 0.9 : 1;
    const v = (0.6 + 0.32 * n[i]) * joint * t * speck; return [v * 205, v * 199, v * 188];
  }));
  const rough = canvas(S, S, (g, w, h) => put(g, w, h, (i, x, y) => { const px = x % P, py = y % P; const v = 255 * (px < 3 || py < 3 ? 1 : 0.78 + 0.2 * n[i]); return [v, v, v]; }));
  return { map: tex(albedo, true, rep), roughnessMap: tex(rough, false, rep) };
}

export function woodGrain() {
  const r = rng(9), W = 512, H = 128;
  const n = fbm(W, H, [64, 16], r);
  return tex(canvas(W, H, (g, w, h) => put(g, w, h, (i, x, y) => {
    const ring = 0.5 + 0.5 * Math.sin(y * 0.55 + n[i] * 9 + Math.sin(x * 0.01) * 3);
    const v = 0.72 + 0.2 * ring + 0.08 * n[i]; return [v * 196, v * 142, v * 92];
  })), true, 1);
}

export function blob() {
  const c = canvas(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const t = new THREE.CanvasTexture(c); return t;
}
