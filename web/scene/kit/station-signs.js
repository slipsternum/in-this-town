// Station signage for the concourse set (Sengkang, North East Line, NE16, with the Sengkang LRT interchange):
// overhead and wall signs drawn into one canvas atlas (one material, backlit), floor markings in a second.
// Style follows the network's wayfinding: charcoal panels, white type, line-coloured code pills, yellow exit
// signs. No operator or authority logos and no advertising.
import * as THREE from '../../vendor/three/build/three.module.js';
import { SM } from './station.js';

export const LINE = { NE: '#9e28b5', NS: '#d42e12', EW: '#009645', CC: '#fa9e0d', DT: '#005ec4', TE: '#9d5b25', LRT: '#748477' };
const FONT = '"Liberation Sans", "Nimbus Sans", Arial, Helvetica, sans-serif';
const CJK = '"WenQuanYi Zen Hei", "Noto Sans CJK SC", "Droid Sans Fallback", sans-serif';
const CHARCOAL = '#2c3034';

// ---- atlas ----
const A = { S: 2048, x: 0, y: 0, row: 0, canvas: null, g: null, tex: null, mat: null };
function atlas() {
  if (A.canvas) return A;
  A.canvas = document.createElement('canvas'); A.canvas.width = A.canvas.height = A.S; A.g = A.canvas.getContext('2d');
  A.g.fillStyle = '#000'; A.g.fillRect(0, 0, A.S, A.S);
  A.tex = new THREE.CanvasTexture(A.canvas); A.tex.colorSpace = THREE.SRGBColorSpace; A.tex.anisotropy = 8;
  A.mat = new THREE.MeshStandardMaterial({ map: A.tex, emissiveMap: A.tex, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.4 });
  return A;
}
// a w x h metre face drawn by draw(g, W, H) at ppm pixels per metre; returns a plane (facing +z) mapped to it
function face(w, h, ppm, draw) {
  const a = atlas(), W = Math.round(w * ppm), H = Math.round(h * ppm);
  if (a.x + W > a.S) { a.x = 0; a.y += a.row + 2; a.row = 0; }
  const x0 = a.x, y0 = a.y; a.x += W + 2; a.row = Math.max(a.row, H);
  const g = a.g; g.save(); g.translate(x0, y0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); draw(g, W, H); g.restore();
  a.tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * W) / a.S, 1 - (y0 + (1 - uv.getY(i)) * H) / a.S);
  const m = new THREE.Mesh(geo, a.mat); m.receiveShadow = false; return m;
}

// ---- drawing helpers ----
function pill(g, x, y, h, code, colour) {
  g.font = `700 ${h * 0.62}px ${FONT}`; const w = g.measureText(code).width + h * 0.6;
  g.fillStyle = colour; g.beginPath(); g.roundRect(x, y, w, h, h * 0.22); g.fill();
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(code, x + h * 0.3, y + h * 0.54);
  return w;
}
function text(g, s, x, y, px, o = {}) {
  g.font = `${o.weight || 700} ${px}px ${o.cjk ? CJK : FONT}`; g.fillStyle = o.colour || '#fff'; g.textBaseline = 'middle'; g.textAlign = o.align || 'left';
  g.fillText(s, x, y); return g.measureText(s).width;
}
function arrow(g, x, y, s, dir, colour = '#fff') {
  // dir: 'l', 'r', 'u', 'ul', 'ur', 'd'
  const ang = { r: 0, l: Math.PI, u: -Math.PI / 2, d: Math.PI / 2, ul: -3 * Math.PI / 4, ur: -Math.PI / 4 }[dir];
  g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = colour; g.beginPath();
  g.moveTo(s * 0.5, 0); g.lineTo(0, -s * 0.45); g.lineTo(0, -s * 0.16); g.lineTo(-s * 0.5, -s * 0.16); g.lineTo(-s * 0.5, s * 0.16); g.lineTo(0, s * 0.16); g.lineTo(0, s * 0.45); g.closePath(); g.fill(); g.restore();
}
function person(g, x, y, s, c = '#fff') { // standing figure, feet at y, height s
  g.fillStyle = c; g.beginPath(); g.arc(x, y - s * 0.88, s * 0.11, 0, 7); g.fill();
  g.beginPath(); g.roundRect(x - s * 0.16, y - s * 0.74, s * 0.32, s * 0.42, s * 0.06); g.fill();
  g.fillRect(x - s * 0.14, y - s * 0.36, s * 0.11, s * 0.36); g.fillRect(x + s * 0.03, y - s * 0.36, s * 0.11, s * 0.36);
}
// pictograms in a white-on-charcoal square of side s at (x, y)
const PICT = {
  escalator(g, x, y, s) { g.strokeStyle = '#fff'; g.lineWidth = s * 0.09; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + s * 0.12, y + s * 0.82); g.lineTo(x + s * 0.32, y + s * 0.82); g.lineTo(x + s * 0.72, y + s * 0.38); g.lineTo(x + s * 0.88, y + s * 0.38); g.stroke(); person(g, x + s * 0.52, y + s * 0.56, s * 0.46); },
  lift(g, x, y, s) { g.strokeStyle = '#fff'; g.lineWidth = s * 0.06; g.strokeRect(x + s * 0.14, y + s * 0.12, s * 0.72, s * 0.78); person(g, x + s * 0.5, y + s * 0.86, s * 0.56);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + s * 0.24, y + s * 0.3); g.lineTo(x + s * 0.3, y + s * 0.2); g.lineTo(x + s * 0.36, y + s * 0.3); g.fill(); g.beginPath(); g.moveTo(x + s * 0.64, y + s * 0.2); g.lineTo(x + s * 0.7, y + s * 0.3); g.lineTo(x + s * 0.76, y + s * 0.2); g.fill(); },
  toilets(g, x, y, s) { person(g, x + s * 0.3, y + s * 0.88, s * 0.7); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + s * 0.7, y + s * 0.26, s * 0.075, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + s * 0.7, y + s * 0.36); g.lineTo(x + s * 0.84, y + s * 0.66); g.lineTo(x + s * 0.56, y + s * 0.66); g.fill(); g.fillRect(x + s * 0.63, y + s * 0.66, s * 0.05, s * 0.22); g.fillRect(x + s * 0.72, y + s * 0.66, s * 0.05, s * 0.22); g.fillRect(x + s * 0.495, y + s * 0.12, s * 0.01 + 2, s * 0.76); },
  service(g, x, y, s) { person(g, x + s * 0.5, y + s * 0.62, s * 0.5); g.fillStyle = '#fff'; g.fillRect(x + s * 0.14, y + s * 0.62, s * 0.72, s * 0.08); g.fillRect(x + s * 0.2, y + s * 0.7, s * 0.06, s * 0.2); g.fillRect(x + s * 0.74, y + s * 0.7, s * 0.06, s * 0.2); text(g, 'i', x + s * 0.8, y + s * 0.22, s * 0.3, { align: 'center' }); },
  train(g, x, y, s) { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x + s * 0.22, y + s * 0.1, s * 0.56, s * 0.64, s * 0.12); g.fill();
    g.fillStyle = '#1b1e21'; g.fillRect(x + s * 0.3, y + s * 0.2, s * 0.4, s * 0.24); g.beginPath(); g.arc(x + s * 0.34, y + s * 0.6, s * 0.05, 0, 7); g.arc(x + s * 0.66, y + s * 0.6, s * 0.05, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + s * 0.3, y + s * 0.74); g.lineTo(x + s * 0.2, y + s * 0.9); g.lineTo(x + s * 0.28, y + s * 0.9); g.lineTo(x + s * 0.38, y + s * 0.74); g.fill();
    g.beginPath(); g.moveTo(x + s * 0.7, y + s * 0.74); g.lineTo(x + s * 0.8, y + s * 0.9); g.lineTo(x + s * 0.72, y + s * 0.9); g.lineTo(x + s * 0.62, y + s * 0.74); g.fill(); },
  gate(g, x, y, s) { g.fillStyle = '#fff'; g.fillRect(x + s * 0.15, y + s * 0.35, s * 0.14, s * 0.55); g.fillRect(x + s * 0.71, y + s * 0.35, s * 0.14, s * 0.55); person(g, x + s * 0.5, y + s * 0.9, s * 0.62); },
};
function pict(g, k, x, y, s) { g.fillStyle = '#1b1e21'; g.fillRect(x, y, s, s); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, s - 2, s - 2); PICT[k](g, x, y, s); }

// ---- sign builders ----
const G = () => new THREE.Group();
const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
// Overhead sign box hung from the ceiling at height y (bottom), w wide, two faces. front/back: draw functions.
export function overhead(w, h, front, back, o = {}) {
  const g = G(), y = o.y ?? 2.6, ch = o.ch ?? 5.0, d = 0.16;
  g.add(box(w + 0.04, h + 0.04, d, SM.steelDark(), 0, y + h / 2, 0));
  const f = face(w, h, o.ppm ?? 200, front); f.position.set(0, y + h / 2, d / 2 + 0.002); g.add(f);
  if (back) { const b = face(w, h, o.ppm ?? 200, back); b.position.set(0, y + h / 2, -d / 2 - 0.002); b.rotation.y = Math.PI; g.add(b); }
  for (const s of [-1, 1]) g.add(box(0.04, ch - y - h, 0.04, SM.steelDark(), s * (w / 2 - 0.3), y + h + (ch - y - h) / 2, 0));
  return g;
}
// Wall-mounted panel, w x h, centre height yc, standing 0.03 proud of the wall (faces +z)
export function wallPanel(w, h, yc, draw, ppm = 160) {
  const g = G(); g.add(box(w + 0.05, h + 0.05, 0.05, SM.steelDark(), 0, yc, 0.025));
  const f = face(w, h, ppm, draw); f.position.set(0, yc, 0.052); g.add(f); return g;
}

const bg = (c = CHARCOAL) => (g, W, H) => { g.fillStyle = c; g.fillRect(0, 0, W, H); };
export const DRAW = {
  // station name: English, Chinese and Tamil, with the NE16 and STC codes
  stationName(g, W, H) {
    bg('#f4f3ef')(g, W, H); g.fillStyle = LINE.NE; g.fillRect(0, H * 0.84, W, H * 0.16);
    const h = H * 0.36; let x = H * 0.25;
    x += pill(g, x, H * 0.12, h, 'NE16', LINE.NE) + h * 0.2; x += pill(g, x, H * 0.12, h, 'STC', LINE.LRT) + h * 0.5;
    x += text(g, 'Sengkang', x, H * 0.32, H * 0.42, { colour: '#1c1f22' }) + H * 0.3;
    text(g, '盛港', x, H * 0.33, H * 0.38, { colour: '#1c1f22', cjk: true, weight: 400 });
    text(g, 'North East Line', H * 0.25, H * 0.66, H * 0.2, { colour: '#3a3e42', weight: 400 });
  },
  overGates(g, W, H) { // unpaid side, above the gates
    bg()(g, W, H); let x = H * 0.18; const h = H * 0.5;
    x += pill(g, x, H * 0.25, h, 'NE16', LINE.NE) + h * 0.2; x += pill(g, x, H * 0.25, h, 'STC', LINE.LRT) + h * 0.45;
    x += text(g, 'Sengkang', x, H * 0.52, H * 0.46) + H * 0.3; text(g, '盛港', x, H * 0.52, H * 0.44, { cjk: true, weight: 400 });
    pict(g, 'train', W - H * 2.15, H * 0.12, H * 0.76); text(g, 'To trains', W - H * 1.25, H * 0.52, H * 0.3, { weight: 400 });
  },
  platforms(g, W, H) { // paid side: NEL platforms down the corridor to the left of the hall
    bg()(g, W, H); const r = H / 2;
    for (const [i, plat, dest] of [[0, 'A', 'HarbourFront'], [1, 'B', 'Punggol Coast']]) {
      const yc = r * (i + 0.5); arrow(g, r * 0.5, yc, r * 0.62, 'l');
      let x = r * 1.0; g.fillStyle = '#fff'; text(g, 'Platform ' + plat, x, yc, r * 0.36, { weight: 400 });
      x += r * 2.9; x += pill(g, x, yc - r * 0.27, r * 0.54, 'NE', LINE.NE) + r * 0.25; text(g, dest, x, yc, r * 0.44);
    }
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(r * 0.9, H / 2 - 1, W, 2);
  },
  toLRT(g, W, H) { // above the escalator foot
    bg()(g, W, H); pict(g, 'escalator', H * 0.12, H * 0.12, H * 0.76); let x = H * 1.05;
    x += pill(g, x, H * 0.25, H * 0.5, 'STC', LINE.LRT) + H * 0.2; x += text(g, 'Sengkang LRT', x, H * 0.52, H * 0.4) + H * 0.3;
    x += text(g, 'Bus Interchange', x, H * 0.52, H * 0.32, { weight: 400 }); arrow(g, W - H * 0.5, H * 0.5, H * 0.6, 'ur');
  },
  exitA(g, W, H) { bg('#f5c400')(g, W, H); arrow(g, H * 0.5, H / 2, H * 0.62, 'l', '#111'); text(g, 'Exit', H * 1.0, H * 0.52, H * 0.4, { colour: '#111', weight: 400 }); text(g, 'A', H * 1.95, H * 0.52, H * 0.62, { colour: '#111' }); },
  exitB(g, W, H) { bg('#f5c400')(g, W, H); text(g, 'Exit', H * 0.3, H * 0.52, H * 0.4, { colour: '#111', weight: 400 }); text(g, 'B', H * 1.25, H * 0.52, H * 0.62, { colour: '#111' }); arrow(g, W - H * 0.5, H / 2, H * 0.62, 'r', '#111'); },
  service(g, W, H) { bg()(g, W, H); pict(g, 'service', H * 0.12, H * 0.12, H * 0.76); text(g, 'Passenger Service', H * 1.1, H * 0.52, H * 0.36); },
  liftToilets(g, W, H) { bg()(g, W, H); pict(g, 'lift', H * 0.12, H * 0.12, H * 0.76); pict(g, 'toilets', H * 1.0, H * 0.12, H * 0.76); text(g, 'Lift', H * 1.95, H * 0.52, H * 0.36); text(g, 'Toilets', H * 2.85, H * 0.52, H * 0.36); arrow(g, W - H * 0.5, H / 2, H * 0.6, 'r'); },
  // system map: a schematic of the lines, Sengkang marked
  systemMap(g, W, H) {
    g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, W, H); g.fillStyle = CHARCOAL; g.fillRect(0, 0, W, H * 0.09);
    text(g, 'System Map', W * 0.03, H * 0.047, H * 0.055);
    const P = (x, y) => [x * W, y * H], line = (c, pts, w = 0.016) => { g.strokeStyle = c; g.lineWidth = w * H; g.lineJoin = 'round'; g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(...p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
    line(LINE.NS, [[0.32, 0.86], [0.32, 0.62], [0.2, 0.5], [0.2, 0.22], [0.42, 0.14], [0.58, 0.2], [0.58, 0.56], [0.52, 0.82]]);
    line(LINE.EW, [[0.06, 0.5], [0.3, 0.6], [0.52, 0.6], [0.7, 0.54], [0.9, 0.42], [0.95, 0.3]]);
    line(LINE.NE, [[0.44, 0.84], [0.5, 0.66], [0.6, 0.46], [0.68, 0.3], [0.7, 0.18]]);
    line(LINE.CC, [[0.52, 0.72], [0.38, 0.66], [0.36, 0.48], [0.46, 0.36], [0.64, 0.36], [0.74, 0.5], [0.66, 0.7], [0.56, 0.74]]);
    line(LINE.DT, [[0.24, 0.3], [0.4, 0.5], [0.5, 0.72], [0.66, 0.66], [0.84, 0.56], [0.92, 0.6]]);
    line(LINE.TE, [[0.44, 0.12], [0.46, 0.4], [0.52, 0.74], [0.74, 0.7], [0.86, 0.66]]);
    line(LINE.LRT, [[0.68, 0.24], [0.62, 0.22], [0.64, 0.17], [0.7, 0.18], [0.74, 0.16], [0.76, 0.22], [0.71, 0.24]], 0.007);
    line(LINE.LRT, [[0.7, 0.18], [0.73, 0.1], [0.79, 0.1], [0.8, 0.16], [0.74, 0.16]], 0.007);
    g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 2;
    for (const p of [[0.5, 0.66], [0.6, 0.46], [0.32, 0.62], [0.58, 0.56], [0.36, 0.48], [0.46, 0.36], [0.64, 0.36], [0.4, 0.5], [0.66, 0.66], [0.84, 0.56], [0.52, 0.6], [0.2, 0.5]]) { const [x, y] = P(...p); g.beginPath(); g.arc(x, y, H * 0.012, 0, 7); g.fill(); g.stroke(); }
    const [sx, sy] = P(0.68, 0.24); g.fillStyle = '#fff'; g.strokeStyle = LINE.NE; g.lineWidth = 4; g.beginPath(); g.arc(sx, sy, H * 0.022, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#d42e12'; g.beginPath(); g.arc(sx, sy, H * 0.009, 0, 7); g.fill();
    text(g, 'Sengkang', sx + H * 0.04, sy + H * 0.01, H * 0.035, { colour: '#1c1f22' });
    let x = W * 0.04; for (const [k, n] of [['NS', 'North South'], ['EW', 'East West'], ['NE', 'North East'], ['CC', 'Circle'], ['DT', 'Downtown'], ['TE', 'Thomson-East Coast']]) { pill(g, x, H * 0.92, H * 0.04, k, LINE[k]); x += H * 0.08; x += text(g, n, x, H * 0.942, H * 0.028, { colour: '#333', weight: 400 }) + H * 0.05; }
  },
  // station layout plan: blocks for the concourse, gates and exits
  layoutPlan(g, W, H) {
    g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, W, H); g.fillStyle = CHARCOAL; g.fillRect(0, 0, W, H * 0.12);
    text(g, 'Station Layout', W * 0.04, H * 0.06, H * 0.07);
    g.fillStyle = '#e3e1dc'; g.fillRect(W * 0.08, H * 0.22, W * 0.84, H * 0.62);
    g.fillStyle = '#c9b6d6'; g.fillRect(W * 0.08, H * 0.22, W * 0.84, H * 0.26);
    g.fillStyle = '#555'; for (let i = 0; i < 9; i++) g.fillRect(W * (0.32 + i * 0.04), H * 0.48, W * 0.012, H * 0.06);
    for (const [x, l] of [[0.1, 'A'], [0.86, 'B']]) { g.fillStyle = '#f5c400'; g.fillRect(W * x, H * 0.7, H * 0.1, H * 0.1); text(g, l, W * x + H * 0.05, H * 0.755, H * 0.08, { colour: '#111', align: 'center' }); }
    g.fillStyle = '#d42e12'; g.beginPath(); g.arc(W * 0.6, H * 0.66, H * 0.025, 0, 7); g.fill();
    text(g, 'You are here', W * 0.6 + H * 0.05, H * 0.66, H * 0.045, { colour: '#222', weight: 400 });
  },
  gateGo(g, W, H) { g.fillStyle = '#0d1012'; g.fillRect(0, 0, W, H); arrow(g, W / 2, H / 2, W * 0.7, 'u', '#2fd16a'); },
  gateNo(g, W, H) { g.fillStyle = '#0d1012'; g.fillRect(0, 0, W, H); g.fillStyle = '#e8322c'; g.beginPath(); g.arc(W / 2, H / 2, W * 0.36, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(W * 0.24, H * 0.44, W * 0.52, H * 0.12); },
};

// gate end display (0.1 m square), drawn once per kind and reused
const gateFaces = {};
export function gateDisplay(kind) {
  const f = gateFaces[kind] || (gateFaces[kind] = face(0.1, 0.1, 400, DRAW[kind === 'go' ? 'gateGo' : 'gateNo']));
  return new THREE.Mesh(f.geometry, f.material);
}

// ---- floor markings ----
let floorMat = null;
export function floorMarkMat() {
  if (floorMat) return floorMat;
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 512);
  // two lane lines with a chevron arrow pointing to the gate (towards -v)
  g.fillStyle = 'rgba(226,179,36,0.95)'; g.fillRect(0, 0, 14, 512); g.fillRect(242, 0, 14, 512);
  g.fillStyle = 'rgba(255,255,255,0.9)'; for (const y of [90, 300]) { g.beginPath(); g.moveTo(128, y); g.lineTo(196, y + 70); g.lineTo(170, y + 70); g.lineTo(128, y + 28); g.lineTo(86, y + 70); g.lineTo(60, y + 70); g.closePath(); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  floorMat = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return floorMat;
}
// queue lanes in front of the gates: one marking per lane centre, length L towards -z from z = 0
export function queueMarks(lanes, lw, L = 2.6) {
  const g = G(), m = floorMarkMat();
  for (const x of lanes) { const p = new THREE.Mesh(new THREE.PlaneGeometry(lw, L).rotateX(-Math.PI / 2), m); p.position.set(x, 0.004, -L / 2); g.add(p); }
  return g;
}

// ---- contact shadows: soft dark ellipses on the floor (baked occlusion under fittings) ----
let aoMat = null;
function aoMaterial() {
  if (aoMat) return aoMat;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  aoMat = new THREE.MeshBasicMaterial({ color: '#000', alphaMap: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return aoMat;
}
// list of [x, z, w, d] in world metres
export function contactShadows(list) {
  const g = G(), m = aoMaterial();
  for (const [x, z, w, d] of list) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m); p.position.set(x, 0.006, z); g.add(p); }
  return g;
}

// Passenger service counter in the gate line: a 3.6 m booth, stainless base, glass screen to the ceiling
// band, a speaking slot, a backlit sign box above. Faces +z (the unpaid side when turned by PI).
export function serviceCounter() {
  const g = G(), w = 3.6, d = 2.2, st = SM.steel();
  g.add(box(w, 1.05, 0.5, SM.steel(), 0, 0.525, 0.25), box(w + 0.06, 0.04, 0.6, st, 0, 1.07, 0.25));
  g.add(box(0.08, 2.7, d, st, -w / 2, 1.35, -d / 2 + 0.5), box(0.08, 2.7, d, st, w / 2, 1.35, -d / 2 + 0.5));
  g.add(box(w, 0.12, d, SM.steelDark(), 0, 2.76, -d / 2 + 0.5));
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.62).translate(0, 1.9, 0.48), SM.glass()); g.add(gl);
  for (const x of [-0.9, 0.9]) g.add(box(0.05, 1.62, 0.05, st, x, 1.9, 0.48));
  g.add(box(w - 0.1, 2.7, 0.1, SM.void(), 0, 1.35, -d + 0.55));
  const s = face(w - 0.2, 0.42, 160, DRAW.service); s.position.set(0, 3.1, 0.506); g.add(box(w, 0.48, 0.12, SM.steelDark(), 0, 3.1, 0.44), s);
  g.userData.keep = 2.0; return g;
}

// All hall signage in world coordinates (place at the origin, yaw 0). The wide camera looks +z from the
// unpaid side, so faces meant for it are turned by PI.
export function signage(o) {
  const g = G(), add = (m, x, y, z, yaw = 0) => { m.position.set(x, y, z); m.rotation.y = yaw; g.add(m); return m; }, PI = Math.PI;
  const ch = o.ch;
  // over the gate row: station name to the unpaid side, platform directions to the paid side
  add(overhead(7.2, 0.62, DRAW.overGates, DRAW.platforms, { y: 2.75, ch }), 0, 0, -1.9, PI);
  // station name boxes along the back wall over the waiting area, and on the front of the well
  for (const x of [-21, -9]) add(wallPanel(5.6, 1.0, 3.3, DRAW.stationName, 150), x, 0, o.z1 - 0.02, PI);
  for (const x of [-21, 21]) add(wallPanel(5.6, 1.0, 3.3, DRAW.stationName, 150), x, 0, o.z0 + 0.02, 0);
  // escalator foot: to the LRT and bus interchange (upper level)
  add(overhead(4.4, 0.45, DRAW.toLRT, null, { y: 2.85, ch }), -0.4, 0, 5.2, PI);
  // exits: A at the -x end, B at the +x end, hung over the unpaid side
  add(overhead(1.5, 0.45, DRAW.exitA, DRAW.exitA, { y: 2.85, ch, ppm: 160 }), -17, 0, -6.6, PI);
  add(overhead(1.5, 0.45, DRAW.exitB, DRAW.exitB, { y: 2.85, ch, ppm: 160 }), 17, 0, -6.6, PI);
  // lift and toilets on the paid side, over the walkway
  add(overhead(3.2, 0.45, DRAW.liftToilets, null, { y: 2.85, ch }), -16, 0, 3.9, PI);
  // system map and layout plan on the long wall behind the unpaid side (seen from the overview), and a
  // second system map on the back wall
  add(wallPanel(2.4, 1.6, 1.9, DRAW.systemMap, 220), -12.5, 0, o.z0 + 0.02, 0);
  add(wallPanel(1.2, 1.6, 1.9, DRAW.layoutPlan, 160), -10.6, 0, o.z0 + 0.02, 0);
  add(wallPanel(2.4, 1.6, 1.9, DRAW.systemMap, 220), -2.4, 0, o.z1 - 0.02, PI);
  // gate displays: green arrows to the unpaid side on entry lanes, no-entry to the paid side
  for (const x of o.cabinets) {
    add(gateDisplay('go'), x, 0.8, -2.405, PI);
    add(gateDisplay('no'), x, 0.8, -0.595, 0);
  }
  return g;
}
