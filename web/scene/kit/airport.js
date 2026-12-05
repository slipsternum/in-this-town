// Airport departure hall kit: the hall shell (stone floor with a carpet field, a tall louvred ceiling with
// skylight strips and downlights, a full-height glazed kerbside wall with the drop-off kerb beyond, round
// columns), a check-in island (counters with weigh belts, overhead counter numbers, half the row closed),
// self-service kiosks, bag-drop units, retractable queue barriers, baggage trolleys, beam seating, a flight
// information board of blank rows, suitcases and a blank notice stand. Each function returns a THREE.Group
// in local space (origin on the floor, +z = front) with the userData conventions of furniture.js (keep,
// keepLine). Signs carry only generic wayfinding words and numbers: no airline, brand or airport name.
import * as THREE from '../../vendor/three/build/three.module.js';
import { rng } from '../lib/rng.js';

const PI = Math.PI;
const M = (geo, mat, x = 0, y = 0, z = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; };
const boxAt = (x0, y0, z0, x1, y1, z1) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
const G = () => new THREE.Group();
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

// ---- materials ----
const cache = {};
const memo = (k, f) => cache[k] || (cache[k] = f());
function canvasTex(w, h, draw, srgb = true, wrap = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
const flat = (k, color, o = {}) => memo(k, () => std({ color, roughness: 0.6, ...o }));

// counter numbers: one atlas of 12 cells (row letter + number), open counters lit, closed ones dark
export const ROW = 'D', COUNTERS = 12;
export const AM = {
  // warm grey-beige granite, 800 x 800, honed with a soft sheen
  floor: () => memo('floor', () => { const r = rng(511); const map = canvasTex(1024, 1024, (g, w) => {
    const px = w / 3.2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = 0.95 + r() * 0.08; g.fillStyle = `rgb(${172 * k},${163 * k},${148 * k})`; g.fillRect(i * 0.8 * px, j * 0.8 * px, 0.8 * px, 0.8 * px); }
    for (let n = 0; n < 30000; n++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(92,84,74,${0.2 + r() * 0.35})` : v < 0.8 ? `rgba(232,226,214,${0.3 + r() * 0.4})` : `rgba(130,110,90,${0.3 + r() * 0.3})`; const s = 1 + r() * 2.4; g.fillRect(r() * w, r() * w, s, s); }
    g.fillStyle = 'rgba(96,90,82,0.7)'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 0.8 * px - 1, 0, 2, w); g.fillRect(0, i * 0.8 * px - 1, w, 2); }
  }); const m = std({ map, roughness: 0.24, envMapIntensity: 1.5 }); m.userData.uv = 3.2; return m; }),
  // dark stone border band along the glazed wall
  stoneDark: () => memo('stoneDark', () => { const r = rng(512); const map = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#4a4744'; g.fillRect(0, 0, w, w);
    for (let n = 0; n < 9000; n++) { g.fillStyle = r() < 0.6 ? `rgba(25,24,22,${0.4 * r()})` : `rgba(190,185,175,${0.3 * r()})`; g.fillRect(r() * w, r() * w, 1.5, 1.5); }
    g.fillStyle = 'rgba(30,28,26,0.8)'; for (let i = 0; i <= 2; i++) { g.fillRect(i * w / 2 - 1, 0, 2, w); g.fillRect(0, i * w / 2 - 1, w, 2); }
  }); const m = std({ map, roughness: 0.22, envMapIntensity: 1.4 }); m.userData.uv = 1.6; return m; }),
  // loop-pile carpet: deep blue-grey with a small woven pattern of warm flecks
  carpet: () => memo('carpet', () => { const r = rng(513); const map = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#3b4552'; g.fillRect(0, 0, w, w);
    for (let n = 0; n < 40000; n++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(20,26,34,${0.5 * r()})` : v < 0.85 ? `rgba(95,108,124,${0.5 * r()})` : `rgba(170,130,80,${0.5 * r()})`; g.fillRect(r() * w, r() * w, 1.6, 1.6); }
    g.strokeStyle = 'rgba(120,98,70,0.35)'; g.lineWidth = 3; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const x = i * 64 + 32, y = j * 64 + 32; g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x, y - 10); g.lineTo(x + 10, y); g.lineTo(x, y + 10); g.closePath(); g.stroke(); }
  }); const m = std({ map, roughness: 0.95 }); m.userData.uv = 2.0; return m; }),
  // ceiling: warm champagne metal louvre blades
  louvre: () => memo('louvre', () => std({ color: '#b89a72', roughness: 0.45, metalness: 0.55, envMapIntensity: 1.2 })),
  ceilingDeck: () => memo('ceilingDeck', () => std({ color: '#6e6457', roughness: 0.8 })),
  skylight: () => memo('skylight', () => std({ color: '#ffffff', emissive: '#eaf1fb', emissiveIntensity: 1.6, roughness: 0.5 })),
  downlight: () => memo('downlight', () => std({ color: '#ffffff', emissive: '#ffd59a', emissiveIntensity: 3.0, roughness: 0.5 })),
  column: () => memo('column', () => std({ color: '#d9d4ca', roughness: 0.35, envMapIntensity: 1.1 })),
  steel: () => memo('steel', () => { const map = canvasTex(256, 256, (g, w) => {
    const r = rng(77); g.fillStyle = '#b9bdc0'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < w; y++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,44,48'},${0.05 + r() * 0.08})`; g.fillRect(0, y, w, 1); }
  }); const m = std({ map, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.3 }); m.userData.uv = 0.25; return m; }),
  charcoal: () => flat('charcoal', '#2f3236', { roughness: 0.5 }),
  // counter tops and the island's upper cladding: warm timber veneer
  timber: () => memo('timber', () => { const r = rng(514); const map = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#9a6b45'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,36,20' : '200,150,100'},${0.06 + r() * 0.1})`; g.fillRect(0, y, w, 1); }
  }); const m = std({ map, roughness: 0.45, envMapIntensity: 1.1 }); m.userData.uv = [2.0, 0.5]; return m; }),
  rubber: () => flat('rubber', '#1c1d1f', { roughness: 0.85 }),
  islandWall: () => flat('islandWall', '#e4ded3', { roughness: 0.5 }),
  shutter: () => memo('shutter', () => { const map = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#8c8f91'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,42,44,0.45)'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 2);
  }); const m = std({ map, roughness: 0.5, metalness: 0.4 }); m.userData.uv = [1, 0.5]; return m; }),
  glass: () => memo('glass', () => std({ color: '#cfe0e6', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 })),
  mullion: () => flat('mullion', '#3b3f43', { roughness: 0.45, metalness: 0.5 }),
  kiosk: () => flat('kiosk', '#e9e9e6', { roughness: 0.35 }),
  screen: () => memo('screen', () => std({ color: '#1c2a36', emissive: '#7fb2d8', emissiveIntensity: 0.6, roughness: 0.15 })),
  red: () => flat('red', '#b3261e', { roughness: 0.5 }),
  tape: () => flat('tape', '#2a3442', { roughness: 0.7 }),
  seatPad: () => flat('seatPad', '#5a6470', { roughness: 0.7 }),
  case1: () => flat('case1', '#2d4a6b', { roughness: 0.45 }),
  case2: () => flat('case2', '#7a2f2b', { roughness: 0.45 }),
  case3: () => flat('case3', '#3c3e41', { roughness: 0.5 }),
  // outside the glass: kerb road, planted strip and a bright overcast sky
  outside: () => memo('outside', () => { const map = canvasTex(64, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c6d7e6'); gr.addColorStop(0.62, '#f1efe8'); gr.addColorStop(0.66, '#5e7a52'); gr.addColorStop(0.78, '#40593a'); gr.addColorStop(0.8, '#8d8b86'); gr.addColorStop(1, '#6d6b67');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, true, false); return new THREE.MeshBasicMaterial({ map, fog: false }); }),
  road: () => flat('road', '#56575a', { roughness: 0.9 }),
  // soft contact shadow, multiplied onto the floor
  contact: () => memo('contact', () => { const map = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }, false, false); return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: '#000000', alphaMap: null, opacity: 1, polygonOffset: true, polygonOffsetFactor: -2 }); }),
  numbers: () => memo('numbers', () => { const map = canvasTex(256 * COUNTERS, 128, (g, w, h) => {
    for (let i = 0; i < COUNTERS; i++) {
      const x = i * 256, open = i < COUNTERS / 2;
      g.fillStyle = open ? '#24282d' : '#151719'; g.fillRect(x, 0, 256, h);
      g.fillStyle = open ? '#f2c230' : '#3a3a36'; g.fillRect(x + 14, 22, 84, 84);
      g.fillStyle = open ? '#1a1a1a' : '#1d1d1c'; g.font = `bold 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ROW, x + 56, 66);
      g.fillStyle = open ? '#f4f4f0' : '#3c3e40'; g.font = `bold 72px ${FONT}`; g.fillText(String(i + 1), x + 172, 66);
      g.fillStyle = '#0d0e0f'; g.fillRect(x, 0, 3, h);
    }
  }, true, false); return std({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.75, roughness: 0.3 }); }),
  // wayfinding signs atlas: 4 cells of 1024 x 256
  signs: () => memo('signs', () => { const map = canvasTex(1024, 1024, (g) => {
    g.textBaseline = 'middle';
    const cell = (k, draw) => { g.save(); g.translate(0, k * 256); g.fillStyle = '#25292e'; g.fillRect(0, 0, 1024, 256); draw(); g.restore(); };
    // 0: row sign "D  Check-in  1-12"
    cell(0, () => { g.fillStyle = '#f2c230'; g.fillRect(40, 38, 180, 180); g.fillStyle = '#151515'; g.font = `bold 150px ${FONT}`; g.textAlign = 'center'; g.fillText(ROW, 130, 132);
      g.fillStyle = '#f4f4f0'; g.textAlign = 'left'; g.font = `bold 96px ${FONT}`; g.fillText('Check-in', 270, 132); g.font = `86px ${FONT}`; g.fillStyle = '#c9ccce'; g.fillText(`1–${COUNTERS}`, 760, 132); });
    // 1: "Departure" with a plane pictogram
    cell(1, () => { g.save(); g.translate(150, 128); g.rotate(-0.5); g.fillStyle = '#f4f4f0'; g.beginPath();
      g.moveTo(-80, -8); g.lineTo(60, -8); g.quadraticCurveTo(90, 0, 60, 8); g.lineTo(-80, 8); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-10, -6); g.lineTo(-40, -78); g.lineTo(-16, -78); g.lineTo(30, -6); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-10, 6); g.lineTo(-40, 78); g.lineTo(-16, 78); g.lineTo(30, 6); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-70, -6); g.lineTo(-86, -36); g.lineTo(-72, -36); g.lineTo(-50, -6); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-70, 6); g.lineTo(-86, 36); g.lineTo(-72, 36); g.lineTo(-50, 6); g.closePath(); g.fill(); g.restore();
      g.fillStyle = '#f4f4f0'; g.font = `bold 104px ${FONT}`; g.textAlign = 'left'; g.fillText('Departure', 290, 132); });
    // 2: self-service check-in with an arrow
    cell(2, () => { g.fillStyle = '#f4f4f0'; g.font = `bold 90px ${FONT}`; g.textAlign = 'left'; g.fillText('Self check-in', 60, 132);
      g.beginPath(); g.moveTo(820, 80); g.lineTo(940, 128); g.lineTo(820, 176); g.closePath(); g.fill(); g.fillRect(740, 112, 100, 32); });
    // 3: bag drop
    cell(3, () => { g.fillStyle = '#f4f4f0'; g.strokeStyle = '#f4f4f0'; g.lineWidth = 12; g.strokeRect(70, 70, 120, 140); g.strokeRect(105, 40, 50, 32);
      g.font = `bold 96px ${FONT}`; g.textAlign = 'left'; g.fillText('Bag drop', 260, 132); });
  }, true, false); return std({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.85, roughness: 0.3 }); }),
  // flight information board: blank light-on-dark rows, a few with a plain red bar (cancelled)
  fids: () => memo('fids', () => { const r = rng(515); const map = canvasTex(1024, 768, (g, w, h) => {
    g.fillStyle = '#0f1a2b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d3552'; g.fillRect(0, 0, w, 64);
    g.fillStyle = '#d9e2ea'; for (const [x, l] of [[24, 120], [190, 260], [520, 120], [700, 160], [890, 110]]) g.fillRect(x, 24, l, 18);
    const cancelled = new Set([2, 3, 5, 9, 10, 14]);
    for (let i = 0; i < 17; i++) {
      const y = 78 + i * 40;
      if (i % 2) { g.fillStyle = '#132238'; g.fillRect(0, y - 4, w, 40); }
      g.fillStyle = '#e8edf2';
      g.fillRect(24, y + 8, 110, 18); g.fillRect(190, y + 8, 200 + r() * 110, 18); g.fillRect(520, y + 8, 110, 18); g.fillRect(700, y + 8, 60, 18);
      if (cancelled.has(i)) { g.fillStyle = '#d23a2e'; g.fillRect(880, y + 4, 128, 26); }
      else { g.fillStyle = i < 4 ? '#f2c230' : '#9fb7cc'; g.fillRect(890, y + 8, 70 + r() * 40, 18); }
    }
  }, true, false); return std({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 1.0, roughness: 0.25 }); }),
  board: () => memo('board', () => { const map = canvasTex(256, 360, (g, w, h) => {
    g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#25292e'; g.fillRect(0, 0, w, 54);
    g.fillStyle = '#c9ced2'; for (const [y, l] of [[86, 0.8], [104, 0.66], [122, 0.74], [158, 0.8], [176, 0.5]]) g.fillRect(22, y, (w - 44) * l, 9);
    g.fillStyle = '#dfe3e6'; g.fillRect(22, 212, w - 44, 104);
  }); return std({ map, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 }); }),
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
// a plane facing +z showing the atlas cell [u0, v0, u1, v1]
function cellPlane(w, h, [u0, v0, u1, v1]) {
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  return geo;
}
const signCell = k => [0, 1 - (k + 1) / 4, 1, 1 - k / 4];
// soft contact shadow under an object: a w x d patch a little larger than its footprint
export function contact(g, x, z, w, d, k = 1.35) {
  g.add(M(new THREE.PlaneGeometry(w * k, d * k).rotateX(-PI / 2).translate(x, 0.004, z), AM.contact()));
}

// ---- the hall ----
// Departure hall: floor x0..x1, z0..z1; the glazed kerbside wall along x = x0 (doors at o.doors z centres)
// with the drop-off kerb and road outside; plain walls at the other three sides; a ceiling at ch with
// louvre blades along x over skylight strips and rows of warm downlights; a carpet field o.carpet
// [x0, z0, x1, z1]; a dark stone band along the glass.
export function hall(o) {
  const g = G(), { x0, x1, z0, z1 } = o, ch = o.ch ?? 13;
  g.add(T(boxAt(x0, -0.3, z0, x1, 0, z1), AM.floor()));
  g.add(T(boxAt(x0, 0, z0, x0 + 1.6, 0.002, z1), AM.stoneDark()));
  if (o.carpet) { const [a, b, c, d] = o.carpet; g.add(T(boxAt(a, 0, b, c, 0.006, d), AM.carpet())); g.add(M(boxAt(a - 0.06, 0, b - 0.06, c + 0.06, 0.004, d + 0.06), AM.steel())); }
  // back and end walls: a warm stone dado to 3 m, pale wall above
  for (const [a, b, c, d] of [[x0, z1, x1, z1 + 0.3], [x1, z0, x1 + 0.3, z1], [x0, z0 - 0.3, x1, z0]]) {
    g.add(M(boxAt(a, 0, b, c, ch, d), AM.islandWall()));
    g.add(T(boxAt(a - (c - a < 1 ? 0.02 : 0), 0, b - (d - b < 1 ? 0.02 : 0), c + (c - a < 1 ? 0.02 : 0), 3.0, d + (d - b < 1 ? 0.02 : 0)), AM.stoneDark()));
  }
  // the back wall above the dado: vertical timber fins on a dark ground
  g.add(M(boxAt(x0, 3.0, z0 + 0.0, x1, ch, z0 + 0.02), AM.ceilingDeck()));
  for (let x = x0 + 0.2; x < x1; x += 0.45) g.add(T(boxAt(x - 0.06, 3.0, z0, x + 0.06, ch, z0 + 0.22), AM.timber()));
  // ceiling: dark deck, louvre blades along x at 0.6 m, skylight strips between every fourth blade bay
  g.add(M(boxAt(x0, ch + 1.2, z0, x1, ch + 1.3, z1), AM.ceilingDeck()));
  for (let z = z0 + 3; z < z1 - 1; z += 6) g.add(M(boxAt(x0, ch + 1.15, z - 1.0, x1, ch + 1.2, z + 1.0), AM.skylight()));
  for (let z = z0 + 0.3; z < z1; z += 0.6) g.add(M(boxAt(x0, ch, z - 0.03, x1, ch + 0.7, z + 0.03), AM.louvre()));
  // main beams across, every 12 m
  for (let x = x0 + 6; x < x1; x += 12) g.add(M(boxAt(x - 0.4, ch - 0.6, z0, x + 0.4, ch + 1.2, z1), AM.louvre()));
  // downlights: warm discs in the beams' soffits and along two lines
  for (let x = x0 + 6; x < x1; x += 12) for (let z = z0 + 1.5; z < z1; z += 3) g.add(M(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12).translate(x, ch - 0.61, z), AM.downlight()));
  // glazed wall: mullions every 3 m, transoms, a door set at each o.doors (2 sliding leaves, a dark head)
  const glass = AM.glass(), mu = AM.mullion();
  g.add(M(new THREE.PlaneGeometry(z1 - z0, ch + 1.2).rotateY(PI / 2).translate(x0, (ch + 1.2) / 2, (z0 + z1) / 2), glass));
  for (let z = z0; z <= z1 + 0.01; z += 3) g.add(M(boxAt(x0 - 0.35, 0, z - 0.06, x0 + 0.05, ch + 1.2, z + 0.06), mu));
  for (const y of [3.0, 6.5, 10.0]) g.add(M(boxAt(x0 - 0.1, y - 0.05, z0, x0 + 0.03, y + 0.05, z1), mu));
  for (const dz of o.doors || []) {
    g.add(M(boxAt(x0 - 0.12, 2.6, dz - 2.1, x0 + 0.12, 3.0, dz + 2.1), AM.charcoal()));
    for (const s of [-1, 1]) g.add(M(boxAt(x0 - 0.08, 0, dz + s * 2.05 - 0.05, x0 + 0.08, 2.6, dz + s * 2.05 + 0.05), mu));
    g.add(M(boxAt(x0 - 0.06, 0, dz - 0.03, x0 + 0.06, 2.6, dz + 0.03), mu));
    g.add(M(boxAt(x0 + 0.02, 0, dz - 2.2, x0 + 1.6, 0.012, dz + 2.2), AM.charcoal())); // entrance mat
  }
  // outside: the kerb canopy, kerb, drop-off road, a planted strip and the sky
  const xo = x0 - 0.4;
  g.add(M(boxAt(xo - 14, -0.3, z0 - 20, xo, 0.15, z1 + 20), AM.stoneDark()));
  g.add(M(boxAt(xo - 30, -0.3, z0 - 20, xo - 9, 0.0, z1 + 20), AM.road()));
  g.add(M(boxAt(xo - 12, ch - 1.0, z0 - 20, xo, ch - 0.4, z1 + 20), AM.ceilingDeck()));
  for (let z = z0 + 6; z < z1; z += 12) g.add(M(new THREE.CylinderGeometry(0.4, 0.4, ch - 1.0, 16).translate(xo - 11, (ch - 1.0) / 2, z), AM.column()));
  g.add(M(new THREE.PlaneGeometry(400, 60).rotateY(PI / 2).translate(xo - 70, 18, (z0 + z1) / 2), AM.outside()));
  return g;
}

export function column(o = {}) {
  const g = G(), r = o.r ?? 0.55, h = o.h ?? 13;
  g.add(M(new THREE.CylinderGeometry(r, r, h, 28).translate(0, h / 2, 0), AM.column(), 0, 0, 0, true));
  g.add(M(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.12, 28).translate(0, 0.06, 0), AM.steel()));
  contact(g, 0, 0, r * 2.4, r * 2.4);
  g.userData.keep = r + 0.3; return g;
}

// ---- the check-in island ----
// A row of n counters along x at pitch p, the passenger side at +z (local), the island spine behind. Each
// counter: a desk with a timber top and a charcoal front; between desks a low weigh plate and feed belt
// running back to the collector belt in the spine; an overhead number panel on a fascia. Counters with index
// >= n - closed are shut: a roller blind over the desk, a dark number panel, a stanchion belt across the belt.
export function checkinIsland(o = {}) {
  const g = G(), n = o.n ?? COUNTERS, p = o.pitch ?? 2.1, closed = o.closed ?? n / 2, L = n * p;
  const st = AM.steel();
  // the spine: collector belt trough, a tall clad wall with a timber band and the bulkhead for the numbers
  g.add(M(boxAt(-0.4, 0, -3.4, L + 0.4, 0.7, -2.2), AM.charcoal(), 0, 0, 0, true));
  g.add(M(boxAt(-0.4, 0.7, -3.3, L + 0.4, 0.74, -2.3), AM.rubber()));
  g.add(M(boxAt(-0.4, 0, -3.8, L + 0.4, 3.6, -3.4), AM.islandWall(), 0, 0, 0, true));
  g.add(T(boxAt(-0.4, 3.6, -3.8, L + 0.4, 4.4, -3.4), AM.timber()));
  g.add(M(boxAt(-0.4, 3.0, -3.4, L + 0.4, 3.6, 0.3), AM.charcoal(), 0, 0, 0, true)); // bulkhead over the desks
  g.add(M(boxAt(-0.4, 2.98, -3.4, L + 0.4, 3.0, 0.3), AM.downlight()));
  // the island ends: timber-clad returns
  for (const x of [-0.4, L + 0.4]) g.add(T(boxAt(x - 0.15, 0, -3.8, x + 0.15, 4.4, 0.3), AM.timber(), 0, 0, 0, true));
  const num = AM.numbers();
  for (let i = 0; i < n; i++) {
    const xc = i * p + p / 2, shut = i >= n - closed;
    // desk (1.25 wide): charcoal front panel, timber top, agent's low screen behind
    const dx0 = xc - 0.2 - 0.62, dx1 = xc - 0.2 + 0.62;
    g.add(M(boxAt(dx0, 0, -0.75, dx1, 1.05, 0), AM.charcoal(), 0, 0, 0, true));
    g.add(T(boxAt(dx0 - 0.02, 1.05, -0.78, dx1 + 0.02, 1.1, 0.04), AM.timber()));
    g.add(M(boxAt(dx0, 0.0, -0.01, dx1, 0.1, 0.01), st));
    if (!shut) g.add(M(boxAt(dx0 + 0.25, 1.1, -0.6, dx0 + 0.75, 1.45, -0.56), AM.screen()));
    // roller blind down over a shut desk: a box at the bulkhead, the blind to the desk top
    if (shut) { g.add(T(boxAt(dx0, 1.1, -0.05, dx1, 3.0, 0.0), AM.shutter())); g.add(M(boxAt(dx0, 1.1, -0.06, dx1, 1.16, 0.01), st)); }
    // weigh plate and feed belt between this desk and the next
    const bx0 = dx1 + 0.04, bx1 = xc + p - 0.2 - 0.62 - 0.04;
    {
      g.add(M(boxAt(bx0, 0, -2.2, bx1, 0.34, 0.25), AM.charcoal()));
      g.add(M(boxAt(bx0 + 0.04, 0.34, -0.2, bx1 - 0.04, 0.36, 0.22), st)); // weigh plate
      g.add(M(boxAt(bx0 + 0.04, 0.34, -2.2, bx1 - 0.04, 0.37, -0.25), AM.rubber()));
      for (const x of [bx0 - 0.01, bx1 + 0.01]) g.add(M(boxAt(x - 0.015, 0.34, -2.2, x + 0.015, 0.5, 0.25), st));
      if (shut) { // stanchion pair with a red belt across the belt mouth
        for (const x of [bx0 + 0.05, bx1 - 0.05]) g.add(M(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8).translate(x, 0.82, 0.42), st));
        g.add(M(boxAt(bx0 + 0.05, 1.18, 0.41, bx1 - 0.05, 1.23, 0.43), AM.red()));
      }
    }
    // overhead number panel on the bulkhead face
    const u0 = i / n, u1 = (i + 1) / n, pl = cellPlane(1.3, 0.65, [u0, 0, u1, 1]); pl.translate(xc, 3.3, 0.31);
    g.add(M(pl, num));
  }
  // contact shadow along the front
  for (let x = 0; x < L; x += 2.1) contact(g, x + 1.05, -0.2, 2.4, 1.6, 1.25);
  g.userData.keepLine = [-0.6, 0.45, L + 0.6, 0.45];
  g.userData.box = [-0.6, -3.9, L + 0.6, 0.5];
  return g;
}

// Hanging row sign: a dark slim box with the row sign on both faces (cell k of the signs atlas)
export function hangingSign(o = {}) {
  const g = G(), w = o.w ?? 4.8, h = w / 4, y = o.y ?? 6.0, k = o.k ?? 0;
  g.add(M(boxAt(-w / 2 - 0.05, y - h / 2 - 0.05, -0.08, w / 2 + 0.05, y + h / 2 + 0.05, 0.08), AM.charcoal()));
  const f = cellPlane(w, h, signCell(k)); g.add(M(f.clone().translate(0, y, 0.081), AM.signs()));
  if (o.both !== false) g.add(M(f.clone().rotateY(PI).translate(0, y, -0.081), AM.signs()));
  for (const s of [-1, 1]) g.add(M(boxAt(s * w * 0.35 - 0.015, y + h / 2, -0.015, s * w * 0.35 + 0.015, o.top ?? 13, 0.015), AM.steel()));
  return g;
}

// Self-service kiosk: a slim white pedestal with a tilted screen, a dark scanner shelf and a printer slot.
export function kiosk() {
  const g = G();
  g.add(M(boxAt(-0.28, 0, -0.25, 0.28, 1.05, 0.12), AM.kiosk(), 0, 0, 0, true));
  const head = G(); head.position.set(0, 1.28, 0.02); head.rotation.x = -0.35;
  head.add(M(boxAt(-0.3, -0.25, -0.08, 0.3, 0.25, 0.0), AM.kiosk(), 0, 0, 0, true), M(boxAt(-0.26, -0.21, 0.0, 0.26, 0.21, 0.01), AM.screen()));
  g.add(head);
  g.add(M(boxAt(-0.24, 0.95, 0.1, 0.24, 0.98, 0.22), AM.charcoal()), M(boxAt(-0.12, 0.8, 0.12, 0.12, 0.84, 0.125), AM.charcoal()));
  g.add(M(boxAt(-0.3, 0, -0.27, 0.3, 0.08, 0.14), AM.charcoal()));
  contact(g, 0, -0.05, 0.8, 0.6);
  g.userData.keep = 0.45; return g;
}

// Self bag-drop unit: a low belt with a weigh plate, a side pillar with a screen and a glass side screen.
export function bagDrop() {
  const g = G();
  g.add(M(boxAt(-0.55, 0, -1.6, 0.55, 0.32, 0.3), AM.charcoal(), 0, 0, 0, true));
  g.add(M(boxAt(-0.5, 0.32, -1.6, 0.5, 0.35, 0.28), AM.rubber()));
  g.add(M(boxAt(-0.5, 0.32, -0.3, 0.5, 0.36, 0.28), AM.steel()));
  g.add(M(boxAt(0.6, 0, -0.2, 0.9, 1.55, 0.15), AM.kiosk(), 0, 0, 0, true));
  g.add(M(boxAt(0.63, 1.1, 0.15, 0.87, 1.45, 0.16), AM.screen()));
  g.add(M(boxAt(-0.6, 0.35, -1.6, -0.58, 1.6, 0.25), AM.glass()));
  g.add(M(boxAt(-0.62, 0.32, -1.6, -0.56, 0.36, 0.25), AM.steel()));
  g.add(M(boxAt(-0.6, 1.6, -1.6, 0.9, 1.9, -1.3), AM.charcoal()));
  contact(g, 0.15, -0.6, 1.6, 2.1, 1.15);
  g.userData.keepLine = [-0.7, -1.6, -0.7, 0.4]; g.userData.keep = 0.8; return g;
}

// Retractable-belt queue barriers: posts along a polyline of [x, z] points (local), belt between them.
export function queueLine(pts, o = {}) {
  const g = G(), st = AM.steel(), tape = AM.tape(), step = o.step ?? 2.2;
  const posts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) posts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  posts.push(pts[pts.length - 1]);
  for (const [x, z] of posts) {
    g.add(M(new THREE.CylinderGeometry(0.03, 0.03, 0.98, 8).translate(x, 0.49, z), st, 0, 0, 0, true));
    g.add(M(new THREE.CylinderGeometry(0.17, 0.18, 0.03, 16).translate(x, 0.015, z), AM.charcoal()));
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const [ax, az] = posts[i], [bx, bz] = posts[i + 1], L = Math.hypot(bx - ax, bz - az);
    const b = new THREE.BoxGeometry(L, 0.05, 0.01).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, 0.9, (az + bz) / 2);
    g.add(M(b, tape));
  }
  if (pts.length === 2) g.userData.keepLine = [...pts[0], ...pts[1]];
  return g;
}

// Baggage trolley: a steel frame, a low deck, a handle; count > 1 nests a row along -x.
export function trolley(o = {}) {
  const g = G(), n = o.count ?? 1, st = AM.steel();
  for (let i = 0; i < n; i++) {
    const x = -i * 0.32;
    g.add(M(boxAt(x - 0.45, 0.16, -0.27, x + 0.45, 0.2, 0.27), st, 0, 0, 0, true)); // deck
    g.add(M(boxAt(x - 0.5, 0.2, -0.28, x - 0.46, 1.0, 0.28), st, 0, 0, 0, true)); // back frame
    g.add(M(boxAt(x - 0.62, 0.95, -0.28, x - 0.56, 1.0, 0.28), AM.charcoal())); // handle
    g.add(M(boxAt(x - 0.6, 0.5, -0.27, x - 0.48, 0.53, 0.27), st));
    g.add(M(boxAt(x + 0.42, 0.2, -0.25, x + 0.46, 0.45, 0.25), st));
    for (const [wx, wz] of [[-0.4, -0.22], [-0.4, 0.22], [0.38, -0.2], [0.38, 0.2]]) g.add(M(boxAt(x + wx - 0.05, 0, wz - 0.02, x + wx + 0.05, 0.12, wz + 0.02), AM.rubber()));
  }
  if (o.load) g.add(...suitcase({ k: o.load, lie: true }).children.map(c => { c.position.x += 0.0; c.position.y += 0.2; return c; }));
  contact(g, -(n - 1) * 0.16, 0, 1.2 + (n - 1) * 0.32, 0.7, 1.2);
  g.userData.keep = 0.6 + (n - 1) * 0.16; return g;
}

// Suitcase: a hard shell with a pull handle; k 1..3 picks the colour; lie puts it flat (on a trolley).
export function suitcase(o = {}) {
  const g = G(), mat = [AM.case1, AM.case2, AM.case3][((o.k ?? 1) - 1) % 3](), w = o.w ?? 0.42, h = o.h ?? 0.66, d = 0.26;
  if (o.lie) { g.add(M(boxAt(-h / 2, 0, -w / 2, h / 2, d, w / 2), mat, 0, 0, 0, true)); return g; }
  g.add(M(boxAt(-w / 2, 0.05, -d / 2, w / 2, 0.05 + h, d / 2), mat, 0, 0, 0, true));
  g.add(M(boxAt(-w / 2 + 0.02, 0.05 + h, -d / 2 + 0.02, w / 2 - 0.02, 0.07 + h, d / 2 - 0.02), AM.charcoal()));
  for (const s of [-1, 1]) g.add(M(boxAt(s * 0.1 - 0.01, 0.07 + h, -d / 2 + 0.02, s * 0.1 + 0.01, 0.35 + h, -d / 2 + 0.04), AM.charcoal()));
  g.add(M(boxAt(-0.12, 0.35 + h, -d / 2 + 0.01, 0.12, 0.38 + h, -d / 2 + 0.05), AM.charcoal()));
  for (const s of [-1, 1]) g.add(M(boxAt(s * (w / 2 - 0.05) - 0.025, 0, -0.05, s * (w / 2 - 0.05) + 0.025, 0.05, 0.05), AM.rubber()));
  contact(g, 0, 0, w + 0.1, d + 0.1, 1.4);
  g.userData.keep = 0.3; return g;
}

// Beam seating: n seats on a steel beam with two legs, padded seat and back, facing +z; back-to-back if o.double.
export function beamSeats(o = {}) {
  const g = G(), n = o.n ?? 5, sw = 0.62, L = n * sw, st = AM.steel(), seats = [];
  for (const side of o.double ? [1, -1] : [1]) {
    const zo = side * 0.32;
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + sw / 2 + i * sw;
      g.add(M(boxAt(x - 0.27, 0.42, zo - 0.25, x + 0.27, 0.48, zo + 0.25).translate(0, 0, 0), AM.seatPad(), 0, 0, 0, true));
      const back = boxAt(x - 0.27, 0.5, -0.04, x + 0.27, 0.95, 0.04); back.rotateX(side * 0.15).translate(0, 0, zo - side * 0.26);
      g.add(M(back, AM.seatPad(), 0, 0, 0, true));
      seats.push({ x, z: zo + side * 0.05, yaw: side > 0 ? 0 : PI, h: 0.46 });
    }
  }
  g.add(M(boxAt(-L / 2, 0.34, -0.06, L / 2, 0.4, 0.06), st, 0, 0, 0, true));
  for (const x of [-L / 2 + 0.4, L / 2 - 0.4]) { g.add(M(boxAt(x - 0.04, 0, -0.05, x + 0.04, 0.36, 0.05), st), M(boxAt(x - 0.04, 0, -0.35, x + 0.04, 0.03, 0.35), st)); }
  contact(g, 0, 0, L, o.double ? 1.3 : 0.7, 1.15);
  g.userData.seats = seats; g.userData.keepLine = [-L / 2, 0, L / 2, 0];
  return g;
}

// Flight information board: a large freestanding double-sided display on two legs (front faces +z).
export function fidsBoard(o = {}) {
  const g = G(), w = o.w ?? 7.2, h = w * 0.75, y0 = o.y0 ?? 2.6;
  g.add(M(boxAt(-w / 2 - 0.15, y0 - 0.15, -0.3, w / 2 + 0.15, y0 + h + 0.15, 0.3), AM.charcoal(), 0, 0, 0, true));
  for (const s of [1, -1]) { const f = new THREE.PlaneGeometry(w, h); if (s < 0) f.rotateY(PI); g.add(M(f.translate(0, y0 + h / 2, s * 0.301), AM.fids())); }
  for (const s of [-1, 1]) g.add(M(boxAt(s * w / 3 - 0.2, 0, -0.2, s * w / 3 + 0.2, y0, 0.2), AM.charcoal(), 0, 0, 0, true));
  // a departure sign header above
  const hs = cellPlane(w * 0.6, w * 0.15, signCell(1));
  for (const s of [1, -1]) { const f = hs.clone(); if (s < 0) f.rotateY(PI); g.add(M(f.translate(0, y0 + h + 0.15 + w * 0.08, s * 0.08), AM.signs())); }
  g.add(M(boxAt(-w * 0.3, y0 + h + 0.15, -0.07, w * 0.3, y0 + h + 0.15 + w * 0.16, 0.07), AM.charcoal()));
  for (const s of [-1, 1]) contact(g, s * w / 3, 0, 0.9, 0.9);
  g.userData.keepLine = [-w / 3, 0, w / 3, 0];
  return g;
}

// Notice stand: a weighted base, a post and a portrait board tilted back, blank (header band and grey
// blocks). userData.board is the board centre. Faces +z.
export function noticeStand() {
  const g = G(), st = AM.steel();
  g.add(M(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 20).translate(0, 0.02, 0), st, 0, 0, 0, true));
  g.add(M(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 10).translate(0, 0.5, 0), st, 0, 0, 0, true));
  const b = G(); b.position.set(0, 1.32, 0.02); b.rotation.x = -0.12;
  b.add(M(boxAt(-0.33, -0.44, -0.02, 0.33, 0.44, 0.0), st, 0, 0, 0, true));
  b.add(M(new THREE.PlaneGeometry(0.6, 0.84), AM.board(), 0, 0, 0.002));
  g.add(b);
  contact(g, 0, 0, 0.6, 0.6);
  g.userData.keep = 0.6; g.userData.board = [0, 1.32, 0.05];
  return g;
}

// Standing sign on a post (cell k): self check-in or bag drop, double-sided.
export function postSign(o = {}) {
  const g = G(), w = 1.6, h = 0.4, k = o.k ?? 2;
  g.add(M(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 10).translate(0, 1.1, 0), AM.steel(), 0, 0, 0, true));
  g.add(M(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 16).translate(0, 0.02, 0), AM.charcoal()));
  g.add(M(boxAt(-w / 2 - 0.03, 2.0, -0.04, w / 2 + 0.03, 2.0 + h + 0.06, 0.04), AM.charcoal()));
  const f = cellPlane(w, h, signCell(k));
  g.add(M(f.clone().translate(0, 2.03 + h / 2, 0.041), AM.signs()), M(f.clone().rotateY(PI).translate(0, 2.03 + h / 2, -0.041), AM.signs()));
  g.userData.keep = 0.35; return g;
}
