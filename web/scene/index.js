// In This Town: the 3D scene. Replays a run log as a crowd of residents at the place the announcement is
// about: each person's disc and pose show their stance, new reactions and the reason themes appear as glass
// overlays (web/scene/bubbles.js), and a rerun shows who moved.
//
// API (ES module):
//   STANCE_COLOURS = { support, neutral, oppose, pending }            hex strings, colour-blind distinguishable
//   createScene(canvas, opts) -> Promise<scene>
//       opts: { place: 'court', maxPeople: 150, quality: 'auto'|'high'|'medium'|'low', overlay: HTMLElement }
//   scene.setCrowd(residents)                 draw everyone un-reacted (grey disc, idle pose)
//   scene.setReaction(resident)               stance, reaction, confused_by -> disc colour and pose change
//   scene.setThemes(themes, themeByResident)  analysis.themes[] and {resident_id: theme_id}; themeByResident is
//                                             optional (falls back to each resident's theme_id)
//   scene.showShift(moves)                    compare.moves[] ({resident_id, before, after, direction}; `id` is
//                                             accepted for resident_id). showShift(null) clears the highlight.
//   scene.setCamera(name)                     'wide' | 'crowd' | 'pair' | 'notice'
//   scene.focus(residentId | null)
//   scene.on('select' | 'ready', fn)          'select' passes a resident id, or null for a click on nothing
//   scene.setTime(seconds), scene.step(dt)    deterministic stepping; the first call switches off the internal
//                                             clock, after which nothing depends on wall-clock time
//   scene.resize(), scene.dispose()
// Additions beyond the agreed API: scene.stats() (draw calls, triangles, render ms, update ms, quality, pixel
// ratio, software renderer), scene.quality, scene.time, scene.advanceClock(seconds) (moves the clock without
// rendering, for scheduling events in a capture). setTime is a seek: it finishes any pending figure builds in
// that frame; step builds a few per frame.
//   scene.setSetting(setting)                 { place, time_of_day, weather, vignette, stake_zones }; any field
//                                             may be missing. Safe before or after setCrowd and to call again.
//       stake_zones: {stake_id: 'at_the_place' | 'lives_beside' | 'passing_through'}. A resident's zone is that
//       of their first true stake (residents carry `stakes: {stake_id: bool}`), at_the_place before
//       lives_beside; none is passing_through. With no stakes at all everyone spreads across the place.
//       Within a zone residents stand in knots of 2 to 5. time_of_day: early_morning | day | evening | night;
//       weather: clear | overcast | rain; vignette: 'ball_game' | 'none'. Places other than the court fall
//       back to the court.
//   Arrivals: setCrowd walks everyone in from an entrance for their zone after a seeded delay (up to 14 s);
//       a reaction that arrives before its resident does shows once they have arrived.
//   Motion: moving residents walk with a stride-locked cycle; standing residents near the camera have idle
//       life; the residents quoted in shown bubbles, and the focused resident, gesture while speaking.
//   Free camera: a fly camera. W/S (or up/down arrows) fly along the view direction, A/D (left/right arrows)
//       strafe, E or Space rise, Q sinks, Shift (or Ctrl where the browser allows) triples the speed. Left drag
//       (one finger) looks around in place; right or middle drag (two fingers) pans in the screen plane; the
//       wheel or a pinch changes the field of view (about 18 to 85 mm) and nothing else. Flying never changes
//       the lens or the depth-of-field setting. Any input takes over from the current shot without a jump;
//       setCamera(name) and focus(id) ease back to a preset. scene.freeCamera (bool), scene.setView([x, y, z],
//       [lookX, lookY, lookZ]) places the free camera directly, scene.view ({pos, dir, fov, dof}) reads it.
//   scene.on('hover', fn)                     a resident id under the pointer, or null; a reacted resident
//                                             also shows their reaction in a callout above their head.
//   Overlays: while reactions stream, a new reaction shows over its resident for 2.5 s (first 90 characters, at
//       most three, nearest first). setThemes replaces those with one caption per theme (at most 6, fewer on a
//       narrow or portrait canvas). Positions ease by scene time and keep their side, so turning the camera
//       never makes them jump. opts.bubbleStyle 'C' (default, captions over each group), 'A' (callouts with a
//       leader to the quoted resident), 'B' (stance pins over heads and a theme rail at the left edge).
//   Grouping: scene.setGrouping('stake' | 'reason'). 'stake' (default) keeps people where the change touches
//       them; setThemes moves nobody, it only makes 'reason' available and emits 'groupingavailable'
//       ({themes}). Switching to 'reason' is staged by scene time: captions appear at each group's spot with a
//       count of 0, groups walk over in waves (largest first) while their counts tick up, then the quotes fade
//       in. Switching back runs in reverse. Up to 60 residents gather at the place itself, more use the whole
//       place. scene.on('grouping', fn) gets {mode, phase, progress}; phases 'announce' | 'gather' | 'quotes' |
//       'grouped' going in, 'release' | 'disperse' | 'idle' coming back. scene.grouping is {mode, phase,
//       available}. With prefers-reduced-motion people move to their places at once.
//   scene.controlsHint                        one-line controls hint (STRINGS.controlsHint).
//   createScene opts.inset, scene.setInset({right, bottom})   pixels of canvas covered by the page's panel; preset
//                                             shots frame the crowd in the uncovered part (the fly camera keeps
//                                             its own pose and lens) and no overlay is drawn under the panel.
//   createScene opts.animate (default true)   false switches off walk cycles, idle life and gestures.
//   'auto' quality: a hardware GPU starts at high with pixel ratio min(devicePixelRatio, 2) and steps down
//       (pixel ratio first, then effects) only after a sustained slow window once every figure is built; a
//       software renderer starts at medium (over 90 people) or high, at pixel ratio 1.25 or 1.5 at most.
//   Dev helpers: scene.residentIds, scene.residentInfo(id).
// Deviations from the run-log contract: none; `compare.moves` entries carry `resident_id` as documented.
import * as THREE from '../vendor/three/build/three.module.js';
import { makeRenderer, makeScene, makePost } from './lib/stage.js';
import { makeRig, setState, MOTION_NONE } from './lib/rig.js';
import { buildHybrid4, hybridMorph } from './lib/skin.js';
import { detailMap, blob } from './lib/textures.js';
import { rng, hashSeed } from './lib/rng.js';
import { buildPlace } from './places.js';
import { residentSpec, poseFor, STANCE_COLOURS } from './people.js';
import { Bubbles } from './bubbles.js';

export { STANCE_COLOURS };

// User-facing strings shown in the scene overlay.
export const STRINGS = {
  count: n => (n === 1 ? '1 resident' : `${n} residents`),
  controlsHint: 'Drag to look, right-drag to pan, scroll to zoom, W A S D to fly, Q and E for down and up, Shift for speed',
  hoverLabel: { support: 'Supports', neutral: 'Neutral', oppose: 'Opposes' },
};

const QUALITY = {
  high: { level: 'high', dof: true, samples: 4, shadows: true, peopleShadows: true, shadowMap: 2048, pixelRatio: 2, lod: [6.5, 11], idle: 24, buildPerFrame: 16 },
  medium: { level: 'medium', dof: false, samples: 4, shadows: true, peopleShadows: true, shadowMap: 2048, pixelRatio: 2, lod: [5, 9], idle: 10, buildPerFrame: 12 },
  low: { level: 'low', dof: false, samples: 0, shadows: true, peopleShadows: false, shadowMap: 1024, pixelRatio: 1, lod: [3.5, 7], idle: 0, buildPerFrame: 10 },
};
// 'auto' on a hardware GPU starts at the top and steps down this ladder (pixel ratio first, then effects) only
// after frame time stays poor for a sustained window once every figure is built. Software renderers (headless
// tests) start where they always did: medium above 90 people, else high, at the old pixel-ratio caps.
const LADDER = [['high', 2], ['high', 1.5], ['high', 1.25], ['medium', 1.25], ['medium', 1], ['low', 1]];
const SOFTWARE_CAP = { high: 1.5, medium: 1.25, low: 1 };
const isSoftwareGL = gl => {
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name); } catch (err) { return false; }
};

const ease = x => { const t = Math.max(0, Math.min(1, x)); return t * t * t * (t * (6 * t - 15) + 10); };
const lens = mm => 2 * Math.atan(12 / mm) * 180 / Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function discTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0.62)'); gr.addColorStop(0.62, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.82, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.9, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
function ringTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 16; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 14, 0, Math.PI * 2); g.stroke();
  return new THREE.CanvasTexture(c);
}
function confusedTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(250,248,244,0.96)'; g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
  g.lineWidth = 6; g.strokeStyle = '#6a5a9c'; g.stroke();
  g.fillStyle = '#4b3f78'; g.font = '700 78px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function createScene(canvas, opts = {}) {
  const o = { place: 'court', maxPeople: 150, quality: 'auto', animate: true, ...opts };
  const overlayEl = o.overlay || canvas.parentElement || document.body;
  let qName = o.quality in QUALITY ? o.quality : (o.maxPeople > 90 ? 'medium' : 'high');
  let q = { ...QUALITY[qName] };
  q.prCap = q.pixelRatio;
  q.pixelRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
  const renderer = makeRenderer(canvas, q);
  const software = isSoftwareGL(renderer.getContext());
  let rung = -1; // position on LADDER while 'auto' manages a hardware GPU
  if (o.quality === 'auto' && !software) { rung = 0; qName = LADDER[0][0]; q = { ...QUALITY[qName], prCap: LADDER[0][1] }; }
  else if (software) q.prCap = Math.min(q.prCap, SOFTWARE_CAP[qName]);
  q.pixelRatio = Math.min(window.devicePixelRatio || 1, q.prCap);
  renderer.setPixelRatio(q.pixelRatio);
  const size = () => [Math.max(1, canvas.clientWidth || canvas.width), Math.max(1, canvas.clientHeight || canvas.height)];
  let [W, H] = size();
  renderer.setSize(W, H, false);

  const place = buildPlace(o.place);
  const { P, S } = place;
  const st = makeScene(renderer, { ...P.light, shadows: q.shadows, shadowMap: q.shadowMap });
  const { scene } = st;
  const kit = S.merge(); scene.add(kit);
  const detail = detailMap();

  const camera = new THREE.PerspectiveCamera(lens(P.cameras.wide.mm), W / H, 0.3, 900);
  const inset = { right: Math.max(0, Math.min(W * 0.7, +(o.inset && o.inset.right) || 0)), bottom: Math.max(0, Math.min(H * 0.7, +(o.inset && o.inset.bottom) || 0)) };
  if (inset.right || inset.bottom) camera.setViewOffset(W, H, inset.right / 2, inset.bottom / 2, W, H);
  let post = makePost(renderer, scene, camera, q);

  // ---- instanced ground decals: contact blobs, stance discs, shift rings ----
  const maxN = Math.max(8, o.maxPeople + 10);
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blobs = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), maxN);
  const discs = new THREE.InstancedMesh(plane, new THREE.MeshLambertMaterial({ map: discTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), maxN);
  const rings = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), maxN);
  for (const m of [blobs, discs, rings]) { m.count = 0; m.frustumCulled = false; scene.add(m); }
  blobs.renderOrder = 1; discs.renderOrder = 2; rings.renderOrder = 3; discs.receiveShadow = true;
  discs.setColorAt(0, new THREE.Color()); rings.setColorAt(0, new THREE.Color());
  const qMark = new THREE.SpriteMaterial({ map: confusedTexture(), depthWrite: false, sizeAttenuation: true });

  const bubbles = new Bubbles(overlayEl, { style: o.bubbleStyle, safeArea: o.inset || o.safeArea, count: STRINGS.count });

  // ---- state ----
  let people = [], byId = new Map();
  let T = 0, manual = false, seeking = false, disposed = false, raf = 0, lastWall = performance.now();
  const listeners = { select: [], ready: [], hover: [] };
  let ready = false, readyEmitted = false;
  let themesState = null; // {themes, items}
  let themeOfP = p => p.res.theme_id || null;
  let shift = null; // {t0}
  let focusId = null;
  let camName = 'wide';
  const cam = { from: null, to: null, t0: 0, dur: 1.8 };
  let buildsThisFrame = 0, updateMs = 0, frameMs = 0, lastStats = { calls: 0, triangles: 0 }, clashFixes = 0;

  // ---------- layout: zones and knots ----------
  // Position shows a resident's relationship to the change: their zone comes from their first true stake
  // (at_the_place before lives_beside; none is passing_through). Within a zone people stand in knots of 2 to
  // 5 facing each other; residents who share a theme tend to share a knot. Colour and pose show stance.
  const notice = P.notice;
  const ZONE_ORDER = ['at_the_place', 'lives_beside', 'passing_through'];
  let setting = {};
  function zoneOf(p) {
    const sz = (setting && setting.stake_zones) || {}, st = p.res.stakes || {};
    let best = 2;
    for (const k of Object.keys(st)) if (st[k] === true && ZONE_ORDER.includes(sz[k])) best = Math.min(best, ZONE_ORDER.indexOf(sz[k]));
    return ZONE_ORDER[best];
  }
  const rectArea = a => (a.x1 - a.x0) * (a.z1 - a.z0);
  function samplePt(rects, r) {
    const tot = rects.reduce((s, a) => s + rectArea(a), 0);
    let u = r() * tot, a = rects[0];
    for (const b of rects) { if (u < rectArea(b)) { a = b; break; } u -= rectArea(b); }
    return [a.x0 + r() * (a.x1 - a.x0), a.z0 + r() * (a.z1 - a.z0)];
  }
  const surfY = (x, z) => { const s = S.surfaceAt(x, z); return s ? s.y : 0.0; };
  // themeOf: p -> theme id or null. Returns Map id -> slot {kind, x, z, y, yaw, gaze, centre, group, zone}
  function zoneLayout(seedKey, themeOf) {
    const r = rng(hashSeed(seedKey, 'zones'));
    const Z = P.zones, out = new Map();
    const anyStake = people.some(p => zoneOf(p) !== 'passing_through');
    const byZone = new Map();
    for (const p of people) { const z = zoneOf(p); if (!byZone.has(z)) byZone.set(z, []); byZone.get(z).push(p); }
    const centres = [];
    for (const zone of ZONE_ORDER) {
      const members = byZone.get(zone); if (!members) continue;
      const rects = anyStake ? Z[zone].rects : Z.everywhere.rects;
      members.sort((a, b) => String(themeOf(a) || '~').localeCompare(String(themeOf(b) || '~')) || hashSeed(a.id, 'knot') - hashSeed(b.id, 'knot'));
      // knots: 2 to 5, a theme change closes a knot of two or more
      const knots = []; let cur = [], target = 2 + Math.floor(r() * 4);
      for (const m of members) {
        if (cur.length >= target || (cur.length >= 2 && themeOf(m) !== themeOf(cur[0]))) { knots.push(cur); cur = []; target = 2 + Math.floor(r() * 4); }
        cur.push(m);
      }
      if (cur.length) { if (cur.length === 1 && knots.length && knots[knots.length - 1].length < 5) knots[knots.length - 1].push(cur[0]); else knots.push(cur); }
      const area = rects.reduce((s, a) => s + rectArea(a), 0);
      const spacing = Math.max(1.9, Math.min(4.2, Math.sqrt(area / Math.max(1, knots.length)) * 0.9));
      knots.forEach((knot, ki) => {
        const n = knot.length, rad = n === 1 ? 0 : n === 2 ? 0.5 : 0.42 + 0.12 * n;
        // centre: the first sample far enough from other knots, relaxing the spacing as tries run out
        let c = null, bestD = -1, bestC = null;
        for (let i = 0; i < 260 && !c; i++) {
          const [x, z] = samplePt(rects, r);
          if (!S.free(x, z, rad + 0.5) || Math.hypot(x - notice.x, z - notice.z) < 1.4 + rad) continue;
          const d = centres.reduce((m, q) => Math.min(m, Math.hypot(q[0] - x, q[1] - z) - q[2]), Infinity) - rad;
          if (d >= spacing * (1 - i / 300) - 1.2) c = [x, z];
          else if (d > bestD) { bestD = d; bestC = [x, z]; }
        }
        c = c || bestC || samplePt(rects, r);
        centres.push([c[0], c[1], rad]);
        const a0 = r() * Math.PI * 2, isNotice = zone === 'passing_through' && Math.hypot(c[0] - notice.x, c[1] - notice.z) < 5;
        knot.forEach((p, i) => {
          const ang = a0 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5, rr = rad * (0.9 + r() * 0.2);
          const x = c[0] + Math.cos(ang) * rr * 1.1, z = c[1] + Math.sin(ang) * rr * 0.9;
          // face the knot's centre (a lone resident faces the notice board)
          let fx = c[0] - x, fz = c[1] - z;
          if (n === 1 || isNotice) { const nx = notice.x - x, nz = notice.z - z, nl = Math.hypot(nx, nz) || 1; const k = n === 1 ? 1 : 0.4; fx = fx * (1 - k) + nx / nl * k; fz = fz * (1 - k) + nz / nl * k; }
          const yaw = Math.atan2(fx, fz);
          const gaze = n === 1 ? [notice.x, notice.y, notice.z] : [c[0] + (r() - 0.5) * 0.4, 1.5 + surfY(c[0], c[1]), c[1] + (r() - 0.5) * 0.4];
          out.set(p.id, { kind: 'stand', x, z, y: surfY(x, z), yaw, gaze, centre: { x: c[0], z: c[1] }, group: zone + ':' + ki, zone });
        });
      });
    }
    return out;
  }
  // entry path for an arrival: from the block, along the footpath, or through the railing gap onto the court
  function entryPath(sl, r) {
    const Z = P.zones;
    const zone = sl.z < Z.at_the_place.rects[0].z1 + 0.5 ? 'at_the_place' : sl.z > Z.lives_beside.rects[0].z0 - 0.5 ? 'lives_beside' : 'passing_through';
    const side = sl.x + (r() - 0.5) * 6 < 0 ? -1 : 1;
    if (zone === 'at_the_place') { const g = Z.at_the_place.gate; return [[side * (5 + r() * 7), 1.0 + r() * 2.2], [g[0] + side * r() * 0.6, g[1]], [g[0] + side * r() * 0.6, g[2]], [sl.x, sl.z]]; }
    if (zone === 'lives_beside') return [[sl.x + (r() - 0.5) * 5, Z.lives_beside.from], [sl.x, sl.z]];
    return [[side * Z.passing_through.fromX, 0.6 + r() * 2.8], [sl.x, sl.z]];
  }

  let applyLook = () => {};

  // ---------- people ----------
  function makePerson(res, idx) {
    const spec = residentSpec(res);
    const rig = makeRig(spec); scene.add(rig.root);
    const p = { id: res.id, res, spec, rig, idx, variant: hashSeed(res.id, 'variant') % 997, stance: 'pending', confused: false,
      slot: null, from: null, moveT0: -1, moveDur: 2.4, disc: { from: STANCE_COLOURS.pending, to: STANCE_COLOURS.pending, t0: -9, dur: 0.7 },
      poseT0: -9, snap: null, dirty: true, kind: null, dim: 0, ring: 0, mark: null, built: false,
      mo: { ...MOTION_NONE }, mv: null, talking: false, animQ: -1, appearT: -1e9 };
    return p;
  }
  // Reaching poses must not put a hand into a neighbour: test hand and forearm points of each posed person
  // against the torso axis of everyone within 1.6 m (and theirs against this torso). The person whose hand
  // intrudes switches to the compact pose of the same stance.
  const HAND_BONES = ['handP', 'handN', 'foreP', 'foreN', 'fP1b', 'fN1b'];
  function segDist(pt, a, b) { const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, pt.clone().sub(a).dot(ab) / ab.lengthSq())); return pt.distanceTo(a.addScaledVector(ab, t)); }
  function torso(p) { const B = p.rig.bones; return [B.hips.getWorldPosition(V3()), B.neck.getWorldPosition(V3()), 0.17 * p.rig.dims.bw * p.rig.dims.k + 0.03]; }
  function intrudes(p, q) {
    const [a, b, r] = torso(q);
    return HAND_BONES.some(n => { const h = p.rig.bones[n].getWorldPosition(V3()); return segDist(h, a.clone(), b) < r; });
  }
  function resolveClashes(list) {
    let fixed = 0;
    for (const p of list) {
      if (!p.built || !p.slot) continue;
      for (const q of people) {
        if (q === p || !q.built || !q.slot || q.rig.root.position.distanceTo(p.rig.root.position) > 1.6) continue;
        for (const [x, y] of [[p, q], [q, p]]) {
          if (x.compact || x.slot.kind !== 'stand' || !intrudes(x, y)) continue;
          x.compact = true; x.state = stateFor(x); setState(x.rig, x.state, T); fixed++;
        }
      }
    }
    return fixed;
  }
  function countClashes() {
    let n = 0;
    for (const p of people) for (const q of people) if (p !== q && p.built && q.built && p.rig.root.visible && q.rig.root.visible && p.rig.root.position.distanceTo(q.rig.root.position) < 1.6 && intrudes(p, q)) n++;
    return n;
  }
  function stateFor(p) {
    const sl = p.slot, { pose, expression } = poseFor(sl.kind, p.stance, p.confused, p.variant, p.compact);
    const talk = p.talking && sl.kind === 'stand' && !p.compact && p.stance !== 'pending';
    const s = { pose: talk ? TALK_POSE[p.stance] : pose, expression, gaze: pose === 'phone' || pose === 'sitPhone' ? null : sl.gaze, seat: sl.kind === 'seat' ? sl.seat : undefined, railH: sl.kind === 'lean' ? sl.rail : undefined, railD: sl.kind === 'lean' ? sl.railD : undefined, hands: undefined };
    return s;
  }
  const TALK_POSE = { support: 'talkSupport', neutral: 'talkNeutral', oppose: 'talkOppose' };
  function snapshot(rig) { return rig.list.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]); }
  function applyPose(p, animate) {
    if (animate && p.built) { p.snap = snapshot(p.rig); p.poseT0 = T; }
    p.compact = false; p.state = stateFor(p); p.dirty = true; p.check = true;
  }
  // Grouping by reason: one cluster per theme across the whole place, largest theme first, each cluster made
  // of knots of 2 to 5 packed as close to the theme's centre as the free ground allows. Residents with no
  // theme form a last cluster. Returns {slots: Map id -> slot, groups: [{key, centre, ids}]}.
  function reasonLayout(seedKey, themeOf, keys) {
    const r = rng(hashSeed(seedKey, 'reason'));
    // a small crowd gathers at the place itself (the court, the platform), a large one across the whole place
    const rects = people.length <= 60 && P.zones.at_the_place ? P.zones.at_the_place.rects : P.zones.everywhere.rects, out = new Map();
    const by = new Map();
    for (const p of people) { const k = themeOf(p) || '~'; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    const order = [...keys.filter(k => by.has(k)), ...[...by.keys()].filter(k => !keys.includes(k))];
    const tcs = [], kcs = [], groups = [];
    for (const key of order) {
      const members = by.get(key).sort((a, b) => hashSeed(a.id, 'knot') - hashSeed(b.id, 'knot'));
      const R = 0.9 * Math.sqrt(members.length) + 0.8;
      // theme centre: the sample furthest from the clusters already placed
      let c = null, bestD = -Infinity;
      for (let i = 0; i < 200; i++) {
        const [x, z] = samplePt(rects, r); if (!S.free(x, z, 0.6)) continue;
        const d = tcs.reduce((m, q) => Math.min(m, Math.hypot(q[0] - x, q[1] - z) - q[2]), 40) - R;
        if (d > bestD) { bestD = d; c = [x, z]; }
      }
      c = c || samplePt(rects, r); tcs.push([c[0], c[1], R]);
      const knots = []; let cur = [], target = 2 + Math.floor(r() * 4);
      for (const m of members) { if (cur.length >= target) { knots.push(cur); cur = []; target = 2 + Math.floor(r() * 4); } cur.push(m); }
      if (cur.length) { if (cur.length === 1 && knots.length && knots[knots.length - 1].length < 5) knots[knots.length - 1].push(cur[0]); else knots.push(cur); }
      const ids = [];
      knots.forEach((knot, ki) => {
        const n = knot.length, rad = n === 1 ? 0 : n === 2 ? 0.5 : 0.42 + 0.12 * n;
        // knot centre: the free sample nearest the theme centre that keeps clear of other knots
        let kc = null, kd = Infinity, fb = null, fbd = -Infinity;
        for (let i = 0; i < 320; i++) {
          const [x, z] = samplePt(rects, r);
          if (!S.free(x, z, rad + 0.45) || Math.hypot(x - notice.x, z - notice.z) < 1.4 + rad) continue;
          const clear = kcs.reduce((m, q) => Math.min(m, Math.hypot(q[0] - x, q[1] - z) - q[2]), Infinity) - rad;
          const d = Math.hypot(x - c[0], z - c[1]);
          if (clear >= 1.15 && d < kd) { kd = d; kc = [x, z]; }
          if (clear > fbd) { fbd = clear; fb = [x, z]; }
        }
        kc = kc || fb || samplePt(rects, r); kcs.push([kc[0], kc[1], rad]);
        const a0 = r() * Math.PI * 2;
        knot.forEach((p, i) => {
          const ang = a0 + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.5, rr = rad * (0.9 + r() * 0.2);
          const x = kc[0] + Math.cos(ang) * rr * 1.1, z = kc[1] + Math.sin(ang) * rr * 0.9;
          let fx = kc[0] - x, fz = kc[1] - z;
          if (n === 1) { fx = c[0] - x; fz = c[1] - z; }
          const gaze = [kc[0] + (r() - 0.5) * 0.4, 1.5 + surfY(kc[0], kc[1]), kc[1] + (r() - 0.5) * 0.4];
          out.set(p.id, { kind: 'stand', x, z, y: surfY(x, z), yaw: Math.atan2(fx, fz), gaze, centre: { x: kc[0], z: kc[1] }, group: 'reason:' + key + ':' + ki, zone: zoneOf(p), theme: key });
          ids.push(p.id);
        });
      });
      groups.push({ key, ids });
    }
    // each group's caption point: the mean of its knot centres, so it sits over the cluster as people arrive
    for (const g of groups) { let x = 0, z = 0; for (const id of g.ids) { const s = out.get(id); x += s.centre.x; z += s.centre.z; } g.centre = { x: x / g.ids.length, z: z / g.ids.length }; }
    return { slots: out, groups };
  }

  function assignSlots(map, animate, stagger = 0) {
    let i = 0;
    for (const p of people) {
      const sl = map.get(p.id); if (!sl) continue;
      const old = p.slot;
      p.slot = sl;
      if (animate && old) {
        const moved = Math.hypot(old.x - sl.x, old.z - sl.z) > 0.05;
        if (moved) { p.from = { x: p.rig.root.position.x, z: p.rig.root.position.z, y: p.rig.root.position.y, yaw: p.rig.root.rotation.y }; p.moveT0 = T + (stagger ? (hashSeed(p.id, 'st') % 1000) / 1000 * stagger : 0); planMove(p, sl); }
      } else { p.from = null; p.moveT0 = -1; placeRoot(p, sl.x, sl.y, sl.z, sl.yaw); }
      applyPose(p, animate && old && old.kind === sl.kind);
      i++;
    }
  }
  // A move is a straight walk: turn towards the heading while speeding up (linear ramp over ta), cruise at v,
  // slow down over td, then turn to the slot's facing. Distance covered s(t) is closed-form, and the walk
  // phase is 2*PI*s/stride, so the feet are stride-locked to the ground.
  const WALK_V = 1.35, WALK_MAX_DUR = 9, ARRIVE_MAX_DUR = 16;
  // pts: optional waypoints [[x, z], ...] between p.from and the slot
  function planMove(p, sl, pts = null, maxDur = WALK_MAX_DUR) {
    const f = p.from, P2 = [[f.x, f.z], ...(pts || []), [sl.x, sl.z]], cum = [0];
    for (let i = 1; i < P2.length; i++) cum.push(cum[i - 1] + Math.hypot(P2[i][0] - P2[i - 1][0], P2[i][1] - P2[i - 1][1]));
    const L = cum[cum.length - 1];
    const short = L < 0.45, ta = short ? 0.35 : 0.5, td = short ? 0.35 : 0.6;
    let dur = Math.max(short ? 0.7 : 1.2, L / WALK_V + (ta + td) / 2);
    dur = Math.min(dur, maxDur);
    const v = L / (dur - (ta + td) / 2), kh = p.rig.dims.k;
    p.mv = { pts: P2, cum, L, ta, td, dur, v, short, stride: Math.max(1.05, Math.min(1.75, 1.3 + 0.28 * (v - 1.35))) * kh };
    p.mv.heading = headingAt(p.mv, 0.2);
    p.moveDur = dur;
  }
  const _at = [0, 0];
  function pointAt(mv, s) {
    const { pts, cum } = mv; let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const seg = cum[i] - cum[i - 1] || 1, k = Math.max(0, Math.min(1, (s - cum[i - 1]) / seg));
    _at[0] = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k; _at[1] = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k;
    return _at;
  }
  function headingAt(mv, s) {
    const { pts, cum } = mv; let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    return Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  function distAt(mv, tau) {
    const { ta, td, dur, v, L } = mv;
    if (tau <= 0) return 0;
    if (tau >= dur) return L;
    if (tau < ta) return v * tau * tau / (2 * ta);
    if (tau > dur - td) { const r = dur - tau; return L - v * r * r / (2 * td); }
    return v * (tau - ta / 2);
  }
  function speedAt(mv, tau) {
    const { ta, td, dur, v } = mv;
    if (tau <= 0 || tau >= dur) return 0;
    return v * Math.min(1, tau / ta, (dur - tau) / td);
  }
  const walkW = (mv, sp) => smooth01(0, 0.8, sp) * (mv.short ? 0.6 : 1);
  const angLerp = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * k; };
  const smooth01 = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  // root placement and walk weight/phase for a moving person at time T; returns false once the move is over
  function stepMove(p) {
    const mv = p.mv, f = p.from, sl = p.slot, tau = T - p.moveT0;
    if (tau >= mv.dur + 0.4) { placeRoot(p, sl.x, sl.y, sl.z, sl.yaw); p.mo.walk = 0; return false; }
    const s = distAt(mv, tau), k = mv.L ? s / mv.L : 1;
    let yaw;
    if (mv.short) yaw = angLerp(f.yaw, sl.yaw, smooth01(0, mv.dur + 0.4, tau));
    else {
      // heading eased round waypoints: the mean of the headings just behind and just ahead
      const hd = angLerp(headingAt(mv, Math.max(0, s - 0.35)), headingAt(mv, Math.min(mv.L, s + 0.35)), 0.5);
      yaw = angLerp(angLerp(f.yaw, hd, smooth01(0, mv.ta + 0.25, tau)), sl.yaw, smooth01(mv.dur - mv.td, mv.dur + 0.4, tau));
    }
    const pt = pointAt(mv, s);
    placeRoot(p, pt[0], f.y + (sl.y - f.y) * k, pt[1], yaw);
    const sp = speedAt(mv, tau);
    p.mo.walk = walkW(mv, sp);
    p.mo.phase = 2 * Math.PI * s / mv.stride;
    p.mo.stride = mv.stride;
    return true;
  }
  // Arrivals: each resident walks in from an entrance for their zone after a seeded delay, so the place fills
  // over the first seconds. Before their walk starts they are hidden.
  function arrive() {
    const spread = Math.min(14, 3 + people.length * 0.08);
    for (const p of people) {
      const sl = p.slot; if (!sl) continue;
      const r = rng(hashSeed(p.id, 'arrive')), path = entryPath(sl, r);
      const st = path[0], nx = (path[1] || [sl.x, sl.z]);
      p.from = { x: st[0], z: st[1], y: surfY(st[0], st[1]), yaw: Math.atan2(nx[0] - st[0], nx[1] - st[1]) };
      p.moveT0 = T + 0.2 + (hashSeed(p.id, 'arriveT') % 1000) / 1000 * spread;
      planMove(p, sl, path.slice(1, -1), ARRIVE_MAX_DUR);
      p.appearT = p.moveT0;
      placeRoot(p, st[0], p.from.y, st[1], p.from.yaw);
      p.rig.root.visible = T >= p.appearT;
    }
  }
  function placeRoot(p, x, y, z, yaw) { const r = p.rig.root; r.position.set(x, y, z); r.rotation.y = yaw; p.spec.place.x = x; p.spec.place.z = z; p.spec.place.yaw = yaw; }

  function clearPeople() {
    for (const p of people) { scene.remove(p.rig.root); if (p.rig.skinMesh) p.rig.skinMesh.geometry.dispose(); if (p.mark) scene.remove(p.mark); }
    people = []; byId = new Map();
  }

  function lodKind(d) { return d > q.lod[1] ? 'hfar' : d > q.lod[0] ? 'hmid' : 'h'; }
  const _v = V3();
  function personDist(p) { return camera.position.distanceTo(_v.set(p.rig.root.position.x, p.rig.root.position.y + 1.4, p.rig.root.position.z)); }

  // ---------- per-frame update ----------
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V3(), _s = V3(), _c = new THREE.Color(), _c2 = new THREE.Color();
  const grey = new THREE.Color('#8f8d88');
  const talkers = new Set();
  function update() {
    const u0 = performance.now();
    // camera: the free camera while the visitor is in control, else the preset shot
    if (fc.on) updateFree();
    else if (cam.to) {
      const k = ease((T - cam.t0) / cam.dur);
      camera.position.lerpVectors(cam.from.pos, cam.to.pos, k);
      const look = cam.from.look.clone().lerp(cam.to.look, k);
      camera.fov = cam.from.fov + (cam.to.fov - cam.from.fov) * k; camera.updateProjectionMatrix();
      camera.lookAt(look); cam.look = look;
      const dofTo = cam.to.dof, dofFrom = cam.from.dof || dofTo;
      post.setFocus(camera.position.distanceTo(look), { range: dofFrom.range + (dofTo.range - dofFrom.range) * k, farK: dofFrom.farK + (dofTo.farK - dofFrom.farK) * k, nearK: 0.15, maxR: 4 });
      if (k >= 1) { cam.from = { ...cam.to }; }
    }
    // skins: build or rebuild to the right level of detail, nearest first, a budget per frame
    const order = people.map(p => [p, personDist(p)]).sort((a, b) => a[1] - b[1]);
    let budget = seeking ? Infinity : q.buildPerFrame;
    buildsThisFrame = 0;
    for (const [p, d] of order) {
      const kind = lodKind(d);
      if (p.rig.skinKind !== kind && budget > 0) {
        buildHybrid4(kind, p.rig, detail); budget--; buildsThisFrame++;
        const m = p.rig.skinMesh; m.castShadow = q.peopleShadows; m.frustumCulled = true; m.boundingSphere = new THREE.Sphere(V3(0, 0.9, 0), 1.3);
        if (!p.built) { p.built = true; p.dirty = true; }
      }
      if (p.built && Math.abs((p.morphD || 0) - d) > 0.4) { hybridMorph(p.rig, d); p.morphD = d; }
    }
    // speakers: the residents quoted in the shown theme bubbles, and the focused resident
    talkers.clear();
    if (focusId) talkers.add(focusId);
    else for (const id of bubbles.speakers()) talkers.add(id);
    for (const p of people) {
      const tk = talkers.has(p.id) && p.stance !== 'pending';
      if (tk !== p.talking && p.slot) { p.talking = tk; applyPose(p, true); }
    }
    // poses and moves
    const idleSet = new Set(order.slice(0, q.idle).filter(([, d]) => d < 9).map(([p]) => p));
    for (const p of people) {
      if (!p.slot) continue;
      const sl = p.slot;
      let moving = false;
      const vis = T >= p.appearT;
      if (p.rig.root.visible !== vis) p.rig.root.visible = vis;
      if (p.from && p.moveT0 >= 0) {
        moving = stepMove(p);
        if (!moving) { p.from = null; p.moveT0 = -1; p.mv = null; }
        p.dirty = true;
      }
      if (!p.built) continue;
      if (!vis) { p.dirty = true; continue; } // not arrived yet: pose them when they appear
      const blending = T - p.poseT0 < 0.5 && p.snap;
      const near = idleSet.has(p);
      // talking and idle life only when standing still near the camera; the low tier has neither
      const life = o.animate && q.level !== 'low';
      p.mo.idle = near && life && sl.kind === 'stand' ? 1 : 0;
      p.mo.talk = p.talking && life ? 1 : 0;
      if (!o.animate) p.mo.walk = 0;
      // far walkers pose at 10 Hz and every walker on the low tier at 15 Hz: the pose is that of the start
      // of the time quantum, so it stays a pure function of scene time
      let tq = T;
      if (moving && o.animate && (q.level === 'low' || p.rig.skinKind === 'hfar') && !blending && !p.check) {
        const hz = q.level === 'low' ? 15 : 10, qn = Math.floor(T * hz);
        if (qn === p.animQ) { p.dirty = false; continue; }
        p.animQ = qn; tq = qn / hz;
        const tau = Math.max(0, tq - p.moveT0);
        p.mo.phase = 2 * Math.PI * distAt(p.mv, tau) / p.mv.stride;
        p.mo.walk = walkW(p.mv, speedAt(p.mv, tau));
      } else p.animQ = -1;
      if (p.dirty || blending || near || p.talking) {
        if (!moving) p.mo.walk = 0;
        setState(p.rig, p.state, tq, p.mo);
        if (p.check && !p.from) { p.check = false; clashFixes += resolveClashes([p]); }
        if (blending) {
          const k = ease((T - p.poseT0) / 0.5), L = p.rig.list;
          for (let i = 0; i < L.length; i++) { const b = L[i]; if (b.name === 'prop') continue; const [sp, sq, ss] = p.snap[i]; b.position.lerpVectors(sp, b.position.clone(), k); b.quaternion.slerpQuaternions(sq, b.quaternion.clone(), k); b.scale.lerpVectors(ss, b.scale.clone(), k); }
          p.rig.root.updateMatrixWorld(true);
        }
        p.dirty = false;
      }
    }
    updateVignette();
    // ground decals and markers
    let n = 0, nr = 0;
    const focusP = focusId ? byId.get(focusId) : null;
    for (const p of people) {
      if (!p.slot || T < p.appearT) continue;
      const rp = p.rig.root.position;
      const sit = p.slot.kind === 'seat';
      _m4.compose(_p.set(rp.x, rp.y + 0.006, rp.z + (sit ? 0.15 : 0)), _q.identity(), _s.set(0.85, 1, 0.85)); blobs.setMatrixAt(n, _m4);
      // disc colour: animated between stances; dimmed when the shift shows the unchanged, or another person is in focus
      const dk = ease((T - p.disc.t0) / p.disc.dur);
      _c.set(p.disc.from).lerp(_c2.set(p.disc.to), dk);
      let dim = p.dim; if (focusP && focusP !== p) dim = Math.max(dim, 0.55);
      if (dim) _c.lerp(grey, dim * 0.5).multiplyScalar(1 - dim * 0.15);
      const pulse = T - p.disc.t0 < p.disc.dur + 0.4 && T >= p.disc.t0 ? Math.sin(Math.min(1, (T - p.disc.t0) / (p.disc.dur + 0.4)) * Math.PI) * 0.18 : 0;
      const r = (sit ? 0.55 : 0.5) * (1 + pulse);
      _m4.compose(_p.set(rp.x, rp.y + 0.004, rp.z + (sit ? 0.12 : 0)), _q, _s.set(r * 2, 1, r * 2)); discs.setMatrixAt(n, _m4); discs.setColorAt(n, _c.multiplyScalar(1.12));
      n++;
      if (p.ring) {
        const pr = 1.25 + 0.12 * Math.sin((T - (shift ? shift.t0 : 0)) * 3.2);
        _m4.compose(_p.set(rp.x, rp.y + 0.008, rp.z), _q, _s.set(pr, 1, pr)); rings.setMatrixAt(nr, _m4);
        rings.setColorAt(nr, _c.set(STANCE_COLOURS[p.stance] || '#ffffff').lerp(_c2.set('#ffffff'), 0.35).multiplyScalar(Math.min(1, Math.max(0, (T - p.disc.t0) / 0.5)) * 1.1)); nr++;
      } else if (p.reactT0 != null && T >= p.reactT0 && T < p.reactT0 + 0.9) {
        // the moment a reaction arrives: one stance-coloured ring spreads out from under the resident
        const k = (T - p.reactT0) / 0.9, pr = 1.0 + 1.6 * ease(k);
        _m4.compose(_p.set(rp.x, rp.y + 0.008, rp.z), _q, _s.set(pr, 1, pr)); rings.setMatrixAt(nr, _m4);
        rings.setColorAt(nr, _c.set(STANCE_COLOURS[p.stance] || '#ffffff').lerp(_c2.set('#ffffff'), 0.2 + 0.5 * k)); nr++;
      }
      if (p.mark) { const h = p.rig.bones.head.getWorldPosition(_p); p.mark.position.set(h.x, h.y + 0.42 * p.rig.bones.head.scale.x, h.z); }
    }
    blobs.count = discs.count = n; rings.count = nr;
    blobs.instanceMatrix.needsUpdate = discs.instanceMatrix.needsUpdate = rings.instanceMatrix.needsUpdate = true;
    if (discs.instanceColor) discs.instanceColor.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
    updateMs = updateMs * 0.8 + (performance.now() - u0) * 0.2;
  }

  // ---------- bubbles ----------
  const _hp = V3();
  function project(v) { _hp.copy(v).project(camera); return [(_hp.x * 0.5 + 0.5) * W, (-_hp.y * 0.5 + 0.5) * H, _hp.z < 1 && Math.abs(_hp.x) < 1.05 && Math.abs(_hp.y) < 1.05]; }
  function headTop(p) { return p.rig.bones.head.localToWorld(V3(0, 0.3, 0)); }
  // ---------- grouping: by stake (where the change touches them) or by reason (their theme) ----------
  // A switch is staged by scene time: the captions appear at their destinations with a count of zero, people
  // walk over in waves by group (largest first) while each count ticks up, then the quotes fade in. Switching
  // back runs the other way: quotes go, groups leave smallest first and the counts tick down, captions go.
  const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const GROUP = { announce: 0.6, wave: 0.45, jitter: 0.35, walkMax: 4.5, quotes: 0.4 };
  const sat = v => Math.max(0, Math.min(1, v));
  const grp = { mode: 'stake', phase: 'idle', t0: 0, tEnd: 0, layout: null, stakeSlots: null, waves: [], lastKey: '' };
  function reasonGroups() {
    if (!grp.layout) grp.layout = reasonLayout('reason:' + themesState.themes.map(t => t.id).join(','), themeOfP, themesState.items.map(it => it.key));
    return grp.layout;
  }
  function startGrouping(mode) {
    mode = mode === 'reason' && themesState ? 'reason' : 'stake';
    if (mode === grp.mode) return;
    const lay = reasonGroups();
    if (mode === 'reason') grp.stakeSlots = new Map(people.map(p => [p.id, p.slot]));
    const target = mode === 'reason' ? lay.slots : grp.stakeSlots;
    if (!target) return;
    grp.mode = mode; grp.t0 = T;
    // waves: largest group first going in, smallest first coming back
    const order = lay.groups.slice(); if (mode === 'stake') order.reverse();
    const start = T + (mode === 'reason' ? GROUP.announce : GROUP.quotes);
    let tEnd = start;
    order.forEach((g, gi) => {
      for (const id of g.ids) {
        const p = byId.get(id), sl = target.get(id); if (!p || !sl) continue;
        const old = p.slot; p.slot = sl;
        if (reducedMotion || T < p.appearT) { p.from = null; p.mv = null; p.moveT0 = -1; placeRoot(p, sl.x, sl.y, sl.z, sl.yaw); applyPose(p, false); continue; }
        // from where they stand now: the old slot once its move is over (the root lags a seek by a frame)
        const settled = old && (!p.mv || p.moveT0 < 0 || T >= p.moveT0 + p.mv.dur);
        const rp = p.rig.root.position;
        p.from = settled ? { x: old.x, z: old.z, y: old.y, yaw: old.yaw } : { x: rp.x, z: rp.z, y: rp.y, yaw: p.rig.root.rotation.y };
        p.moveT0 = start + gi * GROUP.wave + (hashSeed(p.id, 'wave') % 1000) / 1000 * GROUP.jitter;
        planMove(p, sl, null, GROUP.walkMax);
        tEnd = Math.max(tEnd, p.moveT0 + p.mv.dur);
        applyPose(p, old && old.kind === sl.kind);
      }
    });
    grp.tEnd = reducedMotion ? T : tEnd;
    grp.lastKey = '';
  }
  // has resident p reached its reason slot (going in), or still stand there (coming back)?
  function atReason(p) {
    const gone = !p.mv || p.moveT0 < 0 || T >= p.moveT0 + p.mv.dur;
    return grp.mode === 'reason' ? gone : !(p.moveT0 >= 0 && T >= p.moveT0);
  }
  function updateGrouping() {
    if (!themesState || !grp.layout) return;
    const back = grp.mode === 'stake';
    let phase;
    if (back) phase = T < grp.t0 + GROUP.quotes ? 'release' : T < grp.tEnd ? 'disperse' : 'idle';
    else phase = T < grp.t0 + GROUP.announce ? 'announce' : T < grp.tEnd ? 'gather' : T < grp.tEnd + GROUP.quotes ? 'quotes' : 'grouped';
    const total = grp.layout.groups.reduce((s, g) => s + g.ids.length, 0);
    let n = 0; for (const g of grp.layout.groups) for (const id of g.ids) { const p = byId.get(id); if (p && atReason(p)) n++; }
    const progress = total ? (back ? 1 - n / total : n / total) : 1;
    grp.phase = phase;
    const key = phase + ':' + n;
    if (key !== grp.lastKey && !(back && phase === 'idle' && grp.lastKey.startsWith('idle'))) { grp.lastKey = key; emit('grouping', { mode: grp.mode, phase, progress: +progress.toFixed(3) }); }
  }
  // overlay state for one theme while grouped by reason or moving between modes, else null
  function groupInfo(key) {
    if (!grp.layout || (grp.mode === 'stake' && grp.phase === 'idle')) return null;
    const g = grp.layout.groups.find(q => q.key === key); if (!g) return null;
    let n = 0; for (const id of g.ids) { const p = byId.get(id); if (p && atReason(p)) n++; }
    const back = grp.mode === 'stake';
    const quoteK = reducedMotion ? (back ? 0 : 1) : back ? 1 - sat((T - grp.t0) / GROUP.quotes) : sat((T - grp.tEnd) / GROUP.quotes);
    const alpha = back ? 1 - sat((T - grp.tEnd) / 0.3) : 1;
    let y = 0; for (const id of g.ids) { const p = byId.get(id); y = Math.max(y, p ? p.rig.dims.k * 1.75 : 1.75); }
    const c = V3(g.centre.x, surfY(g.centre.x, g.centre.z) + y + 0.55, g.centre.z);
    const a = project(c);
    return { x: a[0], y: a[1], ok: a[2], count: n, total: g.ids.length, quoteK, alpha, start: grp.mode === 'reason' ? grp.t0 : -1, ids: g.ids };
  }

  // projected head tops and theme knots for the overlay; [x, y, onScreen, distance]
  const bubbleWorld = {
    group: groupInfo,
    head(id) { const p = byId.get(id); if (!p || !p.built || !p.rig.root.visible) return null; const h = headTop(p); const a = project(h); a.push(camera.position.distanceTo(h)); return a; },
    // the theme's largest standing knot: centroid of its members' head tops, lifted above them
    knot(it) {
      const groups = new Map();
      for (const id of it.memberIds) { const p = byId.get(id); if (!p || !p.built || !p.rig.root.visible || !p.slot) continue; const g = p.slot.group || p.id; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
      let best = null; for (const g of groups.values()) if (!best || g.length > best.length) best = g;
      if (!best) return null;
      const c = V3(); for (const p of best) c.add(headTop(p)); c.multiplyScalar(1 / best.length); c.y += 0.35;
      const a = project(c); return { x: a[0], y: a[1], ok: a[2], ids: best.map(p => p.id) };
    },
  };
  function layoutBubbles() {
    bubbles.setVisible(!focusId);
    if (over && hoverAt && !drag && performance.now() - lastPick > 250) doHover(); // people move under a still pointer
    updateGrouping();
    bubbles.update(T, W, H, bubbleWorld);
  }

  // ---------- cameras ----------
  // The panel can cover the right or bottom of the canvas (opts.inset, setCameraInset). Shots are framed for the
  // uncovered part: the projection centre moves to its middle (a view offset) and the field of view is widened
  // so the lens choice applies to the uncovered height.
  function viewSize() { return [Math.max(1, W - inset.right), Math.max(1, H - inset.bottom)]; }
  function applyViewOffset() {
    if (inset.right || inset.bottom) camera.setViewOffset(W, H, inset.right / 2, inset.bottom / 2, W, H);
    else camera.clearViewOffset();
  }
  function setCameraInset(v) {
    const r = Math.max(0, Math.min(W * 0.7, +(v && v.right) || 0)), b = Math.max(0, Math.min(H * 0.7, +(v && v.bottom) || 0));
    if (r === inset.right && b === inset.bottom) return;
    inset.right = r; inset.bottom = b; applyViewOffset();
    if (!fc.on) goCamera(focusId ? 'focus' : camName);
  }
  function fovFor(mm) {
    const [vw, vh] = viewSize(), full = f => 2 * Math.atan(Math.tan(f * Math.PI / 360) * H / vh) * 180 / Math.PI;
    const v = lens(mm), aspect = vw / vh;
    if (aspect >= 1.4) return { fov: full(v), back: 1 };
    const h = 2 * Math.atan(Math.tan(v * Math.PI / 360) * 16 / 9), want = 2 * Math.atan(Math.tan(h / 2) / aspect) * 180 / Math.PI;
    const fov = Math.min(68, want);
    return { fov: full(fov), back: Math.max(1, Math.tan(h / 2) / (Math.tan(fov * Math.PI / 360) * aspect)) };
  }
  function shotFor(name) {
    const wc = P.cameras.wide;
    let pos, look, mm, dof;
    const [vw, vh] = viewSize(), portrait = vw / vh < 1;
    if (name === 'crowd' || name === 'pair' || name === 'focus') {
      let target = null, other = null;
      if (name === 'focus') target = byId.get(focusId);
      else {
        // the largest theme's quoted resident, else the middle of the largest group
        const it = themesState && themesState.items[0];
        target = it ? byId.get(it.anchorId) : null;
        if (!target && people.length) { const counts = {}; people.forEach(p => { if (p.slot) counts[p.slot.group] = (counts[p.slot.group] || 0) + 1; }); const g = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]; target = people.find(p => p.slot && p.slot.group === (g && g[0])); }
      }
      if (!target) return shotFor('wide');
      const tp = target.rig.root.position;
      if (name === 'crowd') {
        const grp = people.filter(p => p.slot && p.slot.group === target.slot.group);
        const c = grp.reduce((a, p) => a.add(p.rig.root.position), V3()).multiplyScalar(1 / Math.max(1, grp.length));
        look = V3(c.x, c.y + 1.0, c.z);
        const dir = V3(wc.pos[0] - look.x, 0, wc.pos[2] - look.z).normalize();
        const spread = Math.sqrt(grp.length) * 1.1 + 3.5;
        pos = look.clone().addScaledVector(dir, spread * 1.35).add(V3(0, 2.4, 0)); mm = 35; dof = { range: 12, farK: 0.2 };
      } else if (name === 'pair') {
        // two standing people 0.8 to 2.2 m apart in the largest group, seen from the side that faces the court,
        // choosing the pair whose camera line no one else crosses
        const grp = people.filter(p => p.slot && p.slot.kind === 'stand' && p.built && p.slot.group === target.slot.group);
        const pool = grp.length >= 2 ? grp : people.filter(p => p.slot && p.slot.kind === 'stand' && p.built);
        let best = null;
        for (const A of pool) for (const B of pool) {
          if (A === B || A.idx > B.idx) continue;
          const a = A.rig.root.position, b = B.rig.root.position, d = a.distanceTo(b);
          if (d < 0.8 || d > 2.2) continue;
          const mid = a.clone().add(b).multiplyScalar(0.5);
          const perp = V3(-(b.z - a.z), 0, b.x - a.x).normalize();
          const toCam = V3(wc.pos[0] - mid.x, 0, wc.pos[2] - mid.z).normalize(); if (perp.dot(toCam) < 0) perp.negate();
          const L = d * 2.4 + 1.9, cp = mid.clone().addScaledVector(perp, L);
          let score = Math.abs(d - 1.3) + (A === target || B === target ? -0.5 : 0) - perp.dot(toCam) * 0.5;
          for (const X of [A, B]) if (X.state && /phone/i.test(X.state.pose)) score += 1.5;
          if (A.stance !== B.stance && A.stance !== 'pending' && B.stance !== 'pending') score -= 0.6; // a disagreement reads better
          // faces: both should be turned towards the camera side
          for (const X of [A, B]) { const fy = X.rig.root.rotation.y; score -= (Math.sin(fy) * perp.x + Math.cos(fy) * perp.z) * 0.8; }
          for (const X of people) {
            if (X === A || X === B || !X.slot) continue;
            const v = X.rig.root.position.clone().sub(cp); v.y = 0; const along = -v.dot(perp);
            if (along < 0.2 || along > L + 1.5) continue;
            const lat = v.addScaledVector(perp, along).length(), room = lat - 0.3 - (d / 2 + 0.25) * along / L;
            if (room < 0) score += along < L - 0.3 ? 4 : 0.6;
          }
          if (!best || score < best.score) best = { score, mid, perp, d, A, B };
        }
        if (!best) return shotFor('crowd');
        look = V3(best.mid.x, best.mid.y + 1.4, best.mid.z);
        pos = look.clone().addScaledVector(best.perp, best.d * 2.4 + 1.9).add(V3(0, 0.15, 0)); mm = 50; dof = { range: 6, farK: 0.3 };
        // the two turn to each other, cheated towards the camera, eye lines cheated the same way
        for (const [X, Y] of [[best.A, best.B], [best.B, best.A]]) {
          const a = X.rig.root.position, b = Y.rig.root.position;
          const v = new THREE.Vector2(b.x - a.x, b.z - a.z).normalize().multiplyScalar(0.55).add(new THREE.Vector2(pos.x - a.x, pos.z - a.z).normalize().multiplyScalar(0.45));
          const yaw = Math.atan2(v.x, v.y);
          X.slot = { ...X.slot, yaw, gaze: [b.x + best.perp.x * 1.1, b.y + 1.5, b.z + best.perp.z * 1.1] };
          if (!X.from) placeRoot(X, a.x, a.y, a.z, yaw);
          X.state = stateFor(X); X.dirty = true; X.check = true;
        }
      } else {
        const fwd = V3(Math.sin(target.rig.root.rotation.y), 0, Math.cos(target.rig.root.rotation.y));
        const head = target.rig.bones.head.getWorldPosition(V3());
        look = V3(head.x, head.y - 0.12, head.z);
        // in front of the resident, turning further round (and then a little higher) until nobody stands in between
        const blocked = c => people.some(o => {
          if (o === target || !o.rig.root.visible) return false;
          const op = o.rig.root.position, sx = c.x - look.x, sz = c.z - look.z, l2 = sx * sx + sz * sz;
          const t = ((op.x - look.x) * sx + (op.z - look.z) * sz) / l2;
          return t > 0.08 && t < 1.05 &&Math.hypot(look.x + sx * t - op.x, look.z + sz * t - op.z) < 0.42 + 0.5 * t;
        });
        const shotAt = (turn, up) => {
          const c = Math.cos(turn), s = Math.sin(turn), d = V3(fwd.x * c + fwd.z * s, 0, fwd.z * c - fwd.x * s);
          return look.clone().addScaledVector(d, 2.6).add(V3(0, 0.05 + up, 0)).addScaledVector(V3(d.z, 0, -d.x), 0.5);
        };
        pos = null;
        for (const up of [0, 0.9]) for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) if (!pos) { const c = shotAt(turn, up); if (!blocked(c)) pos = c; }
        pos = pos || shotAt(0, 0.9); mm = 60; dof = { range: 3, farK: 0.35 };
      }
    } else if (name === 'notice') {
      // from the court side in front of the board (nobody stands there), framing the board and the people beside it
      const fy = notice.yaw ?? 0, f = V3(Math.sin(fy), 0, Math.cos(fy)), side = V3(f.z, 0, -f.x);
      if (side.z < 0) side.negate();
      look = V3(notice.x, 1.25, notice.z).addScaledVector(side, 1.4);
      pos = V3(notice.x, 1.8, notice.z).addScaledVector(f, 4.6).addScaledVector(side, -0.4); mm = 28; dof = { range: 4, farK: 0.3 };
    } else {
      // wide: the preset's direction, re-aimed at the middle of the crowd and pulled back to fit its width
      const placed = people.filter(p => p.slot);
      if (!placed.length && players) placed.push(...players.map(pl => ({ slot: { x: pl.x, z: pl.z } })));
      // anyone on the court: look across it from its far end, over the fence
      const onCourt = P.cameras.wideCourt && (players || placed.some(p => p.slot.z < -2));
      const c = onCourt ? P.cameras.wideCourt : portrait && P.cameras.widePortrait ? P.cameras.widePortrait : wc;
      pos = V3(...c.pos); look = V3(...c.look); mm = c.mm; dof = { range: 30, farK: 0.15 };
      if (placed.length) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const p of placed) { x0 = Math.min(x0, p.slot.x); x1 = Math.max(x1, p.slot.x); z0 = Math.min(z0, p.slot.z); z1 = Math.max(z1, p.slot.z); }
        if (players) for (const pl of players) { x0 = Math.min(x0, pl.x); x1 = Math.max(x1, pl.x); z0 = Math.min(z0, pl.z); z1 = Math.max(z1, pl.z); }
        const dir = pos.clone().sub(look), base = dir.length(); dir.normalize();
        const f = fovFor(mm), hf = 2 * Math.atan(Math.tan(f.fov * Math.PI / 360) * vw / H);
        const need = ((x1 - x0) / 2 + 1.0) / Math.tan(hf / 2) - (z1 - z0) * 0.25;
        look = V3((x0 + x1) / 2, look.y, onCourt ? (z0 + z1) / 2 - 2.5 : Math.min(look.z, (z0 + z1) / 2 + 0.6));
        pos = look.clone().addScaledVector(dir, Math.max(base * 0.8, Math.min(base * (portrait ? 1.15 : 1.9), need)));
        if (P.indoor) pos.set(Math.max(CB.x0, Math.min(CB.x1, pos.x)), Math.max(CB.y0, Math.min(CB.y1, pos.y)), Math.max(CB.z0, Math.min(CB.z1, pos.z)));
        return { pos, look, fov: f.fov, dof };
      }
    }
    const f = fovFor(mm);
    if (f.back > 1) pos = look.clone().add(pos.clone().sub(look).multiplyScalar(1 + (f.back - 1) * 0.6));
    return { pos, look, fov: f.fov, dof };
  }
  function goCamera(name, instant) {
    const to = shotFor(name);
    const cur = { pos: camera.position.clone(), look: cam.look ? cam.look.clone() : to.look.clone(), fov: camera.fov, dof: cam.from ? cam.from.dof : to.dof };
    if (fc.on) { fc.on = false; instant = false; }
    if (instant || !cam.from) { cam.from = { ...to }; cam.to = to; cam.t0 = T - 10; }
    else { cam.from = cur; cam.to = to; cam.t0 = T; cam.dur = 1.8; }
  }

  // ---------- time of day and weather ----------
  // Parameter sets over the stage's lights, sky and fog. 'day' (and anything unknown) is the stage's own
  // late-afternoon look. Evening and night switch on the lamps, the flood lights and the flats' windows.
  const sky = scene.children.find(c => c.material && c.material.uniforms && c.material.uniforms.h && c.material.uniforms.z);
  const kitMats = new Set(); kit.traverse(c => { if (c.material) for (const m of [].concat(c.material)) kitMats.add(m); });
  const lampMats = [...kitMats].filter(m => m.emissive && m.emissive.getHex() === 0x3a352a);
  const facadeMats = [...kitMats].filter(m => m.userData && m.userData.facade);
  const floodMats = [...kitMats].filter(m => m.color && m.color.getHex() === 0x2f3437 && m.metalness > 0.3);
  const base = {
    keyC: st.key.color.clone(), keyI: st.key.intensity, keyP: st.key.position.clone(), rimI: st.rim.intensity, fillI: st.fill.intensity,
    hemiS: st.hemi.color.clone(), hemiG: st.hemi.groundColor.clone(), hemiI: st.hemi.intensity,
    hor: sky ? sky.material.uniforms.h.value.clone() : new THREE.Color('#e4d3bd'), zen: sky ? sky.material.uniforms.z.value.clone() : new THREE.Color('#8ea7c8'),
    fogN: scene.fog.near, fogF: scene.fog.far, env: scene.environmentIntensity, exp: renderer.toneMappingExposure, ground: st.ground.material.color.clone(),
  };
  const LOOKS = {
    early_morning: { key: '#ffd7b0', keyK: 0.75, dir: [-9, 3.2, -4.5], hemi: ['#b9c9e6', '#6a5b4c', 0.85], sky: ['#f2dcc8', '#9fb7d8'], env: 0.3, exp: 1.0 },
    evening: { key: '#ff8f52', keyK: 0.5, dir: [9, 1.7, -4.2], hemi: ['#8090ba', '#4a3c34', 0.6], sky: ['#e3a07a', '#4a5d8c'], env: 0.2, exp: 0.98, lamps: 0.7, windows: 0.55 },
    night: { key: '#dfe7ff', keyK: 0.2, dir: [2, 10, -6], hemi: ['#34406a', '#141210', 0.3], sky: ['#1a2034', '#070b16'], env: 0.05, exp: 0.95, fog: [25, 150], lamps: 1.6, windows: 1, flood: 1 },
  };
  let winTex = null;
  function windowsTex() {
    if (winTex) return winTex;
    // 4 bays by 5 floors of windows, some lit; tiled at a quarter by a fifth so neighbours differ
    const BX = 4, FY = 5, PX = 48, bay = 6, fh = 2.8, c = document.createElement('canvas');
    c.width = BX * bay * PX; c.height = Math.round(FY * fh * PX);
    const g = c.getContext('2d'), rr = rng(hashSeed('windows', 'lit'));
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    for (let fy = 0; fy < FY; fy++) for (let bx = 0; bx < BX; bx++) for (const [x, y, w, h] of [[0.5, 0.5, 1.4, 1.1], [3.6, 0.5, 1.4, 1.1]]) {
      if (rr() < 0.45) continue;
      g.fillStyle = rr() < 0.7 ? '#ffd9a0' : '#e8f0ff';
      g.fillRect((bx * bay + x) * PX, (fy * fh + y) * PX, w * PX, h * PX);
    }
    winTex = new THREE.CanvasTexture(c); winTex.colorSpace = THREE.SRGBColorSpace; winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping; winTex.repeat.set(1 / BX, 1 / FY);
    return winTex;
  }
  applyLook = function () {
    const L = P.indoor ? {} : LOOKS[setting.time_of_day] || {}, w = P.indoor ? null : setting.weather;
    const over = w === 'overcast' || w === 'rain', rain = w === 'rain';
    st.key.color.set(L.key || base.keyC); st.key.intensity = base.keyI * (L.keyK ?? 1) * (over ? 0.3 : 1);
    if (over) st.key.color.lerp(_c.set('#dde2e8'), 0.6);
    if (L.dir) st.key.position.set(...L.dir).normalize().multiplyScalar(base.keyP.distanceTo(st.key.target.position)).add(st.key.target.position);
    else st.key.position.copy(base.keyP);
    st.rim.intensity = base.rimI * (L.keyK ?? 1) * (over ? 0.5 : 1); st.fill.intensity = base.fillI * (over ? 1.4 : 1);
    if (L.hemi) { st.hemi.color.set(L.hemi[0]); st.hemi.groundColor.set(L.hemi[1]); st.hemi.intensity = L.hemi[2]; }
    else { st.hemi.color.copy(base.hemiS); st.hemi.groundColor.copy(base.hemiG); st.hemi.intensity = base.hemiI; }
    if (over) { st.hemi.color.lerp(_c.set('#c8ced6'), 0.5); st.hemi.intensity *= 1.35; }
    const hor = _c.set(L.sky ? L.sky[0] : base.hor), zen = _c2.set(L.sky ? L.sky[1] : base.zen);
    if (over) { const grey = new THREE.Color(rain ? '#8d949c' : '#b4b9bf'); hor.lerp(grey, 0.7); zen.lerp(grey, 0.8); }
    if (sky) { sky.material.uniforms.h.value.copy(hor); sky.material.uniforms.z.value.copy(zen); }
    scene.background.copy(hor); scene.fog.color.copy(hor);
    const fog = L.fog || [base.fogN, base.fogF];
    scene.fog.near = fog[0] * (rain ? 0.45 : over ? 0.7 : 1); scene.fog.far = fog[1] * (rain ? 0.55 : over ? 0.75 : 1);
    scene.environmentIntensity = (L.env ?? base.env) * (over ? 1.2 : 1);
    renderer.toneMappingExposure = (L.exp ?? base.exp) * (rain ? 0.9 : 1);
    st.ground.material.color.copy(base.ground).multiplyScalar(rain ? 0.6 : 1); st.ground.material.roughness = rain ? 0.45 : 1;
    for (const m of lampMats) { m.emissive.set(L.lamps ? '#ffe2b0' : '#3a352a'); m.emissiveIntensity = L.lamps || 1; }
    for (const m of floodMats) { m.emissive.set(L.flood ? '#f2f5ff' : '#000000'); m.emissiveIntensity = L.flood ? 2.5 : 1; }
    for (const m of facadeMats) {
      const on = L.windows || 0;
      m.emissiveMap = on ? windowsTex() : null; m.emissive.set(on ? '#ffffff' : '#000000'); m.emissiveIntensity = on; m.needsUpdate = true;
    }
  };

  // ---------- opening vignette ----------
  // 'ball_game': four plain figures rally at the court's east end (a forehand loop and a ball on an arc), a
  // pure function of scene time. They keep a slower rally once residents start to arrive.
  let players = null, ball = null, vigT0 = 0;
  const RALLY = [0, 2, 1, 3]; // hitting order: left, right, left, right
  const PLAYER_TOPS = ['#4b6e63', '#34506f', '#9a6670', '#7a9a86'], PLAYER_SHORTS = ['#2c3a52', '#2e3340', '#353535', '#27344d'];
  const PADDLES = ['#3f6f8f', '#b8704f', '#6c7d4a', '#8a5a7a'];
  // A pickleball paddle along +y from the butt of the handle: face 20 x 27 cm, 1.3 cm thick, in the y-z plane
  // (thickness along x), with a darker edge guard and grip.
  function paddle(color) {
    const g = new THREE.Group(), dark = '#' + new THREE.Color(color).multiplyScalar(0.5).getHexString();
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });
    const plate = (w, h, r, depth, c) => {
      const s = new THREE.Shape(), x = w / 2, y = h / 2;
      s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
      s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
      const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 4 }).translate(0, 0.235, -depth / 2).rotateY(Math.PI / 2);
      const m = new THREE.Mesh(geo, mat(c)); m.castShadow = true; g.add(m);
    };
    plate(0.2, 0.27, 0.04, 0.013, dark); // edge guard: shows as the rim around the face
    plate(0.19, 0.26, 0.035, 0.0136, color);
    const rod = (r, y0, y1, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, y1 - y0, 8).translate(0, (y0 + y1) / 2, 0), mat(c)); m.castShadow = true; g.add(m); };
    rod(0.014, 0, 0.13, color);
    rod(0.0165, 0.005, 0.1, dark); // grip band
    return g;
  }
  function setVignette(name) {
    if (players) { for (const pl of players) { scene.remove(pl.rig.root); if (pl.rig.skinMesh) pl.rig.skinMesh.geometry.dispose(); pl.paddle.traverse(o => o.geometry && o.geometry.dispose()); } scene.remove(ball); players = null; ball = null; }
    if (name !== 'ball_game' || !P.vignette) return;
    vigT0 = T;
    players = P.vignette.players.map(([x, z], i) => {
      const spec = residentSpec({ id: 'player-' + i, age: 24 + i * 11, sex: i % 2 ? 'Female' : 'Male' }); spec.accessories = [];
      // plain sportswear: a tee, dark sports shorts and white trainers
      spec.clothing = { top: { kind: 'tee', color: PLAYER_TOPS[i], sleeves: 'short' }, bottom: { kind: 'shorts', color: PLAYER_SHORTS[i], sport: true }, shoes: { color: '#ecebe6' } };
      const rig = makeRig(spec); scene.add(rig.root);
      buildHybrid4('hmid', rig, detail);
      const m = rig.skinMesh; m.castShadow = q.peopleShadows; m.frustumCulled = true; m.boundingSphere = new THREE.Sphere(V3(0, 0.9, 0), 1.3);
      rig.root.position.set(x, surfY(x, z), z); rig.root.rotation.y = x < P.vignette.netX ? Math.PI / 2 : -Math.PI / 2;
      // the handle runs out of the fist on the thumb side (hand +z), tipped towards the fingers, with the face
      // turned towards the net
      const pd = paddle(PADDLES[i]); pd.position.set(0.012, -rig.dims.palm * 0.85, -0.05); pd.rotation.set(Math.PI / 2 + 0.7, Math.PI / 2, 0);
      rig.bones.handP.add(pd);
      return { rig, x, z, paddle: pd, mo: { ...MOTION_NONE, idle: 0.6 }, state: { pose: 'rally', expression: 'happy', gaze: null } };
    });
    // slightly larger than life and self-lit a little, so it reads from the wide camera
    ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), new THREE.MeshStandardMaterial({ color: '#f2e03a', emissive: '#f2e03a', emissiveIntensity: 0.3, roughness: 0.6 }));
    ball.castShadow = true; scene.add(ball);
  }
  // rally clock: one shot per beat; the beat slows from 1.3 s to 2.2 s once the first resident appears
  function rallyBeats(t) {
    const first = people.reduce((m, p) => Math.min(m, p.appearT > -1e8 ? p.appearT : Infinity), Infinity);
    const slowAt = Math.max(vigT0, Number.isFinite(first) ? first : Infinity), a = 1.3, b = 2.2;
    if (t <= slowAt) return (t - vigT0) / a;
    return (slowAt - vigT0) / a + (t - slowAt) / b;
  }
  function updateVignette() {
    if (!players) return;
    const beats = Math.max(0, rallyBeats(T)), k = Math.floor(beats), u = beats - k;
    const from = players[RALLY[k % 4]], to = players[RALLY[(k + 1) % 4]];
    const hx = from.x + (to.x > from.x ? 0.45 : -0.45), tx = to.x + (to.x > from.x ? -0.45 : 0.45);
    ball.position.set(hx + (tx - hx) * u, 1.12 + 1.9 * 4 * u * (1 - u), from.z + (to.z - from.z) * u);
    players.forEach((pl, i) => {
      // this player's distance in beats from their nearest hit; backswing before, follow-through after
      const order = RALLY.indexOf(i);
      let x = ((beats - order) % 4 + 4) % 4; if (x > 2) x -= 4;
      pl.mo.swing = -Math.exp(-((x + 0.16) ** 2) / 0.012) + Math.exp(-((x - 0.1) ** 2) / 0.008);
      setState(pl.rig, pl.state, T, pl.mo);
    });
  }

  // ---------- render ----------
  function frame() {
    if (disposed) return;
    update();
    const t0 = performance.now();
    renderer.info.autoReset = false; renderer.info.reset();
    post.render();
    lastStats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    frameMs = frameMs * 0.8 + (performance.now() - t0) * 0.2;
    layoutBubbles();
  }
  function loop() {
    if (disposed || manual) return;
    const now = performance.now(), dtw = now - lastWall; T += Math.min(0.1, dtw / 1000); lastWall = now;
    if ((window.devicePixelRatio || 1) !== lastDpr) resize();
    frame();
    monitor(now, dtw);
    raf = requestAnimationFrame(loop);
  }
  // sustained-slowness check for 'auto' on a hardware GPU: a 4 s window of frame intervals, sampled only when
  // every figure has been built for 2 s; a window averaging over 40 ms steps one rung down the ladder
  const mon = { t0: 0, n: 0, sum: 0, settled: 0 };
  function monitor(now, dtw) {
    if (rung < 0 || rung >= LADDER.length - 1 || !people.length) return;
    if (buildsThisFrame || people.some(p => !p.built)) { mon.settled = now; mon.n = 0; mon.sum = 0; mon.t0 = now; return; }
    if (now - mon.settled < 2000 || dtw > 250) { mon.t0 = now; mon.n = 0; mon.sum = 0; return; }
    mon.n++; mon.sum += dtw;
    if (now - mon.t0 < 4000) return;
    const avg = mon.sum / mon.n; mon.t0 = now; mon.n = 0; mon.sum = 0;
    if (avg > 40) { rung++; setQuality(LADDER[rung][0], LADDER[rung][1]); mon.settled = now; }
  }

  let lastDpr = window.devicePixelRatio || 1;
  function resize() {
    [W, H] = size();
    lastDpr = window.devicePixelRatio || 1;
    q.pixelRatio = Math.min(lastDpr, q.prCap);
    if (renderer.getPixelRatio() !== q.pixelRatio) { renderer.setPixelRatio(q.pixelRatio); post.comp.setPixelRatio(q.pixelRatio); }
    renderer.setSize(W, H, false);
    camera.aspect = W / H; applyViewOffset(); camera.updateProjectionMatrix();
    post.setSize(W, H);
    if (!fc.on) goCamera(focusId ? 'focus' : camName, true);
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  if (ro) ro.observe(canvas);

  // ---------- picking, hover and the free camera ----------
  // picking: the person whose projected body is nearest the pointer, front-most first
  function pickAt(x, y) {
    let best = null;
    for (const p of people) {
      if (!p.built || !p.rig.root.visible) continue;
      const rp = p.rig.root.position, foot = project(_pk.set(rp.x, rp.y, rp.z)), head = project(headTop(p));
      if (!head[2]) continue;
      const hgt = Math.max(8, foot[1] - head[1]), w = hgt * 0.22;
      if (y < head[1] - w * 0.3 || y > foot[1] + 4) continue;
      const t = (y - head[1]) / hgt, cx = head[0] + (foot[0] - head[0]) * t;
      if (Math.abs(x - cx) > w) continue;
      const d = personDist(p); if (!best || d < best[1]) best = [p, d];
    }
    return best ? best[0] : null;
  }
  const _pk = V3();

  // Free camera: a fly camera (position, yaw, pitch, fixed lens). Keys set a target velocity that the camera
  // eases towards by scene time, so with no input setTime and step stay deterministic. Dragging looks or pans
  // directly; only the wheel or a pinch changes the field of view. Depth of field is off while flying
  // (zero blur strength). Any input takes over from the preset shot; setCamera() and focus() ease back to a
  // preset. Nothing else moves a flying camera: setCrowd, setSetting, setInset and focus(null) leave it alone.
  const CB = P.camBounds || { x0: -30, x1: 30, z0: -30, z1: 30, y0: 0.45, y1: 20 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FLY_SPEED = 5, FAST = 3, PITCH_MAX = 1.45;
  const FREE_DOF = { range: 8, farK: 0, nearK: 0, maxR: 4 };
  const fc = { on: false, pos: V3(), vel: V3(), yaw: 0, pitch: 0, fov: 40, focus: 10, lastT: 0, b: CB };
  const fcLook = V3(), _fd = V3(), _ff = V3(), _fr = V3(), _fu = V3(), _tv = V3(), keys = new Set();
  // camera basis for a yaw and pitch: forward, right and screen-up
  function freeBasis() {
    const cp = Math.cos(fc.pitch), sy = Math.sin(fc.yaw), cy = Math.cos(fc.yaw);
    _ff.set(sy * cp, Math.sin(fc.pitch), cy * cp);
    _fr.set(-cy, 0, sy);
    _fu.crossVectors(_fr, _ff);
  }
  function aim(dir) {
    const l = dir.length() || 1;
    fc.yaw = Math.atan2(dir.x, dir.z); fc.pitch = clamp(Math.asin(clamp(dir.y / l, -1, 1)), -PITCH_MAX, PITCH_MAX);
  }
  function takeOver() {
    if (fc.on) return;
    const look = cam.look || V3(...P.cameras.wide.look);
    _fd.copy(look).sub(camera.position);
    fc.pos.copy(camera.position); fc.vel.set(0, 0, 0); aim(_fd); setFreeBounds();
    fc.fov = camera.fov; fc.focus = clamp(_fd.length(), 3, 40); fc.lastT = T;
    fc.on = true; cam.to = null;
    if (cam.from) cam.from = { ...cam.from, dof: FREE_DOF };
  }
  // the place's bounds, widened to take in the pose the free camera starts from so taking over never jumps
  function setFreeBounds() {
    const p = fc.pos;
    fc.b = { x0: Math.min(CB.x0, p.x), x1: Math.max(CB.x1, p.x), y0: CB.y0, y1: Math.max(CB.y1, p.y), z0: Math.min(CB.z0, p.z), z1: Math.max(CB.z1, p.z) };
  }
  function clampFree() {
    const p = fc.pos, b = fc.b, x = clamp(p.x, b.x0, b.x1), y = clamp(p.y, b.y0, b.y1), z = clamp(p.z, b.z0, b.z1);
    if (x !== p.x) fc.vel.x = 0; if (y !== p.y) fc.vel.y = 0; if (z !== p.z) fc.vel.z = 0;
    p.set(x, y, z);
  }
  function fovLimits() {
    const wide = fovFor(18).fov, long = fovFor(85).fov;
    return [Math.min(long, fc.fov), Math.max(wide, fc.fov)];
  }
  function zoomBy(factor) {
    const [lo, hi] = fovLimits();
    fc.fov = clamp(fc.fov * factor, lo, hi);
  }
  // pan in the screen plane, scaled so the ground point under the view centre follows the pointer
  function panBy(dx, dy) {
    freeBasis();
    const dist = _ff.y < -0.02 ? clamp(fc.pos.y / -_ff.y, 1, 80) : fc.focus;
    const wpp = 2 * dist * Math.tan(fc.fov * Math.PI / 360) / Math.max(1, H);
    fc.pos.addScaledVector(_fr, -dx * wpp).addScaledVector(_fu, dy * wpp);
    clampFree();
  }
  function lookBy(dx, dy) {
    const k = fc.fov * Math.PI / 180 / Math.max(1, H);
    fc.yaw -= dx * k; fc.pitch = clamp(fc.pitch - dy * k, -PITCH_MAX, PITCH_MAX);
  }
  function updateFree() {
    let dt = clamp(T - fc.lastT, 0, 0.25); fc.lastT = T;
    freeBasis();
    const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0), r = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), u = (keys.has('u') ? 1 : 0) - (keys.has('d') ? 1 : 0);
    _tv.set(0, 0, 0).addScaledVector(_ff, f).addScaledVector(_fr, r); _tv.y += u;
    if (_tv.lengthSq() > 1e-9) _tv.normalize().multiplyScalar(FLY_SPEED * (keys.has('fast') ? FAST : 1));
    while (dt > 1e-6) {
      const h = Math.min(dt, 1 / 60); dt -= h;
      fc.vel.lerp(_tv, 1 - Math.exp(-h * 10));
      fc.pos.addScaledVector(fc.vel, h);
    }
    if (_tv.lengthSq() < 1e-9 && fc.vel.lengthSq() < 1e-4) fc.vel.set(0, 0, 0);
    clampFree();
    camera.position.copy(fc.pos);
    fcLook.copy(fc.pos).addScaledVector(_ff, fc.focus); camera.lookAt(fcLook); cam.look = fcLook;
    if (camera.fov !== fc.fov) { camera.fov = fc.fov; camera.updateProjectionMatrix(); }
    post.setFocus(fc.focus, FREE_DOF);
  }

  // pointer: left drag looks, right or middle drag pans, one finger looks, two fingers pan and pinch-zoom; a
  // left press without movement is a click ('select')
  const ptrs = new Map();
  let drag = null, pinch = null, over = false, hoverAt = null, lastPick = -1e9, hoverId = null;
  const twoFinger = () => {
    const v = [...ptrs.values()];
    return v.length < 2 ? null : { d: Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]), x: (v[0][0] + v[1][0]) / 2, y: (v[0][1] + v[1][1]) / 2 };
  };
  const onDown = e => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ }
    if (ptrs.size === 1) {
      const pan = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2);
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, mode: pan ? 'pan' : 'look', button: e.button };
      if (e.button === 1) e.preventDefault();
    } else { if (drag) drag.moved = true; pinch = twoFinger(); }
    if (canvas.focus) canvas.focus({ preventScroll: true });
  };
  const onMove = e => {
    if (ptrs.has(e.pointerId)) {
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size >= 2) {
        const t = twoFinger();
        if (pinch && t && t.d) { takeOver(); zoomBy(pinch.d / t.d); panBy(t.x - pinch.x, t.y - pinch.y); setHover(null); }
        pinch = t; return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) { drag.moved = true; takeOver(); }
        if (drag.moved) { if (drag.mode === 'pan') panBy(dx, dy); else lookBy(dx, dy); setHover(null); }
        drag.x = e.clientX; drag.y = e.clientY;
      }
      return;
    }
    hoverAt = [e.clientX, e.clientY];
    if (performance.now() - lastPick >= 60) doHover();
  };
  const onUp = e => {
    if (!ptrs.has(e.pointerId)) return;
    const single = ptrs.size === 1;
    ptrs.delete(e.pointerId); pinch = ptrs.size >= 2 ? twoFinger() : null;
    if (ptrs.size) return;
    const d = drag; drag = null;
    if (e.type === 'pointerup' && d && !d.moved && single && d.mode === 'look') {
      const rect = canvas.getBoundingClientRect(), p = pickAt(e.clientX - rect.left, e.clientY - rect.top);
      emit('select', p ? p.id : null);
    }
  };
  const onContext = e => e.preventDefault();
  // wheel and trackpad pinch (ctrlKey wheel): change the lens only
  const onWheel = e => {
    e.preventDefault(); takeOver();
    zoomBy(Math.exp(clamp(e.deltaY, -200, 200) * (e.ctrlKey ? 0.01 : 0.0012)));
  };
  // keys never act while typing in a text field
  const KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyE: 'u', Space: 'u', KeyQ: 'd', ShiftLeft: 'fast', ShiftRight: 'fast', ControlLeft: 'fast', ControlRight: 'fast' };
  const typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const onKey = e => {
    const k = KEYMAP[e.code]; if (!k) return;
    if (e.type === 'keyup') { keys.delete(k); return; }
    const act = document.activeElement;
    if (e.metaKey || e.altKey || typing(e.target) || typing(act)) return;
    if (e.code === 'Space' && act && /^(BUTTON|A|SUMMARY)$/.test(act.tagName)) return;
    // letters fly from anywhere outside a text field; arrows stay with a focused page control unless the pointer
    // is over the scene
    const inside = !act || act === document.body || act === canvas || overlayEl.contains(act);
    if (e.code.startsWith('Arrow') && !over && !inside) return;
    if (k === 'fast') { keys.add(k); return; }
    e.preventDefault(); takeOver(); keys.add(k);
  };
  const onBlur = () => keys.clear();
  const onEnter = () => { over = true; };
  const onLeave = () => { over = false; hoverAt = null; setHover(null); };

  // hover: the resident under the pointer shows their own reaction above their head
  function doHover() {
    lastPick = performance.now();
    if (!hoverAt || drag) return;
    const rect = canvas.getBoundingClientRect();
    setHover(pickAt(hoverAt[0] - rect.left, hoverAt[1] - rect.top));
  }
  function setHover(p) {
    const id = p ? p.id : null;
    if (id === hoverId) return;
    hoverId = id; canvas.style.cursor = id ? 'pointer' : '';
    const txt = p && p.stance !== 'pending' && p.res.reaction ? String(p.res.reaction) : '';
    bubbles.setHover(txt ? { id, stance: p.stance, text: txt } : null);
    emit('hover', id);
  }

  canvas.style.touchAction = 'none';
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
  canvas.style.outline = 'none';
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerenter', onEnter); canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.addEventListener('contextmenu', onContext);
  window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', onBlur);
  function unbindInput() {
    canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('pointerenter', onEnter); canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('contextmenu', onContext);
    window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', onBlur);
  }

  function emit(name, ...args) { for (const fn of listeners[name] || []) { try { fn(...args); } catch (err) { console.error(err); } } }

  function setQuality(name, prCap = QUALITY[name].pixelRatio) {
    qName = name; q = { ...QUALITY[name], prCap, pixelRatio: Math.min(window.devicePixelRatio || 1, prCap) };
    renderer.setPixelRatio(q.pixelRatio); renderer.setSize(W, H, false);
    st.key.shadow.mapSize.set(q.shadowMap, q.shadowMap); if (st.key.shadow.map) { st.key.shadow.map.dispose(); st.key.shadow.map = null; }
    post.dispose(); post = makePost(renderer, scene, camera, q);
    for (const p of people) if (p.rig.skinMesh) p.rig.skinMesh.castShadow = q.peopleShadows;
    if (!fc.on) goCamera(focusId ? 'focus' : camName, true);
  }

  const api = {
    get quality() { return qName; },
    get controlsHint() { return STRINGS.controlsHint; },
    get freeCamera() { return fc.on; },
    setInset(v) { setCameraInset(v); bubbles.setSafeArea(v); },
    setView(pos, look) {
      takeOver(); _fd.set(look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]);
      fc.pos.set(pos[0], pos[1], pos[2]); fc.vel.set(0, 0, 0); aim(_fd); fc.focus = clamp(_fd.length(), 3, 40); fc.lastT = T;
      clampFree(); updateFree();
    },
    get view() {
      const d = camera.getWorldDirection(V3()), u = post.dof && post.dof.uniforms;
      return { pos: camera.position.toArray(), dir: d.toArray(), fov: camera.fov, dof: u ? { focus: u.focus.value, range: u.range.value, farK: u.farK.value } : null };
    },
    residentInfo(id) { const p = byId.get(id); if (!p) return null; const r = p.rig.root.position; return { x: r.x, y: r.y, z: r.z, yaw: p.rig.root.rotation.y, moving: !!p.mv, slot: p.slot && { x: p.slot.x, z: p.slot.z }, moveT0: p.moveT0, moveDur: p.mv ? p.mv.dur : 0, stance: p.stance, talking: p.talking, skin: p.rig.skinKind, visible: p.rig.root.visible, feet: ['footP', 'footN'].map(n => p.rig.bones[n].getWorldPosition(V3()).toArray()), screen: p.built ? project(headTop(p)) : null, zone: p.slot && p.slot.zone }; },
    get residentIds() { return people.map(p => p.id); },
    setCrowd(residents) {
      clearPeople(); themesState = null; shift = null; focusId = null; bubbles.clear();
      grp.mode = 'stake'; grp.phase = 'idle'; grp.layout = null; grp.stakeSlots = null;
      const list = (residents || []).slice(0, o.maxPeople);
      people = list.map((r, i) => makePerson(r, i));
      for (const p of people) byId.set(p.id, p);
      assignSlots(zoneLayout('crowd:' + list.length, p => p.res.theme_id || null), false);
      arrive();
      // carry any stance already present (a log replayed after the fact)
      for (const p of people) if (p.res.stance && p.res.status !== 'pending') setReactionInternal(p.res, false);
      if (!fc.on) goCamera(camName, true);
    },
    setReaction(resident) { setReactionInternal(resident, true); },
    setSetting(next) {
      const zonesBefore = JSON.stringify(setting.stake_zones || {});
      setting = next && typeof next === 'object' ? { ...next } : {};
      applyLook();
      if ((setting.vignette === 'ball_game') !== !!players) setVignette(setting.vignette);
      if (people.length && JSON.stringify(setting.stake_zones || {}) !== zonesBefore) {
        grp.layout = null;
        if (grp.mode === 'reason') { grp.mode = 'stake'; grp.stakeSlots = null; assignSlots(zoneLayout('setting:' + people.length, () => null), false); startGrouping('reason'); }
        else assignSlots(zoneLayout('setting:' + people.length, () => null), true, 0.8);
      }
      if (!fc.on) goCamera(focusId ? 'focus' : camName);
    },
    setThemes(themes, themeByResident) {
      themes = (themes || []).slice().sort((a, b) => (b.count || 0) - (a.count || 0));
      const tmap = themeByResident || {};
      const of = p => tmap[p.id] || p.res.theme_id || null;
      themeOfP = of;
      const items = [];
      for (const t of themes) {
        if (items.length >= 6) break;
        const members = people.filter(p => of(p) === t.id); if (!members.length) continue;
        let anchor = byId.get(t.quote_resident_id);
        if (!anchor || of(anchor) !== t.id) anchor = members[0];
        const sc = t.stance_counts || {}; const top = ['support', 'neutral', 'oppose'].sort((a, b) => (sc[b] || 0) - (sc[a] || 0))[0];
        items.push({ key: t.id, anchorId: anchor.id, memberIds: members.slice(0, 60).map(m => m.id), label: t.label || '', quote: t.quote || '', countText: STRINGS.count(t.count ?? members.length), stance: t.stance || top });
      }
      themesState = { themes, items };
      bubbles.setThemes(items, T);
      // themes only make grouping by reason available; nobody moves until setGrouping('reason')
      const wasReason = grp.mode === 'reason';
      grp.layout = null;
      if (wasReason) { grp.mode = 'stake'; startGrouping('reason'); }
      emit('groupingavailable', { themes: items.length });
    },
    setGrouping(mode) { startGrouping(mode); },
    get grouping() { return { mode: grp.mode, phase: grp.phase, available: !!themesState }; },
    showShift(moves) {
      for (const p of people) { p.dim = 0; p.ring = 0; }
      if (!moves) { shift = null; return; }
      shift = { t0: T };
      const movers = [];
      for (const m of moves) {
        const p = byId.get(m.resident_id || m.id); if (!p) continue;
        if (m.before && m.after && m.before !== m.after) movers.push([p, m]); else p.dim = 1;
      }
      movers.sort((a, b) => hashSeed(a[0].id, 'shift') - hashSeed(b[0].id, 'shift'));
      movers.forEach(([p, m], i) => {
        const t0 = T + 0.6 + Math.min(3, i * 0.12);
        p.stance = m.after; p.ring = 1;
        p.disc = { from: STANCE_COLOURS[m.before] || STANCE_COLOURS.pending, to: STANCE_COLOURS[m.after] || STANCE_COLOURS.pending, t0, dur: 1.2 };
        applyPose(p, true); p.poseT0 = t0 - 0.0; p.snap = p.built ? snapshot(p.rig) : null;
        // a short step: towards their knot when they move to support, back from it otherwise
        const sl = p.slot, c = sl && sl.centre;
        if (sl && c && sl.kind === 'stand' && !p.mv) {
          const dx = c.x - sl.x, dz = c.z - sl.z, L = Math.hypot(dx, dz);
          if (L > 0.2) {
            const k = (m.after === 'support' ? 0.3 : -0.35) / L, rp = p.rig.root.position;
            p.from = { x: rp.x, z: rp.z, y: rp.y, yaw: p.rig.root.rotation.y };
            p.slot = { ...sl, x: sl.x + dx * k, z: sl.z + dz * k };
            p.moveT0 = t0; planMove(p, p.slot);
          }
        }
      });
    },
    setCamera(name) { fc.on = false; camName = ['wide', 'crowd', 'pair', 'notice'].includes(name) ? name : 'wide'; focusId = null; goCamera(camName); },
    focus(id) {
      focusId = id && byId.has(id) ? id : null;
      // clearing the focus while flying leaves the camera where the visitor put it
      if (focusId || !fc.on) goCamera(focusId ? 'focus' : camName);
    },
    on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); if (name === 'ready' && readyEmitted) setTimeout(() => fn(), 0); return api; },
    setTime(seconds) { manual = true; cancelAnimationFrame(raf); T = seconds; seeking = true; try { frame(); } finally { seeking = false; } },
    step(dt = 1 / 30) { manual = true; cancelAnimationFrame(raf); T += dt; frame(); },
    advanceClock(seconds) { manual = true; cancelAnimationFrame(raf); T = seconds; },
    get time() { return T; },
    stats() { return { ...lastStats, frameMs: +frameMs.toFixed(2), updateMs: +updateMs.toFixed(2), quality: qName, pixelRatio: renderer.getPixelRatio(), software, people: people.length, built: people.filter(p => p.built).length, kit: kit.userData, clashFixes, clashes: countClashes() }; },
    resize,
    setSafeArea(area) { api.setInset(area); },
    dispose() {
      disposed = true; cancelAnimationFrame(raf); if (ro) ro.disconnect();
      unbindInput();
      clearPeople(); setVignette('none'); bubbles.dispose(); post.dispose(); renderer.dispose();
    },
  };

  function setReactionInternal(res, animate) {
    const p = byId.get(res.id); if (!p) return;
    p.res = { ...p.res, ...res };
    const stance = ['support', 'neutral', 'oppose'].includes(res.stance) ? res.stance : 'pending';
    const confused = !!res.confused_by && stance !== 'pending';
    if (stance === p.stance && confused === p.confused) return;
    bubbles.setPin(p.id, stance);
    if (animate && stance !== 'pending' && stance !== p.stance) bubbles.react(p.id, stance, p.res.reaction, T);
    const fromC = p.disc.to;
    p.stance = stance; p.confused = confused;
    const arriving = p.mv && T < p.moveT0 + p.mv.dur;
    const t0 = arriving ? p.moveT0 + p.mv.dur : T;
    p.disc = { from: animate || arriving ? fromC : STANCE_COLOURS[stance], to: STANCE_COLOURS[stance], t0: animate || arriving ? t0 : T - 10, dur: 0.7 };
    p.reactT0 = animate && stance !== 'pending' ? t0 : null;
    applyPose(p, animate && !arriving);
    if (confused && !p.mark) { p.mark = new THREE.Sprite(qMark); p.mark.scale.setScalar(0.34); p.mark.renderOrder = 5; scene.add(p.mark); }
    if (!confused && p.mark) { scene.remove(p.mark); p.mark = null; }
  }

  applyLook();
  goCamera('wide', true);
  frame();
  ready = true;
  setTimeout(() => { readyEmitted = true; emit('ready'); }, 0);
  raf = requestAnimationFrame(loop);
  return api;
}
