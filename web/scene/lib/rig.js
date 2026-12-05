// Round-four rig: the lib2 bone tree plus finger bones (two per finger, two for the thumb), arms placed by
// two-bone IK from hand targets, explicit wrist orientation, legs by IK from foot targets, weight shift
// (hips shift and roll over the standing leg, shoulders counter-tilt) and a shaped neck (forward angle).
// Hand shape is pose state: it sets finger bone angles, so it changes without a rebuild.
import * as THREE from '../../vendor/three/build/three.module.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0);
export const EXPRESSIONS = ['neutral', 'happy', 'angry', 'sceptical', 'confused'];
const BUILD = { slim: 0.9, average: 1, broad: 1.14 };
export const GIRTH = 1.06; // the hybrid skin's girth factor; body-contact targets scale with it
export const FINGERS = 4;

export function dims(spec) {
  const h = spec.height, bw = BUILD[spec.build] || 1, k = h / 1.7;
  return {
    h, bw, k, hipY: 0.51 * h, thigh: 0.245 * h, shin: 0.235 * h, ankle: 0.035 * h, torso: 0.3 * h, neck: 0.03 * h,
    upper: 0.17 * h, fore: 0.145 * h, shoulderW: 0.112 * h * bw, hipW: 0.052 * h * bw,
    // hand: palm length, finger knuckle offsets across the palm (+z = thumb side), finger segment lengths
    palm: 0.086 * k, palmW: 0.08 * k, palmT: 0.027 * k,
    fz: [0.028, 0.0095, -0.0095, -0.027].map(v => v * k), fy: [0.003, 0, 0.003, 0.012].map(v => v * k),
    fl: [[0.042, 0.04], [0.047, 0.044], [0.044, 0.04], [0.034, 0.031]].map(a => a.map(v => v * k)),
    tl: [0.042 * k, 0.036 * k],
  };
}

// Hand shapes: per finger [proximal curl, distal curl] (index, middle, ring, little), spread, thumb direction
// in hand space (x toward the palm side), thumb bend.
export const HANDS = {
  relaxed: { c: [[0.28, 0.42], [0.36, 0.5], [0.44, 0.55], [0.52, 0.6]], spread: 0.04, thumb: [0.35, -0.75, 0.55], tb: 0.25 },
  point: { c: [[0.0, 0.04], [1.5, 1.65], [1.55, 1.65], [1.55, 1.6]], spread: 0, thumb: [0.75, -0.45, 0.35], tb: 0.7 },
  fist: { c: [[1.5, 1.7], [1.55, 1.7], [1.55, 1.7], [1.55, 1.65]], spread: 0, thumb: [0.8, -0.4, 0.4], tb: 0.8 },
  open: { c: [[0.03, 0.03], [0.02, 0.03], [0.04, 0.03], [0.06, 0.04]], spread: 0.13, thumb: [0.05, -0.55, 0.85], tb: 0.05 },
  hold: { c: [[0.25, 1.35], [0.25, 1.4], [0.3, 1.4], [0.35, 1.4]], spread: 0.02, thumb: [0.45, -0.55, 0.7], tb: 0.25 },
  strap: { c: [[1.2, 1.3], [1.3, 1.35], [1.35, 1.4], [1.4, 1.4]], spread: 0, thumb: [0.6, -0.6, 0.45], tb: 0.5 },
};
HANDS.flat = HANDS.open;

// Arm targets: t = wrist position, pole = elbow direction, palm = palm normal, fdir = finger direction.
// x is mirrored per side (positive = outward). Spaces: 'spine' (moves with the torso, metres for a 1.7 m
// average build, scaled by height and build), 'hips' (hip joint, root orientation), 'head' (head bone),
// 'rail' (x scaled, y absolute rail height + t.y, z = rail distance + t.z).
const idleP = { t: [0.25, 0.0, 0.05], pole: [0.25, 0, -1], palm: [-1, 0, 0.15] };
const idleN = { t: [0.245, 0.02, 0.08], pole: [0.25, 0, -1], palm: [-1, 0, 0.25] };
const onHip = { space: 'hips', t: [0.17, 0.15, -0.03], pole: [1, 0.1, -0.25], palm: [-1, 0, 0.05], fdir: [-0.12, -0.55, 0.8] };
const toChin = { space: 'head', t: [0.015, -0.13, 0.2], pole: [0.45, -1, 0.25], palm: [0, 0.1, -1], fdir: [0, 1, 0.1] };
const L_W = { t: [0.08, 0, 0] }, L_F = { t: [0.15, 0, 0.1] }; // weight leg under the body, free leg out and forward
const legs = (w = 'P') => (w === 'P' ? { P: L_W, N: L_F } : { P: L_F, N: L_W });
const sitLegs = { P: { t: [0.12, 0, 0.47], pole: [0, 0.4, 1] }, N: { t: [0.11, 0, 0.42], pole: [0, 0.4, 1] } };

export const POSES = {
  idle: { arms: { P: idleP, N: idleN }, hands: { P: 'relaxed', N: 'relaxed' }, legs: legs('P'), weight: 'P' },
  idle2: { arms: { P: { ...idleP, t: [0.245, 0.03, 0.1] }, N: idleP }, hands: { P: 'relaxed', N: 'relaxed' }, legs: legs('N'), weight: 'N', head: [0.05, 0, 0] },
  hips: { arms: { P: onHip, N: onHip }, hands: { P: 'open', N: 'open' }, legs: { P: { t: [0.13, 0, 0] }, N: { t: [0.13, 0, 0.02] } }, weight: 'P' },
  crossed: {
    arms: {
      P: { t: [-0.035, 0.31, 0.22], pole: [1, -0.5, 0.25], palm: [-0.1, -0.5, -1], fdir: [-1, 0.1, 0.15] },
      N: { t: [0.0, 0.175, 0.16], pole: [1, -0.6, 0.15], palm: [0, -0.2, -1], fdir: [-0.85, -0.1, 0.0] },
    },
    hands: { P: 'strap', N: 'strap' }, legs: legs('N'), weight: 'N', spine: [-0.04, 0, 0],
  },
  point: {
    arms: { P: onHip, N: { t: [0.3, 0.53, 0.44], pole: [0.3, -1, 0], palm: [-1, 0, 0], fdir: [0.3, 0.06, 1] } },
    hands: { P: 'open', N: 'point' }, legs: { P: { t: [0.1, 0, -0.06] }, N: { t: [0.12, 0, 0.16] } }, weight: 'P', spine: [0.08, 0.1, 0],
  },
  facepalm: {
    arms: { P: idleP, N: { space: 'head', t: [0.0, 0.03, 0.175], pole: [0.6, -1, 0.1], palm: [0, 0, -1], fdir: [-0.05, 1, -0.1] } },
    hands: { P: 'relaxed', N: 'open' }, legs: legs('P'), weight: 'P', head: [0.3, 0, 0],
  },
  shrug: { arms: { P: { t: [0.33, 0.22, 0.2], pole: [0.3, -1, -0.6], palm: [0.15, 1, 0.1], fdir: [0.45, 0.1, 1] }, N: { t: [0.33, 0.22, 0.2], pole: [0.3, -1, -0.6], palm: [0.15, 1, 0.1], fdir: [0.45, 0.1, 1] } }, hands: { P: 'open', N: 'open' }, legs: legs('N'), weight: 'N', head: [0, 0, -0.1] },
  chin: { arms: { P: idleP, N: toChin }, hands: { P: 'relaxed', N: 'fist' }, legs: legs('N'), weight: 'N', head: [0.05, 0, -0.1] },
  scratch: { arms: { P: idleP, N: { space: 'head', t: [0.19, 0.1, -0.03], pole: [1, 0.1, 0], palm: [-1, 0, 0], fdir: [-0.2, 1, -0.15] } }, hands: { P: 'relaxed', N: 'relaxed' }, legs: legs('P'), weight: 'P', head: [0, 0, 0.1] },
  armsUp: { arms: { P: { t: [0.42, 0.98, 0.1], pole: [1, 0, -0.2], palm: [-0.4, 0, 1], fdir: [0.1, 1, 0] }, N: { t: [0.42, 0.98, 0.1], pole: [1, 0, -0.2], palm: [-0.4, 0, 1], fdir: [0.1, 1, 0] } }, hands: { P: 'fist', N: 'fist' }, legs: { P: L_W, N: { t: [0.11, 0, 0.02] } }, weight: 'P', head: [-0.15, 0, 0] },
  armsHalf: { arms: { P: { t: [0.31, 0.4, 0.3], pole: [0.5, -1, -0.2], palm: [0.1, 0.2, 1], fdir: [0.15, 1, 0.1] }, N: { t: [0.3, 0.36, 0.3], pole: [0.5, -1, -0.2], palm: [0.1, 0.2, 1], fdir: [0.15, 1, 0.1] } }, hands: { P: 'open', N: 'open' }, legs: legs('N'), weight: 'N', spine: [-0.06, 0, 0], head: [-0.06, 0, 0] },
  clap: { arms: { P: { t: [0.035, 0.34, 0.31], pole: [0.6, -1, -0.2], palm: [-1, 0, 0], fdir: [-0.15, 0.45, 1] }, N: { t: [0.035, 0.335, 0.31], pole: [0.6, -1, -0.2], palm: [-1, 0, 0], fdir: [-0.15, 0.45, 1] } }, hands: { P: 'open', N: 'open' }, legs: legs('P'), weight: 'P' },
  phone: { arms: { P: idleP, N: { t: [0.05, 0.31, 0.29], pole: [0.4, -1, -0.3], palm: [0.05, 0.85, -0.5], fdir: [-0.25, 0.35, 0.9] } }, hands: { P: 'relaxed', N: 'hold' }, legs: legs('P'), weight: 'P', prop: 'phone', gazePhone: true },
  read: { arms: { P: idleP, N: toChin }, hands: { P: 'relaxed', N: 'fist' }, legs: legs('P'), weight: 'P', spine: [0.06, 0, 0] },
  handChest: { arms: { P: { t: [0.05, 0.25, 0.16], pole: [0.8, -1, 0.1], palm: [0, 0, -1], fdir: [-0.5, 0.75, 0] }, N: idleN }, hands: { P: 'open', N: 'relaxed' }, legs: legs('N'), weight: 'N', spine: [-0.05, 0, 0], head: [-0.05, 0, 0] },
  waitStrap: { arms: { P: { t: [0.11, 0.33, 0.15], pole: [0.6, -1, -0.2], palm: [-0.3, 0, -1], fdir: [0, 1, 0] }, N: idleN }, hands: { P: 'strap', N: 'relaxed' }, legs: legs('P'), weight: 'P' },
  leanRail: {
    arms: { P: { space: 'rail', t: [0.17, 0.045, 0.06], pole: [0.3, -1, -0.1], palm: [-0.4, -1, 0], fdir: [0, -0.7, 0.7] }, N: { space: 'rail', t: [0.15, 0.045, 0.07], pole: [0.3, -1, -0.1], palm: [-0.4, -1, 0], fdir: [-0.1, -0.7, 0.7] } },
    hands: { P: 'relaxed', N: 'relaxed' }, legs: { P: { t: [0.1, 0, -0.08] }, N: { t: [0.12, 0, 0.06] } }, weight: 'P', spine: [0.3, 0, 0],
  },
  sitSlump: { arms: { P: { space: 'hips', t: [0.14, 0.135, 0.33], pole: [0.4, -0.3, -1], palm: [0, -1, 0], fdir: [0, -0.25, 1] }, N: { space: 'hips', t: [0.135, 0.135, 0.31], pole: [0.4, -0.3, -1], palm: [0, -1, 0], fdir: [0, -0.25, 1] } }, hands: { P: 'relaxed', N: 'relaxed' }, legs: sitLegs, spine: [0.3, 0, 0], sit: true },
  sitUpright: { arms: { P: { space: 'hips', t: [0.13, 0.13, 0.22], pole: [0.3, -0.2, -1], palm: [0, -1, 0], fdir: [0, -0.2, 1] }, N: { space: 'hips', t: [0.13, 0.13, 0.2], pole: [0.3, -0.2, -1], palm: [0, -1, 0], fdir: [0, -0.2, 1] } }, hands: { P: 'relaxed', N: 'relaxed' }, legs: sitLegs, spine: [0.02, 0, 0], sit: true },
  sitPhone: { arms: { P: { space: 'hips', t: [0.14, 0.13, 0.24], pole: [0.3, -0.2, -1], palm: [0, -1, 0], fdir: [0, -0.2, 1] }, N: { space: 'hips', t: [0.06, 0.33, 0.33], pole: [0.4, -1, -0.4], palm: [0.05, 0.85, -0.5], fdir: [-0.25, 0.35, 0.9] } }, hands: { P: 'relaxed', N: 'hold' }, legs: sitLegs, spine: [0.16, 0, 0], sit: true, prop: 'phone', gazePhone: true },
};
// presenting the N hand in front of the chest (hand-shape study)
POSES.present = { arms: { P: idleP, N: { t: [0.16, 0.33, 0.4], pole: [0.5, -1, -0.3], palm: [0.6, 0.3, 0.75], fdir: [0.1, 0.75, 0.6] } }, hands: { P: 'relaxed', N: 'relaxed' }, legs: legs('P'), weight: 'P' };
// pointing with the P arm: the mirror of 'point'
POSES.pointP = { ...POSES.point, arms: { P: POSES.point.arms.N, N: POSES.point.arms.P }, hands: { P: 'point', N: 'open' }, legs: { P: POSES.point.legs.N, N: POSES.point.legs.P }, weight: 'N', spine: [0.08, -0.1, 0] };
// Speaking poses, one per stance. Arms marked `beat` move with the speech rhythm (see `motion.talk`): `beat`
// is the target offset at a full beat, in the arm's space.
POSES.talkSupport = {
  arms: { P: { t: [0.2, 0.2, 0.3], pole: [0.5, -1, -0.3], palm: [0.3, 0.8, 0.3], fdir: [0.25, 0.3, 1], beat: [0.04, 0.05, 0.03] }, N: { t: [0.19, 0.18, 0.31], pole: [0.5, -1, -0.3], palm: [0.3, 0.8, 0.3], fdir: [0.25, 0.3, 1], beat: [0.05, 0.04, 0.04] } },
  hands: { P: 'open', N: 'open' }, legs: legs('P'), weight: 'P', head: [-0.04, 0, 0],
};
POSES.talkNeutral = {
  arms: { P: idleP, N: { t: [0.17, 0.22, 0.3], pole: [0.5, -1, -0.3], palm: [0.6, 0.45, 0.6], fdir: [0.15, 0.55, 0.8], beat: [0.04, 0.05, 0.03] } },
  hands: { P: 'relaxed', N: 'relaxed' }, legs: legs('N'), weight: 'N',
};
POSES.talkOppose = {
  arms: { P: onHip, N: { t: [0.16, 0.24, 0.33], pole: [0.5, -1, -0.2], palm: [-1, 0, 0.1], fdir: [0.1, 0.25, 1], beat: [0, -0.09, 0.02] } },
  hands: { P: 'open', N: 'flat' }, legs: legs('P'), weight: 'P', spine: [0.04, 0, 0],
};
// A paddle-less rally stance; `swing` is the arm's target offset at a full forehand (see `motion.swing`).
POSES.rally = {
  arms: { P: { t: [0.3, 0.18, 0.22], pole: [0.6, -1, -0.3], palm: [-0.3, 0.2, 1], fdir: [0.4, 0.3, 1], swing: [-0.12, 0.2, 0.32] }, N: { t: [0.2, 0.16, 0.24], pole: [0.5, -1, -0.3], palm: [-1, 0, 0.2] } },
  hands: { P: 'fist', N: 'relaxed' }, legs: { P: { t: [0.16, 0, 0.1] }, N: { t: [0.16, 0, -0.08] } }, weight: 'P', spine: [0.12, 0, 0],
};
// Walking arms: hanging close to the body; the swing is added from the walk phase.
const WALK_ARM = { t: [0.235, 0.02, 0.02], pole: [0.25, 0, -1], palm: [-1, 0, 0.2] };

export function makeRig(spec) {
  const d = dims(spec);
  const root = new THREE.Group();
  const B = {}, list = [];
  const bone = (name, parent, x, y, z) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); (parent || root).add(b); B[name] = b; list.push(b); return b; };
  bone('hips', null, 0, d.hipY, 0);
  bone('spine', B.hips, 0, 0, 0);
  bone('neck', B.spine, 0, d.torso, 0);
  bone('head', B.neck, 0, d.neck, 0);
  bone('face', B.head, 0, 0, 0);
  for (const e of EXPRESSIONS) bone('expr_' + e, B.face, 0, 0, 0);
  bone('prop', null, 0, 0, 0);
  bone('bag', B.hips, 0, 0, 0);
  for (const [s, S] of [[1, 'P'], [-1, 'N']]) {
    bone('upper' + S, B.spine, s * d.shoulderW, d.torso * 0.92, 0);
    bone('fore' + S, B['upper' + S], 0, -d.upper, 0);
    bone('hand' + S, B['fore' + S], 0, -d.fore, 0);
    for (let i = 0; i < FINGERS; i++) {
      bone(`f${S}${i}a`, B['hand' + S], 0, -d.palm + d.fy[i], d.fz[i]);
      bone(`f${S}${i}b`, B[`f${S}${i}a`], 0, -d.fl[i][0], 0);
    }
    bone('t' + S + 'a', B['hand' + S], -s * 0.006 * d.k, -0.02 * d.k, 0.03 * d.k);
    bone('t' + S + 'b', B['t' + S + 'a'], 0, -d.tl[0], 0);
    bone('thigh' + S, B.hips, s * d.hipW, 0, 0);
    bone('shin' + S, B['thigh' + S], 0, -d.thigh, 0);
    bone('foot' + S, B['shin' + S], 0, -d.shin, 0);
  }
  const rig = { spec, root, bones: B, list, dims: d, idle: 0 };
  root.position.set(spec.place.x, 0, spec.place.z); root.rotation.y = spec.place.yaw;
  return rig;
}

// ---- helpers in root space (the rig's own frame, so place and yaw do not matter) ----
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function rootInv(rig) { return rig.root.matrixWorld.clone().invert(); }
function rq(rig, bone, inv) { _m.multiplyMatrices(inv, bone.matrixWorld).decompose(_p, _q, _s); return _q.clone(); }
function rp(rig, bone, inv) { return bone.getWorldPosition(V(0, 0, 0)).applyMatrix4(inv); }
function setRootQ(bone, parentQ, q) { bone.quaternion.copy(parentQ.clone().invert().multiply(q)); }
function aimQ(dir) { return new THREE.Quaternion().setFromUnitVectors(DOWN, dir.clone().normalize()); }
// orientation with local -y along `down` and local x along `xAxis` (orthogonalised)
function basisQ(down, xAxis) {
  const y = down.clone().normalize().negate();
  const x = xAxis.clone().addScaledVector(y, -xAxis.dot(y)); if (x.lengthSq() < 1e-8) x.set(1, 0, 0); x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
// two-bone IK: returns the elbow (or knee) position
function ik(S, T, a, b, pole) {
  const u = T.clone().sub(S); let dist = u.length(); u.normalize();
  dist = Math.min(Math.max(dist, Math.abs(a - b) + 1e-3), (a + b) * 0.9995);
  const ca = (a * a + dist * dist - b * b) / (2 * a * dist), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const p = pole.clone().addScaledVector(u, -pole.dot(u)); if (p.lengthSq() < 1e-8) p.set(0, 0, 1); p.normalize();
  return S.clone().addScaledVector(u, a * ca).addScaledVector(p, a * sa);
}

// Motion layered on a pose, all a pure function of `t` and the figure's seed:
//   walk  0..1 weight of the walk cycle; phase (radians, one cycle = two steps) and stride (metres covered
//         per cycle). Feet are placed from the phase, so a caller that advances phase by 2*PI*distance/stride
//         keeps planted feet still on the ground.
//   idle  0..1 standing life: weight shifts, head turns, an occasional hand movement.
//   talk  0..1 speaking: head nods and the pose's `beat` arms moving with a speech rhythm.
//   swing -1..1 backswing to follow-through for arms with a `swing` offset (the rally pose).
export const MOTION_NONE = { walk: 0, phase: 0, stride: 1.4, idle: 0, talk: 0, swing: 0 };
const frac = x => x - Math.floor(x);
const sstep = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const ARM_TMP = { P: { t: [0, 0, 0], pole: [0, 0, 0], palm: [0, 0, 0], fdir: [0, 0, 0], space: 'spine' }, N: { t: [0, 0, 0], pole: [0, 0, 0], palm: [0, 0, 0], fdir: [0, 0, 0], space: 'spine' } };
const WALK_TMP = { P: { t: [0, 0, 0], pole: WALK_ARM.pole, palm: WALK_ARM.palm }, N: { t: [0, 0, 0], pole: WALK_ARM.pole, palm: WALK_ARM.palm } };
const _sq = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], _qb = new THREE.Quaternion();
const lerp3 = (out, a, b, w) => { out[0] = a[0] + (b[0] - a[0]) * w; out[1] = a[1] + (b[1] - a[1]) * w; out[2] = a[2] + (b[2] - a[2]) * w; return out; };

// Apply pose, expression, gaze and hand shapes. `t` drives idle motion (breathing, sway); `mo` adds walking,
// idle gestures and talking (see MOTION_NONE).
export function setState(rig, st = {}, t = 0, mo = MOTION_NONE) {
  const spec = rig.spec; Object.assign(spec.state, st);
  const S = spec.state, P = POSES[S.pose] || POSES.idle, d = rig.dims, B = rig.bones, k = d.k, bw = d.bw * GIRTH;
  const ph = (spec.seed % 1000) / 159, ph2 = (spec.seed % 773) / 123, ph3 = (spec.seed % 619) / 98;
  const breathe = Math.sin(t * 1.6 + ph), sway = Math.sin(t * 0.7 + ph);
  const w = mo.walk || 0, still = 1 - w, wph = mo.phase || 0;
  const sit = P.sit && w < 0.5;
  const idle = sit ? 0 : (mo.idle || 0) * still, talk = (mo.talk || 0) * still;
  // speech rhythm: phrases (envelope) of quick beats; nods follow the beats
  const env = talk ? sstep(-0.3, 0.6, Math.sin(t * 0.9 + ph2)) : 0;
  const beat = talk * env * Math.pow(0.5 + 0.5 * Math.sin(t * 4.3 + ph3), 2);
  // idle: a slow weight shift, held glances to either side, now and then a hand lifted
  const shift = idle * Math.sin(t * (0.45 + 0.1 * (ph % 1)) + ph2);
  const glance = idle * Math.max(-1, Math.min(1, 1.8 * Math.sin(t * 0.29 + ph) * Math.sin(t * 0.13 + ph3)));
  const lift = idle * Math.pow(Math.max(0, Math.sin(t * 0.21 + ph3 * 1.7)), 6);
  const ws = (P.weight === 'P' ? 1 : P.weight === 'N' ? -1 : 0) * still;
  rig.root.updateMatrixWorld(true);
  const inv = rootInv(rig);

  // hips: shift over the standing leg and roll so the free side drops; walking, sway over the planted foot
  const wsway = w * Math.sin(wph);
  B.hips.position.set(ws * 0.022 * k + 0.008 * sway + 0.014 * k * shift + 0.022 * k * wsway, d.hipY, 0);
  B.hips.rotation.set(0, w * 0.12 * Math.cos(wph), ws * 0.045 + 0.03 * shift + 0.035 * wsway);
  const sp = P.spine || [0, 0, 0];
  B.spine.rotation.set(sp[0] * still + 0.012 * breathe + (spec.ageBand === 'older' ? 0.05 : 0) + w * 0.06 + 0.035 * beat, sp[1] * still - w * 0.16 * Math.cos(wph), (sp[2] - ws * 0.075) * still + 0.01 * sway - 0.045 * shift - 0.02 * wsway);
  B.spine.scale.set(1, 1 + 0.006 * breathe, 1 + 0.01 * breathe);
  B.neck.rotation.set(0.14, 0, 0); // the neck leans forward; the head takes it back
  const sh = P.shoulders || 0;
  for (const side of ['P', 'N']) B['upper' + side].position.y = d.torso * 0.92 + sh;

  // legs by IK. Sitting: hips on the seat. Standing: hips height chosen so the standing leg is almost straight.
  const legLen = d.thigh + d.shin;
  // walking feet: half the cycle planted (moving back at ground speed), half swinging forward and lifted
  const A = (mo.stride || 1.4) / 4;
  const footT = side => {
    const s = side === 'P' ? 1 : -1, L = P.legs[side];
    let x = s * L.t[0] * k * d.bw, y = d.ankle + L.t[1] * k, z = L.t[2] * k;
    if (w > 0) {
      const u = frac((wph + (side === 'N' ? Math.PI : 0)) / (2 * Math.PI));
      let wz, wy = 0;
      if (u < 0.5) wz = A * (1 - 4 * u);
      else { const v = (u - 0.5) * 2; wz = -A + 2 * A * (0.5 - 0.5 * Math.cos(Math.PI * v)); wy = 0.085 * k * Math.sin(Math.PI * v); }
      x += (s * 0.085 * k * d.bw - x) * w; y += wy * w; z += (wz - z) * w;
    }
    return V(x, y, z);
  };
  if (sit) {
    B.hips.position.y = (S.seat ?? 0.43) + 0.112;
    B.hips.rotation.x = -0.05;
  } else {
    rig.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const side of ['P', 'N']) {
      const hj = rp(rig, B['thigh' + side], inv), f = footT(side);
      const h = Math.hypot(hj.x - f.x, hj.z - f.z), want = Math.sqrt(Math.max(0.01, (legLen * 0.992) ** 2 - h * h));
      lowest = Math.min(lowest, f.y + want - (hj.y - B.hips.position.y));
    }
    B.hips.position.y = lowest;
  }
  rig.root.updateMatrixWorld(true);
  const hipsQ = rq(rig, B.hips, inv);
  for (const [s, side] of [[1, 'P'], [-1, 'N']]) {
    const L = P.legs[side], hj = rp(rig, B['thigh' + side], inv), f = footT(side);
    const pole = L.pole ? V(s * L.pole[0], L.pole[1], L.pole[2]) : V(s * 0.08, 0, 1);
    const knee = ik(hj, f, d.thigh, d.shin, pole);
    const qT = aimQ(knee.clone().sub(hj)); setRootQ(B['thigh' + side], hipsQ, qT);
    const qS = aimQ(f.clone().sub(knee)); setRootQ(B['shin' + side], qT, qS);
    setRootQ(B['foot' + side], qS, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * 0.1, 0)));
  }

  // head: gaze target (or the phone), then pose offset
  const ho = P.head || [0, 0, 0];
  const er = { angry: [0.08, 0, 0], sceptical: [-0.08, 0, 0.12], confused: [0, 0, 0.18], happy: [-0.06, 0, 0] }[S.expression] || [0, 0, 0];
  const aimHead = gazeWorld => {
    B.head.rotation.set(-0.14, 0, 0, 'YXZ');
    rig.root.updateMatrixWorld(true);
    let pitch = ho[0] - 0.14, yaw = ho[1], roll = ho[2];
    if (gazeWorld) {
      const l = B.neck.worldToLocal(gazeWorld.clone());
      yaw = Math.atan2(l.x, l.z); pitch = Math.atan2(-(l.y - 0.12 * k), Math.hypot(l.x, l.z));
      // hair that reaches the shoulders limits how far the head turns; the torso takes the rest
      // and a hand held to the face keeps the head nearly square to the body
      const lim = Math.min(['long', 'bob', 'scarf'].includes(spec.hair.style) ? 0.6 : 1.05, Object.values(P.arms).some(a => a.space === 'head') ? 0.35 : 9);
      if (Math.abs(yaw) > lim) { B.spine.rotation.y += (yaw - Math.sign(yaw) * lim) * 0.6 * still; yaw = Math.sign(yaw) * lim; }
      pitch = Math.max(-0.5, Math.min(0.85, pitch)); roll += ho[2] * 0.5;
    }
    // walking: eyes ahead and a little down; idle glances; nods on speech beats
    yaw = yaw * still + 0.38 * glance; pitch = pitch * still - 0.05 * w + 0.1 * beat - 0.03 * talk;
    roll = roll * still + 0.04 * glance;
    B.head.rotation.set(pitch + er[0] + 0.02 * Math.sin(t * 0.9 + ph), yaw + 0.03 * Math.sin(t * 0.43 + ph), roll + er[2], 'YXZ');
    rig.root.updateMatrixWorld(true);
  };
  aimHead(Array.isArray(S.gaze) ? V(...S.gaze) : null);

  // arms: spine/hips/rail space first, head space after the head is placed
  const armOrder = ['P', 'N'].sort((a, b) => (P.arms[a].space === 'head') - (P.arms[b].space === 'head'));
  const swing = (mo.swing || 0) * still;
  for (const side of armOrder) placeArmMo(rig, side, P.arms[side], inv, bw, w, wph, beat, lift, swing);
  if ((P.gazePhone || S.gaze === 'phone') && w < 0.5) {
    // look at the held phone
    const phoneAt = B.handN.localToWorld(V(0.016 * k, -(d.palm + 0.034 * k), 0.008 * k));
    aimHead(phoneAt);
    for (const side of armOrder) if (P.arms[side].space === 'head') placeArmMo(rig, side, P.arms[side], rootInv(rig), bw, w, wph, beat, lift, swing);
  }

  // hand shapes (pose default, overridable per person with state.hands); relaxed while walking
  for (const side of ['P', 'N']) setHand(rig, side, w >= 0.5 ? 'relaxed' : (S.hands && S.hands[side]) || (P.hands && P.hands[side]) || 'relaxed');

  // prop: the phone lies across the N fingers, screen facing out of the palm; the fingertips curl over its
  // far edge and the thumb holds the near edge. Put away while walking.
  const showPhone = (P.prop || S.phone) && w < 0.5;
  if (showPhone) {
    B.handN.add(B.prop);
    B.prop.position.set(0.016 * k, -(d.palm + 0.034 * k), 0.008 * k); B.prop.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY');
  } else if (B.prop.parent !== rig.root) rig.root.add(B.prop);
  B.prop.scale.setScalar(showPhone ? 1 : 0.0001);

  // bag: behind the N hip, clear of the thigh; when sitting, set down on the seat beside the hip
  const hx = (spec.fem ? 0.15 : 0.135) * bw * k, thighOut = d.hipW + 0.08 * k * bw;
  if (P.sit) { B.bag.position.set(-(hx + 0.3), -0.112 + 0.09, -0.1); B.bag.rotation.set(-0.06, 0.35, 0); }
  else { B.bag.position.set(-(Math.max(hx, thighOut) + 0.03), -0.05, -0.15); B.bag.rotation.set(0, 0.22, 0.04); }

  for (const e of EXPRESSIONS) B['expr_' + e].scale.setScalar(e === (S.expression || 'neutral') ? 1 : 0.0001);
  rig.root.updateMatrixWorld(true);
}

// Place an arm from the pose target with motion: speech beats and idle hand lifts offset spine-space targets;
// walking blends towards a swinging arm (target blend in spine space, bone blend from other spaces).
function placeArmMo(rig, side, A, inv, bw, w, wph, beat, lift, swing = 0) {
  const B = rig.bones, spineSpace = !A.space || A.space === 'spine';
  let src = A;
  if (spineSpace && (beat || lift || (swing && A.swing))) {
    src = ARM_TMP[side];
    src.t[0] = A.t[0]; src.t[1] = A.t[1]; src.t[2] = A.t[2];
    if (beat && A.beat) { src.t[0] += A.beat[0] * beat; src.t[1] += A.beat[1] * beat; src.t[2] += A.beat[2] * beat; }
    if (swing && A.swing) { src.t[0] += A.swing[0] * swing; src.t[1] += A.swing[1] * Math.abs(swing); src.t[2] += A.swing[2] * swing; }
    // idle: the N hand comes up and forward a little, then settles (only from a hanging arm)
    if (lift && side === 'N' && A.t[1] < 0.1) { src.t[0] -= 0.04 * lift; src.t[1] += 0.1 * lift; src.t[2] += 0.12 * lift; }
    src.pole = A.pole || WALK_ARM.pole; src.palm = A.palm || WALK_ARM.palm; src.fdir = A.fdir; src.space = 'spine';
  }
  if (w <= 0) { placeArm(rig, side, src, inv, bw); return; }
  // walk arm: swings opposite to the leg on its side (P forward when the N foot is forward)
  const sw = WALK_TMP[side], fwd = (side === 'P' ? -1 : 1) * Math.cos(wph);
  sw.t[0] = WALK_ARM.t[0]; sw.t[1] = WALK_ARM.t[1] + 0.035 * Math.max(0, fwd); sw.t[2] = WALK_ARM.t[2] + 0.13 * fwd;
  if (w >= 1) { placeArm(rig, side, sw, inv, bw); return; }
  if (spineSpace) {
    const m = ARM_TMP[side];
    if (m !== src) { m.t[0] = src.t[0]; m.t[1] = src.t[1]; m.t[2] = src.t[2]; }
    lerp3(m.t, m.t, sw.t, w);
    m.pole = src.pole || WALK_ARM.pole; m.palm = src.palm || WALK_ARM.palm; m.fdir = w < 0.5 ? src.fdir : undefined; m.space = 'spine';
    placeArm(rig, side, m, inv, bw); return;
  }
  const bones = [B['upper' + side], B['fore' + side], B['hand' + side]];
  placeArm(rig, side, src, inv, bw);
  for (let i = 0; i < 3; i++) _sq[i].copy(bones[i].quaternion);
  placeArm(rig, side, sw, inv, bw);
  for (let i = 0; i < 3; i++) { _qb.copy(bones[i].quaternion); bones[i].quaternion.copy(_sq[i]).slerp(_qb, w); }
}

function placeArm(rig, side, A, inv, bw) {
  const B = rig.bones, d = rig.dims, k = d.k, s = side === 'P' ? 1 : -1, S = rig.spec.state;
  rig.root.updateMatrixWorld(true);
  const space = A.space || 'spine';
  const mir = v => V(s * v[0], v[1], v[2]);
  let T, toRoot; // toRoot: rotation from the target space into root space
  if (space === 'head') {
    T = B.head.localToWorld(V(s * A.t[0] * k, A.t[1] * k, A.t[2] * k)).applyMatrix4(inv);
    toRoot = rq(rig, B.head, inv);
  } else if (space === 'hips') {
    const hp = rp(rig, B.hips, inv);
    T = hp.add(V(s * A.t[0] * k * bw, A.t[1] * k, A.t[2] * k)); toRoot = new THREE.Quaternion();
  } else if (space === 'rail') {
    T = V(s * A.t[0] * k * bw, (S.railH ?? 1.05) + A.t[1], (S.railD ?? 0.42) + A.t[2]); toRoot = new THREE.Quaternion();
  } else {
    T = B.spine.localToWorld(V(s * A.t[0] * k * bw, A.t[1] * k, A.t[2] * k * bw)).applyMatrix4(inv);
    toRoot = rq(rig, B.spine, inv);
  }
  const Sh = rp(rig, B['upper' + side], inv), spineQ = rq(rig, B.spine, inv);
  const pole = mir(A.pole || [0.3, 0, -1]).applyQuaternion(toRoot);
  const E = ik(Sh, T, d.upper, d.fore, pole);
  const qU = aimQ(E.clone().sub(Sh)); setRootQ(B['upper' + side], spineQ, qU);
  const fd = E.clone().sub(T).negate().normalize();
  const qF = basisQ(fd, pole.clone().multiplyScalar(s)); setRootQ(B['fore' + side], qU, qF);
  // wrist: fingers along fdir (default: the forearm), palm normal from the pose; local palm normal is -s x
  const fdir = A.fdir ? mir(A.fdir).applyQuaternion(toRoot).normalize() : fd;
  const palm = mir(A.palm || [-1, 0, 0]).applyQuaternion(toRoot);
  const qH = basisQ(fdir, palm.multiplyScalar(-s));
  setRootQ(B['hand' + side], qF, qH);
}

export function setHand(rig, side, shape) {
  const H = HANDS[shape] || HANDS.relaxed, B = rig.bones, s = side === 'P' ? 1 : -1;
  rig.handShape = rig.handShape || {}; rig.handShape[side] = shape;
  const spreadK = [-1, -0.35, 0.35, 1];
  for (let i = 0; i < FINGERS; i++) {
    const [a, b] = H.c[i];
    B[`f${side}${i}a`].quaternion.setFromEuler(new THREE.Euler(H.spread * spreadK[i], 0, -s * a, 'XZY'));
    B[`f${side}${i}b`].quaternion.setFromEuler(new THREE.Euler(0, 0, -s * b));
  }
  const td = V(s * -H.thumb[0], H.thumb[1], H.thumb[2]); // thumb x: positive toward the palm side (-s x)
  B['t' + side + 'a'].quaternion.copy(aimQ(td));
  B['t' + side + 'b'].quaternion.setFromEuler(new THREE.Euler(0, 0, -s * H.tb));
}

export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
