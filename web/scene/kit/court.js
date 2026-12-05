// Estate public-realm elements for a multipurpose hard court: the painted court slab, a high mesh fence,
// a basketball post, a notice board, a court flood light and a plain residential slab block. Each returns a
// THREE.Group in local space (origin on the ground, +z = front) with the same userData conventions as
// furniture.js (keep-out radii, keepLine, lean spots). No text, logos or emblems anywhere.
import * as THREE from '../../vendor/three/build/three.module.js';
import { flat, planarUV } from './materials.js';

const M = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, s = 8) => new THREE.CylinderGeometry(r1, r0, h, s).translate(0, h / 2, 0);
const galv = () => flat('#8f969a', { metal: 0.55, rough: 0.45 });
const painted = hex => flat(hex, { metal: 0.3, rough: 0.5 });

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Court slab L x W (x by z), acrylic surface: a muted green playing area inside a terracotta run-off, white
// basketball lines, and the smaller courts marked in yellow. Weathering: low-frequency mottling and scuffs.
export function courtSlab(L, W, o = {}) {
  const run = o.runoff ?? 1.5, h = o.h ?? 0.06, PX = 40; // px per metre
  const map = canvasTex(Math.round(L * PX), Math.round(W * PX), (g, w, hh) => {
    const m = v => v * PX;
    g.fillStyle = o.outer || '#8c5a48'; g.fillRect(0, 0, w, hh);
    g.fillStyle = o.inner || '#4d6f5a'; g.fillRect(m(run), m(run), w - m(2 * run), hh - m(2 * run));
    seed = 9;
    for (let i = 0; i < 260; i++) { const x = rnd() * w, y = rnd() * hh, r = m(0.4 + rnd() * 2.2); const gr = g.createRadialGradient(x, y, 0, x, y, r); const a = 0.035 + rnd() * 0.05; gr.addColorStop(0, rnd() < 0.5 ? `rgba(255,250,235,${a})` : `rgba(20,20,15,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    // white lines: boundary, centre line, centre circle, keys and three-point arcs
    const x0 = m(run), y0 = m(run), cw = w - m(2 * run), ch = hh - m(2 * run), lw = m(0.05);
    g.strokeStyle = 'rgba(236,233,224,0.92)'; g.lineWidth = lw;
    g.strokeRect(x0, y0, cw, ch);
    g.beginPath(); g.moveTo(w / 2, y0); g.lineTo(w / 2, y0 + ch); g.stroke();
    g.beginPath(); g.arc(w / 2, hh / 2, m(1.8), 0, Math.PI * 2); g.stroke();
    for (const s of [0, 1]) {
      const bx = s ? x0 + cw : x0, dir = s ? -1 : 1;
      g.strokeRect(s ? bx - m(5.8) : bx, hh / 2 - m(2.45), m(5.8), m(4.9));
      g.beginPath(); g.arc(bx + dir * m(5.8), hh / 2, m(1.8), 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(bx, hh / 2 - m(6.6)); g.lineTo(bx + dir * m(1.6), hh / 2 - m(6.6));
      g.arc(bx + dir * m(1.6), hh / 2, m(6.6), -Math.PI / 2, Math.PI / 2, s === 1); g.lineTo(bx, hh / 2 + m(6.6)); g.stroke();
    }
    // smaller courts (6.1 x 13.4 m) in yellow, two across the slab
    g.strokeStyle = 'rgba(222,190,72,0.85)'; g.lineWidth = m(0.04);
    for (const cx of [w / 2 - m(7.2), w / 2 + m(7.2)]) {
      const sw = m(13.4), sh = m(6.1); g.strokeRect(cx - sw / 2, hh / 2 - sh / 2, sw, sh);
      g.beginPath(); g.moveTo(cx - sw / 2, hh / 2); g.lineTo(cx - m(2.13), hh / 2); g.moveTo(cx + m(2.13), hh / 2); g.lineTo(cx + sw / 2, hh / 2);
      g.moveTo(cx - m(2.13), hh / 2 - sh / 2); g.lineTo(cx - m(2.13), hh / 2 + sh / 2); g.moveTo(cx + m(2.13), hh / 2 - sh / 2); g.lineTo(cx + m(2.13), hh / 2 + sh / 2); g.stroke();
    }
    // scuffs on the lines and surface
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,25,20,${0.04 + rnd() * 0.06})`; g.fillRect(rnd() * w, rnd() * hh, m(0.05 + rnd() * 0.3), m(0.01 + rnd() * 0.03)); }
  });
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0 });
  const top = new THREE.PlaneGeometry(L, W).rotateX(-Math.PI / 2).translate(L / 2, h, W / 2);
  const g = new THREE.Group();
  g.add(M(top, mat, 0, 0, 0, false));
  g.add(M(box(L + 0.2, h, W + 0.2).translate(L / 2, h / 2 - 0.001, W / 2), flat('#9c978c', { rough: 0.9 }), 0, 0, 0, false));
  g.userData.top = h;
  return g;
}

// High mesh fence along x (length L): galvanised posts every 2.5 m, top and mid rails, and chain-link
// infill as an alpha-tested texture (a plane: cheap, reads as mesh at any distance).
export function meshFence(L, o = {}) {
  const h = o.h ?? 3.6, ps = o.post ?? 2.5, g = new THREE.Group(), pm = painted(o.color || '#3d4b45');
  const n = Math.max(1, Math.round(L / ps));
  for (let i = 0; i <= n; i++) g.add(M(cyl(0.035, 0.035, h, 8), pm, i * L / n, 0, 0));
  for (const y of [h - 0.02, h * 0.5, 0.08]) g.add(M(box(L, 0.04, 0.04), pm, L / 2, y, 0));
  const alpha = canvasTex(128, 128, (c, w, hh) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, hh); c.strokeStyle = '#fff'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(w, hh); c.moveTo(w, 0); c.lineTo(0, hh); c.moveTo(-w / 2, hh / 2); c.lineTo(w / 2, -hh / 2); c.moveTo(w / 2, hh * 1.5); c.lineTo(w * 1.5, hh / 2); c.moveTo(w / 2, -hh / 2); c.lineTo(w * 1.5, hh / 2); c.moveTo(-w / 2, hh / 2); c.lineTo(w / 2, hh * 1.5); c.stroke();
  }, false);
  alpha.wrapS = alpha.wrapT = THREE.RepeatWrapping;
  const mesh = new THREE.MeshStandardMaterial({ color: o.color || '#3d4b45', alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.3, roughness: 0.6 });
  mesh.userData.size = [0.12, 0.12];
  const pg = new THREE.PlaneGeometry(L, h - 0.1).translate(L / 2, h / 2, 0); planarUV(pg, 0.12, 'z');
  g.add(M(pg, mesh, 0, 0, 0, false));
  g.userData.keepLine = [0, 0, L, 0];
  return g;
}

// Basketball post with a plain white backboard and ring, facing +z, set 1.2 m behind the board.
export function hoopPost() {
  const g = new THREE.Group(), pm = painted('#40505a');
  g.add(M(cyl(0.08, 0.07, 3.3, 10), pm));
  const arm = M(box(0.08, 0.08, 1.2), pm, 0, 3.2, 0.6); g.add(arm);
  g.add(M(box(1.8, 1.05, 0.04), flat('#e9e7e1', { rough: 0.5 }), 0, 3.4, 1.2));
  g.add(M(box(0.59, 0.45, 0.005), flat('#c9c6be'), 0, 3.3, 1.225, false));
  const ring = M(new THREE.TorusGeometry(0.23, 0.012, 6, 20).rotateX(Math.PI / 2), flat('#b4542e', { metal: 0.3, rough: 0.5 }), 0, 3.05, 1.47); g.add(ring);
  g.userData.keep = 0.45; return g;
}

// Notice board: two galvanised posts, a glazed lockable case (1.2 x 0.9 m) with a few plain sheets pinned
// inside (blank: no text or emblems), a small canopy. Faces +z. userData.board is the board centre.
export function noticeBoard() {
  const g = new THREE.Group(), pm = painted('#3f4a52');
  for (const x of [-0.6, 0.6]) g.add(M(cyl(0.04, 0.04, 2.25, 8), pm, x, 0, 0));
  g.add(M(box(1.32, 1.0, 0.07), pm, 0, 1.55, 0.02));
  g.add(M(box(1.2, 0.88, 0.01), flat('#cdbf9f', { rough: 0.9 }), 0, 1.55, 0.06, false));
  const sheets = [[-0.35, 1.68, 0.3, 0.42, '#f3f1ea'], [0.02, 1.62, 0.3, 0.42, '#eef0f2'], [0.36, 1.72, 0.26, 0.36, '#f4ede0'], [0.3, 1.33, 0.36, 0.24, '#f3f1ea'], [-0.3, 1.3, 0.3, 0.2, '#e8eef0']];
  for (const [x, y, w, h, c] of sheets) g.add(M(box(w, h, 0.004), flat(c, { rough: 0.85 }), x, y, 0.068, false));
  g.add(M(box(1.22, 0.9, 0.006), flat('#c9d6dc', { rough: 0.05, metal: 0.1, }), 0, 1.55, 0.078, false));
  g.children[g.children.length - 1].material = new THREE.MeshStandardMaterial({ color: '#d9e4ea', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22 });
  const roof = M(box(1.5, 0.05, 0.36), pm, 0, 2.12, 0.08); roof.rotation.x = 0.12; g.add(roof);
  g.userData.keep = 0.75; g.userData.board = [0, 1.55, 0.1];
  return g;
}

// Court flood light: 8 m galvanised pole with two rectangular lamp heads angled down towards +z.
export function floodLight() {
  const g = new THREE.Group(); g.add(M(cyl(0.11, 0.07, 8, 8), galv()));
  g.add(M(box(1.2, 0.06, 0.06), galv(), 0, 7.95, 0.05));
  for (const x of [-0.45, 0.45]) { const h = M(box(0.42, 0.3, 0.14), flat('#2f3437', { metal: 0.4, rough: 0.5 }), x, 7.8, 0.18); h.rotation.x = 0.6; g.add(h); }
  g.userData.keep = 0.4; return g;
}

// Plain residential slab block, L long (x), D deep, `floors` storeys of floorH over an open ground floor of
// columns. The front (+z) face carries a repeated bay texture: corridor parapets with windows and doors
// behind, service ledges and window bays; ends are plain plaster. Muted colours, no lettering.
const facadeCache = {};
function facadeMat(key, o) {
  if (facadeCache[key]) return facadeCache[key];
  const bay = o.bay ?? 6, fh = o.floorH ?? 2.8, PX = 48;
  const wall = o.wall || '#e2dccd', accent = o.accent || '#a9b8be', glass = '#53626a';
  const map = canvasTex(Math.round(bay * PX), Math.round(fh * PX), (g, w, h) => {
    const m = v => v * PX;
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    if (o.corridor) {
      // recessed corridor: dark band with doors and windows behind, parapet wall in front
      g.fillStyle = '#6f6c66'; g.fillRect(0, m(0.15), w, m(1.55));
      g.fillStyle = glass; g.fillRect(m(0.6), m(0.55), m(1.3), m(0.9)); g.fillRect(m(3.6), m(0.55), m(1.3), m(0.9));
      g.fillStyle = '#4c4a46'; g.fillRect(m(2.2), m(0.3), m(0.95), m(1.4));
      g.fillStyle = wall; g.fillRect(0, m(1.7), w, m(1.1)); // parapet
      g.fillStyle = accent; g.fillRect(0, m(1.7), w, m(0.12));
    } else {
      g.fillStyle = accent; g.fillRect(m(0.3), m(0.35), m(2.4), m(1.5));
      g.fillStyle = glass; g.fillRect(m(0.45), m(0.45), m(2.1), m(1.25));
      g.fillStyle = 'rgba(230,230,225,0.6)'; for (let i = 1; i < 3; i++) g.fillRect(m(0.45 + i * 0.7), m(0.45), m(0.03), m(1.25));
      g.fillStyle = glass; g.fillRect(m(3.6), m(0.45), m(1.4), m(1.25));
      g.fillStyle = '#d3ccbd'; g.fillRect(0, m(1.85), w, m(0.12)); // ledge
      g.fillStyle = 'rgba(80,80,80,0.15)'; g.fillRect(0, m(1.97), w, m(0.05));
    }
    g.fillStyle = 'rgba(60,55,50,0.12)'; g.fillRect(m(bay - 0.08), 0, m(0.08), h); // party wall line
    seed = 31; for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,65,55,${0.02 + rnd() * 0.04})`; g.fillRect(rnd() * w, rnd() * h, m(0.2 + rnd()), m(0.5 + rnd() * 2)); }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85 });
  mat.userData.size = [bay, fh]; mat.userData.facade = true;
  return (facadeCache[key] = mat);
}
export function slabBlock(L, D, o = {}) {
  const floors = o.floors ?? 12, fh = o.floorH ?? 2.8, g0 = o.groundH ?? 3.4, H = g0 + floors * fh, g = new THREE.Group();
  const front = facadeMat('f' + (o.wall || '') + (o.accent || '') + !!o.corridor, o);
  const plaster = flat(o.wall || '#e2dccd', { rough: 0.9 });
  // upper volume: faces with the bay texture front and back, plain ends and soffit
  g.add(M(new THREE.BoxGeometry(L - 0.02, floors * fh, D - 0.02).translate(0, g0 + floors * fh / 2, -D / 2), plaster));
  for (const [z, yaw] of [[0, 0], [-D, Math.PI]]) {
    const f = new THREE.PlaneGeometry(L, floors * fh).translate(0, g0 + floors * fh / 2, 0);
    const uv = f.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / front.userData.size[0], uv.getY(i) * floors);
    const fm = M(f, front, 0, 0, z, true); fm.rotation.y = yaw; g.add(fm);
  }
  // open ground floor: a recessed core with columns on a grid
  g.add(M(box(L * 0.55, g0, D * 0.45).translate(0, g0 / 2, -D / 2), flat('#cfc8b8', { rough: 0.9 })));
  for (let x = -L / 2 + 0.4; x <= L / 2 - 0.3; x += o.colBay ?? 6) for (const z of [-0.6, -D + 0.6]) g.add(M(box(0.6, g0, 0.6), plaster, x, g0 / 2, z));
  g.add(M(box(L + 0.3, 0.25, D + 0.3), flat('#cbc4b4', { rough: 0.9 }), 0, H + 0.12, -D / 2)); // roof parapet
  g.add(M(box(L * 0.12, 3, D * 0.5), plaster, L * 0.3, H + 1.5, -D / 2)); // roof plant room
  g.userData.keepLine = [-L / 2, 0, L / 2, 0];
  return g;
}

// Box planter or plinth, h tall.
export function plinth(L, h, D, hex = '#a7a39a') { const g = new THREE.Group(); g.add(M(box(L, h, D).translate(0, h / 2, 0), flat(hex, { rough: 0.85 }))); g.userData.keep = Math.max(L, D) / 2 + 0.3; return g; }
