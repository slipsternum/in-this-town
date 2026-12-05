// Resident -> figure. Uses the run log's `age`, `sex`, `build` and `clothing`; when `build` or `clothing` is
// null (schema version 1) the same kind of values are derived from the resident id, so a resident always
// looks the same. Skin tone and hair are separate seeded draws from the id that depend on nothing else in
// the log (the log has no ethnicity and none is implied). Names are never used.
import { rng, hashSeed } from './lib/rng.js';

// Palette for stance discs. Blue, ochre and vermilion stay distinct for the common colour-vision deficiencies
// (they differ in hue and in lightness), and avoid the green/amber/red traffic-light reading.
export const STANCE_COLOURS = { support: '#3d7cc9', neutral: '#d9b443', oppose: '#d2583a', pending: '#a4a29b' };

const SKIN = ['#f1d5bb', '#e7bf9c', '#d6a57e', '#c48d66', '#ad7650', '#94603e', '#7a4c31', '#5f3d29'];
const HAIR_DARK = ['#16110e', '#1d1612', '#241913', '#33241a', '#3f2c1f', '#4d3221'];
const HAIR_GREY = ['#8a8580', '#a29d96', '#b5b1aa', '#d6d2cb', '#55504b', '#6d6862'];
const MUTED_TOPS = ['#34506f', '#8fa9bf', '#b9735c', '#e6e0d0', '#7a9a86', '#3b3e55', '#c9a27c', '#5d5470', '#9a6670', '#2e3340', '#8892a2', '#f0eee8', '#b2a49c', '#4b6e63', '#7d6b55', '#a7b59a'];
const MUTED_BOTTOMS = ['#2c3a52', '#353535', '#b6a88e', '#46495f', '#4b5a73', '#62674f', '#767676', '#8b7f6a', '#d3cbb8'];
const SHOES = { sneakers: ['#ecebe6', '#d9d7d0', '#3a3a3c', '#7d8790'], sandals: ['#5e4029', '#2f2a26', '#8a6a4e'], loafers: ['#4a3324', '#2b2420', '#6b4a32'], flats: ['#2b2420', '#c9b8a0', '#5a4a44'] };
const TOPS = ['tee', 'polo', 'oxford_shirt', 'linen_shirt', 'knit', 'light_jacket', 'blouse'];
const BOTTOMS = ['jeans', 'chinos', 'shorts', 'trousers', 'midi_skirt'];

const pickR = (r, a) => a[Math.floor(r() * a.length) % a.length];

// Derive build {height_m, frame} from sex, age and the id.
export function deriveBuild(res) {
  const r = rng(hashSeed(res.id, 'build'));
  const fem = isFem(res);
  const age = res.age ?? 40;
  const h = (fem ? 1.585 : 1.70) + (r() + r() - 1) * 0.07 - (age >= 65 ? 0.03 : 0);
  const f = r();
  return { height_m: Math.round(h * 100) / 100, frame: f < 0.28 ? 'slim' : f < 0.8 ? 'medium' : 'broad' };
}

// Derive clothing {top, bottom, footwear, top_colour, bottom_colour} from sex, age and the id.
export function deriveClothing(res) {
  const r = rng(hashSeed(res.id, 'clothing'));
  const fem = isFem(res), age = res.age ?? 40, older = age >= 60;
  const top = pickR(r, fem ? ['tee', 'blouse', 'tee', 'linen_shirt', 'knit', 'blouse', 'polo', 'light_jacket'] : older ? ['polo', 'polo', 'tee', 'oxford_shirt', 'linen_shirt'] : ['tee', 'tee', 'polo', 'oxford_shirt', 'linen_shirt', 'knit', 'light_jacket']);
  const bottom = pickR(r, fem ? ['trousers', 'jeans', 'midi_skirt', 'chinos', 'midi_skirt', 'shorts'] : older ? ['trousers', 'trousers', 'chinos', 'shorts'] : ['jeans', 'chinos', 'shorts', 'trousers', 'jeans']);
  const footwear = pickR(r, older ? ['sandals', 'loafers', 'sneakers', 'sandals'] : fem ? ['sneakers', 'flats', 'sandals', 'sneakers'] : ['sneakers', 'sneakers', 'sandals', 'loafers']);
  const top_colour = pickR(r, MUTED_TOPS);
  const bottom_colour = bottom === 'jeans' ? pickR(r, ['#2c3a52', '#3d4d66', '#4b5a73', '#28303f']) : pickR(r, MUTED_BOTTOMS);
  return { top, bottom, footwear, top_colour, bottom_colour };
}

function isFem(res) { return String(res.sex || '').toLowerCase().startsWith('f'); }

// CIELAB distance (delta E 1976) between two hex colours
function lab(h) {
  const n = parseInt(h.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * c[0] + 0.3576 * c[1] + 0.1805 * c[2]) / 0.95047), y = f(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), z = f((0.0193 * c[0] + 0.1192 * c[1] + 0.9505 * c[2]) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// Shorts and skirts sit next to bare skin: a colour close to the skin tone reads as bare legs, so it moves
// to the next bottoms palette colour that is clearly apart from it.
const NEAR_SKIN = 25;
function apartFromSkin(color, skin) {
  if (deltaE(color, skin) >= NEAR_SKIN) return color;
  const i = MUTED_BOTTOMS.indexOf(color.toLowerCase());
  for (let j = 1; j <= MUTED_BOTTOMS.length; j++) {
    const c = MUTED_BOTTOMS[(i + j) % MUTED_BOTTOMS.length];
    if (deltaE(c, skin) >= NEAR_SKIN) return c;
  }
  return MUTED_BOTTOMS[0];
}

const TOP_KIND = { tee: ['tee', 'short'], polo: ['polo', 'short'], oxford_shirt: ['shirt', 'long'], linen_shirt: ['shirt', 'short'], knit: ['tee', 'long'], light_jacket: ['shirt', 'long'], blouse: ['blouse', 'short'] };
const BOTTOM_KIND = { jeans: 'trousers', chinos: 'trousers', shorts: 'shorts', trousers: 'trousers', midi_skirt: 'skirt' };
const FRAME = { slim: 'slim', medium: 'average', broad: 'broad' };
const hex = v => (typeof v === 'string' && /^#?[0-9a-f]{6}$/i.test(v) ? (v[0] === '#' ? v : '#' + v) : null);

// Build the look-study CharacterSpec for one resident.
export function residentSpec(res) {
  const fem = isFem(res), age = res.age ?? 40;
  const ageBand = age < 30 ? 'young' : age >= 60 ? 'older' : 'adult';
  const build = res.build && res.build.height_m ? res.build : deriveBuild(res);
  const cl = res.clothing && res.clothing.top ? { ...deriveClothing(res), ...res.clothing } : deriveClothing(res);
  // appearance draws that depend on the id only
  const rs = rng(hashSeed(res.id, 'skin'));
  const skinTone = pickR(rs, SKIN);
  const rh = rng(hashSeed(res.id, 'hair'));
  const greyish = age >= 58 && rh() < Math.min(0.9, (age - 50) / 25);
  let style = fem ? pickR(rh, age >= 60 ? ['bob', 'bob', 'bun', 'crop', 'short'] : ['bob', 'long', 'ponytail', 'bun', 'crop', 'long', 'ponytail'])
    : pickR(rh, age >= 60 ? ['thinning', 'bald', 'side', 'crop', 'short'] : ['crop', 'side', 'buzz', 'crop', 'side', 'short', 'cap']);
  if (style === 'bald' && age < 45) style = 'buzz';
  const hairColor = greyish ? pickR(rh, HAIR_GREY) : pickR(rh, HAIR_DARK);
  const ra = rng(hashSeed(res.id, 'acc'));
  const accessories = [];
  if (ra() < (age >= 50 ? 0.55 : 0.2)) accessories.push('glasses');
  if (ra() < 0.18) accessories.push('bag');
  const [topKind, sleeves] = TOP_KIND[cl.top] || TOP_KIND.tee;
  const fw = SHOES[cl.footwear] ? cl.footwear : 'sneakers';
  const botKind = BOTTOM_KIND[cl.bottom] || 'trousers';
  let botColor = hex(cl.bottom_colour) || '#46495f';
  if (botKind !== 'trousers') botColor = apartFromSkin(botColor, skinTone);
  return {
    ageBand, fem,
    build: FRAME[build.frame] || 'average',
    height: Math.max(1.45, Math.min(1.95, +build.height_m || 1.65)),
    skinTone,
    hair: { style, color: hairColor, coverColor: pickR(rh, ['#3e4a5c', '#56624a', '#2b2b30', '#7a6a5a', '#8a8f94']) },
    clothing: {
      top: { kind: topKind, color: hex(cl.top_colour) || '#8892a2', sleeves },
      bottom: { kind: botKind, color: botColor },
      shoes: { color: pickR(rng(hashSeed(res.id, 'shoe')), SHOES[fw]) },
    },
    accessories,
    state: { pose: 'idle', expression: 'neutral', gaze: null, group: 0 },
    place: { x: 0, z: 0, yaw: 0 },
    seed: hashSeed(res.id, 'seed') % 1000000,
  };
}

// Pose families by slot type and stance. A variant index picks within the family so neighbours differ.
const FAM = {
  stand: {
    pending: [['idle', 'neutral'], ['idle2', 'neutral'], ['idle', 'neutral'], ['phone', 'neutral'], ['idle2', 'neutral']],
    support: [['clap', 'happy'], ['handChest', 'happy'], ['idle2', 'happy'], ['present', 'happy'], ['idle', 'happy']],
    neutral: [['idle2', 'neutral'], ['phone', 'neutral'], ['chin', 'sceptical'], ['idle', 'neutral'], ['phone', 'neutral']],
    oppose: [['crossed', 'angry'], ['hips', 'angry'], ['point', 'angry'], ['crossed', 'sceptical'], ['facepalm', 'angry']],
    confused: [['scratch', 'confused'], ['shrug', 'confused'], ['chin', 'confused']],
  },
  seat: {
    pending: [['sitUpright', 'neutral'], ['sitPhone', 'neutral']],
    support: [['sitUpright', 'happy']],
    neutral: [['sitPhone', 'neutral'], ['sitUpright', 'neutral']],
    oppose: [['sitSlump', 'angry'], ['sitUpright', 'sceptical']],
    confused: [['sitUpright', 'confused']],
  },
  lean: {
    pending: [['leanRail', 'neutral']], support: [['leanRail', 'happy']], neutral: [['leanRail', 'neutral']], oppose: [['leanRail', 'angry']], confused: [['leanRail', 'confused']],
  },
};
// Compact poses (hands close to the body) for people whose reaching pose would touch a neighbour.
const COMPACT = { pending: ['idle', 'neutral'], support: ['handChest', 'happy'], neutral: ['idle2', 'neutral'], oppose: ['crossed', 'angry'], confused: ['chin', 'confused'] };
export function poseFor(slotKind, stance, confused, variant, compact = false) {
  if (compact && slotKind === 'stand') { const [pose, expression] = COMPACT[confused && stance !== 'pending' ? 'confused' : stance] || COMPACT.pending; return { pose, expression }; }
  const fam = FAM[slotKind] || FAM.stand;
  const list = confused && stance !== 'pending' && variant % 3 !== 2 ? fam.confused : fam[stance] || fam.pending;
  let [pose, expression] = list[variant % list.length];
  if (pose === 'point' && variant % 2) pose = 'pointP';
  return { pose, expression };
}
