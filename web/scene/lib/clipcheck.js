// Clipping check. Samples the skinned vertices of hands, forearms, bag, hair and the held phone (and, when
// seated, the pelvis and thighs) and tests them against simple body volumes built from the rig: an elliptic
// torso and pelvis following the skin's lathe profiles, an ellipsoid head, capsules for neck and limbs, a box
// for each palm, plus optional world solids (bench seat and back). Volumes use the inscribed radius of the
// faceted geometry, so a vertex lying on a facet is not counted. Reports the deepest penetration per pair.
import * as THREE from '../../vendor/three/build/three.module.js';

const v3 = () => new THREE.Vector3();
const lerpTab = (tab, y) => { // tab: [[r, y], ...] sorted by y
  if (y < tab[0][1] || y > tab[tab.length - 1][1]) return 0;
  for (let i = 1; i < tab.length; i++) if (y <= tab[i][1]) { const [r0, y0] = tab[i - 1], [r1, y1] = tab[i]; return y1 === y0 ? Math.max(r0, r1) : r0 + (r1 - r0) * (y - y0) / (y1 - y0); }
  return 0;
};
const INSCRIBED = Math.cos(Math.PI / 8); // 8-sided lathes and limbs

function capsule(name, a, b, r0, r1, owner) {
  const ab = b.clone().sub(a), L2 = ab.lengthSq();
  return { name, owner, depth(p) {
    const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / L2));
    const r = (r0 + (r1 - r0) * t) * INSCRIBED, dd = p.distanceTo(a.clone().addScaledVector(ab, t));
    return r - dd;
  } };
}
function profileVol(name, bone, tab, zs, owner) { // lathe profile in the bone's frame, x radius r, z radius r*zs
  return { name, owner, depth(p) {
    const l = bone.worldToLocal(p.clone()), r = lerpTab(tab, l.y) * INSCRIBED;
    if (r <= 0) return -1;
    const q = Math.hypot(l.x / r, l.z / (r * zs));
    return (1 - q) * r * zs;
  } };
}
function ellipsoid(name, bone, c, ax, owner) {
  return { name, owner, depth(p) {
    const l = bone.worldToLocal(p.clone()).sub(c);
    const q = Math.hypot(l.x / ax[0], l.y / ax[1], l.z / ax[2]);
    return (1 - q) * Math.min(...ax);
  } };
}
function box(name, toLocal, half, center, owner) { // toLocal: Matrix4 world -> box frame
  return { name, owner, depth(p) {
    const l = p.clone().applyMatrix4(toLocal).sub(center);
    return Math.min(half[0] - Math.abs(l.x), half[1] - Math.abs(l.y), half[2] - Math.abs(l.z));
  } };
}

export function bodyVolumes(rig, vol) {
  const B = rig.bones, d = rig.dims, W = b => b.getWorldPosition(v3()), out = [];
  const tp = vol.tp.map(([r, y]) => [r, y]).filter(([, y], i, a) => i === 0 || y >= a[i - 1][1]);
  out.push(profileVol('torso', B.spine, tp.slice(1, -1), vol.zS, 'body'));
  out.push(profileVol('pelvis', B.hips, [[vol.hx * 0.75, -0.11], [vol.hx, -0.03], [vol.hx, 0.06]], vol.hz, 'body'));
  out.push(ellipsoid('head', B.head, new THREE.Vector3(0, vol.head.hy, 0), [vol.head.a * 0.97, vol.head.b * 0.97, vol.head.c * 0.95], 'head'));
  out.push(capsule('neck', W(B.neck), B.neck.localToWorld(new THREE.Vector3(0, d.neck + 0.02, 0)), vol.neckR, vol.neckR, 'body'));
  for (const S of ['P', 'N']) {
    out.push(capsule('upper' + S, W(B['upper' + S]), W(B['fore' + S]), ...vol.upperR, 'arm' + S));
    out.push(capsule('fore' + S, W(B['fore' + S]), W(B['hand' + S]), ...vol.foreR, 'arm' + S));
    // the top of the thigh sits inside the pelvis; the visible thigh starts about 7 cm down the bone
    const t0 = W(B['thigh' + S]), t1 = W(B['shin' + S]);
    out.push(capsule('thigh' + S, t0.clone().lerp(t1, 0.07 / t0.distanceTo(t1)), t1, ...vol.thighR, 'leg' + S));
    out.push(capsule('shin' + S, W(B['shin' + S]), W(B['foot' + S]), ...vol.shinR, 'leg' + S));
    const [t, l, w] = vol.palm;
    out.push(box('palm' + S, B['hand' + S].matrixWorld.clone().invert(), [t / 2, l / 2, w / 2], new THREE.Vector3(0, -l / 2, 0), 'arm' + S));
  }
  return out;
}

// which volumes each sample class is tested against
function targets(cls, side) {
  const o = side === 'P' ? 'N' : 'P';
  switch (cls) {
    case 'hand': return ['torso', 'pelvis', 'head', 'neck', 'thighP', 'thighN', 'upper' + side, 'upper' + o, 'fore' + o, 'palm' + o];
    case 'fore': return ['torso', 'pelvis', 'head', 'neck', 'thighP', 'thighN', 'upper' + o, 'fore' + o, 'palm' + o];
    case 'bag': return ['upperP', 'upperN', 'foreP', 'foreN', 'palmP', 'palmN', 'thighP', 'thighN'];
    case 'hair': return ['torso', 'neck', 'upperP', 'upperN', 'foreP', 'foreN', 'palmP', 'palmN'];
    case 'phone': return ['torso', 'pelvis', 'head', 'neck', 'thighP', 'thighN', 'palmP'];
    case 'seat': return ['bench', 'benchBack'];
  }
  return [];
}

// classify a vertex range: explicit tags from the skin, otherwise by bone name (round-three skins)
function classify(r) {
  if (['hair', 'bag', 'phone'].includes(r.tag)) return [r.tag, null];
  const m = /^(hand|fore|t|f)([PN])/.exec(r.bone || '');
  if (m) return [m[1] === 'fore' ? 'fore' : 'hand', m[2]];
  if (r.tag === 'hand') return ['hand', r.bone.includes('P') ? 'P' : 'N'];
  if (['hips', 'thighP', 'thighN'].includes(r.bone)) return ['seat', null];
  return [null, null];
}

// rig: posed; mesh: its SkinnedMesh; ranges: [{tag, bone, start, count}]; vol: skin volumes; solids: extra
// volumes (e.g. bench) as {name, depth(p)}. Returns {worst: {pair: mm}, max}.
export function checkRig(rig, mesh, ranges, vol, o = {}) {
  rig.root.updateMatrixWorld(true);
  const vols = bodyVolumes(rig, vol).concat(o.solids || []);
  const byName = Object.fromEntries(vols.map(v => [v.name, v]));
  const pos = mesh.geometry.attributes.position, p = v3();
  const worst = {};
  const sitting = !!o.sitting;
  for (const r of ranges) {
    const [cls, side] = classify(r);
    if (!cls || (cls === 'seat' && !sitting)) continue;
    if (o.only && !o.only.includes(cls)) continue;
    const tg = targets(cls, side).map(n => byName[n]).filter(Boolean);
    if (!tg.length) continue;
    const stride = cls === 'hair' ? 3 : 1;
    for (let i = r.start; i < r.start + r.count; i += stride) {
      p.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, p); mesh.localToWorld(p);
      for (const v of tg) {
        const dpt = v.depth(p);
        if (dpt > 0) { const key = `${cls}${side || ''}>${v.name}`; worst[key] = Math.max(worst[key] || 0, dpt); }
      }
    }
  }
  const mm = Object.fromEntries(Object.entries(worst).map(([k2, v]) => [k2, Math.round(v * 1000)]));
  return { worst: mm, max: Math.max(0, ...Object.values(mm)) };
}

// a bench as two world boxes (seat slab and back), from its placement and dimensions
export function benchSolids(x, z, yaw, o = {}) {
  const seat = o.seat ?? 0.43, depth = o.depth ?? 0.42, back = o.back ?? true;
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z), inv = m.clone().invert();
  const out = [box('bench', inv, [1, 0.03, depth / 2], new THREE.Vector3(0, seat - 0.03, (o.front ?? 0.2) - depth / 2), 'world')];
  if (back) out.push(Object.assign(box('benchBack', inv, [1, 0.2, 0.025], new THREE.Vector3(0, seat + 0.28, (o.front ?? 0.2) - depth - 0.02), 'world')));
  return out;
}
