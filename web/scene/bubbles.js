// Speech overlays over the 3D scene, as HTML anchored to projected points. Text is untrusted model output:
// it is only ever set with textContent. Everything moves by scene time (update(T)), so setTime and step stay
// deterministic: callouts keep a side chosen when they appear, ease towards their anchor with critically
// damped smoothing, and are pushed apart by a small relaxation pass instead of jumping between positions.
//
// Styles (opts.style, default C):
//   A  one glass callout per theme, leader line to the quoted resident
//   B  stance pins over heads, theme cards in a rail docked at the left edge
//   C  one caption above each theme's group (its largest knot until grouped by reason)
// All styles: while reactions stream and before themes exist, a new reaction shows briefly over its resident.
const CSS = `
.its-ov{position:absolute;inset:0;pointer-events:none;overflow:hidden;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:#18181b}
.its-ov svg.its-lines{position:absolute;inset:0;width:100%;height:100%}
.its-glass{position:absolute;left:0;top:0;box-sizing:border-box;background:rgba(255,255,255,0.66);
 -webkit-backdrop-filter:blur(14px) saturate(1.4);backdrop-filter:blur(14px) saturate(1.4);
 border:1px solid rgba(255,255,255,0.75);border-radius:10px;box-shadow:0 8px 24px rgba(15,20,30,0.18),0 1px 2px rgba(15,20,30,0.12);
 will-change:transform,opacity;transform-origin:50% 100%}
.its-co{padding:8px 11px 9px;width:max-content;max-width:280px}
.its-small .its-co{max-width:210px}
.its-cap{max-width:260px}
.its-meta{display:flex;align-items:center;gap:10px;font-size:12px;line-height:16px;color:#52525b;white-space:nowrap}
.its-stance{display:inline-flex;align-items:center;gap:5px;font-weight:600;color:#3f3f46}
.its-stance svg{width:10px;height:10px;flex:none}
.its-count{font-variant-numeric:tabular-nums}
.its-label{font-weight:600;font-size:13px;line-height:17px;margin-top:3px}
.its-label::first-letter{text-transform:uppercase}
.its-quote{margin-top:4px;font-size:12.5px;line-height:17px;color:#3f3f46;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.its-small .its-co{padding:6px 9px 7px}
.its-small .its-quote{-webkit-line-clamp:2}
.its-tr .its-quote{margin-top:3px;-webkit-line-clamp:3}
.its-cap{padding:6px 10px 7px;width:max-content;text-align:left;pointer-events:auto}
.its-cap .its-quote{display:none}
.its-cap.its-open .its-quote{display:-webkit-box}
.its-rail{position:absolute;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.its-card{position:relative;box-sizing:border-box;width:100%;padding:9px 12px 10px;pointer-events:auto;cursor:pointer;transition:background-color .15s,box-shadow .15s}
.its-card.its-sel{background:rgba(255,255,255,0.88);box-shadow:0 0 0 1.5px rgba(24,24,27,0.55),0 8px 24px rgba(15,20,30,0.18)}
.its-pins{position:absolute;inset:0}
.its-pin{position:absolute;left:0;top:0;width:12px;height:12px;margin:-6px 0 0 -6px;will-change:transform}
.its-pin svg{width:100%;height:100%;display:block;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,0.45))}
.its-pin.its-hot{width:18px;height:18px;margin:-9px 0 0 -9px}
`;

const STANCE = {
  support: { colour: '#3d7cc9', word: 'Support' },
  neutral: { colour: '#d9b443', word: 'Neutral' },
  oppose: { colour: '#d2583a', word: 'Oppose' },
};
const TR_MAX = 5, TR_GAP = 0.35; // reaction snippets on screen at once, and the gap between their starts
const SVGNS = 'http://www.w3.org/2000/svg';
// stance in form as well as colour: support a circle, neutral a diamond, oppose a downward triangle
const SHAPES = { support: '<circle cx="5" cy="5" r="4.2"/>', neutral: '<path d="M5 0.6 9.4 5 5 9.4 0.6 5Z"/>', oppose: '<path d="M0.6 1.4H9.4L5 9.2Z"/>' };
function mark(stance) {
  const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 10 10');
  s.innerHTML = SHAPES[stance] || SHAPES.neutral; // static markup, no model text
  s.setAttribute('fill', (STANCE[stance] || STANCE.neutral).colour); s.setAttribute('stroke', 'rgba(255,255,255,0.9)'); s.setAttribute('stroke-width', '1');
  return s;
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

// critically damped spring (Game Programming Gems 4), smooth time in seconds
function damp(s, target, v, dt, st = 0.16) {
  const w = 2 / st, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const c = s - target, t = (v + w * c) * dt;
  return [target + (c + t) * e, (v - w * t) * e];
}

function metaRow(stance, countText) {
  const m = el('div', 'its-meta');
  const s = el('span', 'its-stance'); s.append(mark(stance), el('span', '', (STANCE[stance] || STANCE.neutral).word));
  m.appendChild(s);
  if (countText) m.appendChild(el('span', 'its-count', countText));
  return m;
}

// Sides a callout can take relative to its anchor: box offset as fractions of its own size plus a gap.
const SIDES = [
  { k: 'up', fx: -0.5, fy: -1, gx: 0, gy: -1 },
  { k: 'upLeft', fx: -1, fy: -1, gx: -0.5, gy: -0.8 },
  { k: 'upRight', fx: 0, fy: -1, gx: 0.5, gy: -0.8 },
  { k: 'left', fx: -1, fy: -0.5, gx: -1, gy: -0.3 },
  { k: 'right', fx: 0, fy: -0.5, gx: 1, gy: -0.3 },
];

class Callout {
  constructor(root, node, line) { this.root = root; this.node = node; this.line = line; this.side = null; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.t0 = null; this.out = null; this.w = 0; this.h = 0; this.live = false; this.alpha = 0; }
  measure() { this.w = this.node.offsetWidth; this.h = this.node.offsetHeight; }
  remove() { this.node.remove(); if (this.line) this.line.remove(); }
}

export class Bubbles {
  constructor(container, opts = {}) {
    if (!document.getElementById('its-ov-css')) { const s = document.createElement('style'); s.id = 'its-ov-css'; s.textContent = CSS; document.head.appendChild(s); }
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    this.style = ['A', 'B', 'C'].includes(opts.style) ? opts.style : 'C';
    this.fmt = opts.count || (n => n + ' residents');
    this.safe = { top: 0, right: 0, bottom: 0, left: 0, ...(opts.safeArea || {}) };
    this.root = el('div', 'its-ov');
    this.pinLayer = el('div', 'its-pins'); this.root.appendChild(this.pinLayer);
    this.svg = document.createElementNS(SVGNS, 'svg'); this.svg.setAttribute('class', 'its-lines'); this.root.appendChild(this.svg);
    this.rail = el('div', 'its-rail'); this.root.appendChild(this.rail);
    container.appendChild(this.root);
    this.items = []; // theme items as given to setThemes, with a callout each
    this.trans = new Map(); // resident id -> {text, stance, t0, co}
    this.pins = new Map(); // resident id -> element
    this.hover = null; // {id, stance, text, co}
    this.selected = null; // theme key (style B)
    this.hoverCard = null;
    this.visible = true;
    this.lastT = null; this.themesT = null; this.nextTr = 0;
    this.reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  setSafeArea(a) { this.safe = { ...this.safe, ...(a || {}) }; }
  setVisible(v) { this.visible = v; }

  line() { const g = document.createElementNS(SVGNS, 'g'); const under = document.createElementNS(SVGNS, 'path'), over = document.createElementNS(SVGNS, 'path'), dot = document.createElementNS(SVGNS, 'circle');
    under.setAttribute('fill', 'none'); under.setAttribute('stroke', 'rgba(255,255,255,0.7)'); under.setAttribute('stroke-width', '3');
    over.setAttribute('fill', 'none'); over.setAttribute('stroke', 'rgba(24,24,27,0.6)'); over.setAttribute('stroke-width', '1');
    dot.setAttribute('r', '2.5'); dot.setAttribute('fill', '#18181b'); dot.setAttribute('stroke', '#fff'); dot.setAttribute('stroke-width', '1.2');
    g.append(under, over, dot); this.svg.appendChild(g); return g; }

  // items: [{key, anchorId, memberIds, label, quote, countText, stance}] sorted by count, largest first
  setThemes(items, T) {
    this.clearThemes();
    this.themesT = T;
    for (const t of this.trans.values()) if (!t.out) t.out = T; // reactions give way to the grouped display
    items.forEach((it, i) => {
      const item = { ...it, rank: i };
      if (this.style === 'B') {
        const card = el('div', 'its-glass its-card');
        card.style.position = 'relative';
        card.append(metaRow(it.stance, it.countText), el('div', 'its-label', it.label));
        if (it.quote) card.appendChild(el('div', 'its-quote', '“' + it.quote + '”'));
        item.countEl = card.querySelector('.its-count'); item.quoteEl = card.querySelector('.its-quote');
        card.addEventListener('pointerenter', () => { this.hoverCard = it.key; });
        card.addEventListener('pointerleave', () => { if (this.hoverCard === it.key) this.hoverCard = null; });
        card.addEventListener('click', () => { this.selected = this.selected === it.key ? null : it.key; });
        this.rail.appendChild(card);
        item.card = card; item.lineG = this.line(); item.lineG.style.opacity = '0';
      } else {
        const node = el('div', 'its-glass ' + (this.style === 'C' ? 'its-cap' : 'its-co'));
        node.append(metaRow(it.stance, it.countText), el('div', 'its-label', it.label));
        if (it.quote) node.appendChild(el('div', 'its-quote', '“' + it.quote + '”'));
        item.countEl = node.querySelector('.its-count'); item.quoteEl = node.querySelector('.its-quote');
        if (this.style === 'C') {
          if (i < 2) node.classList.add('its-open');
          else { node.addEventListener('pointerenter', () => { node.classList.add('its-open'); item.co.measure(); }); node.addEventListener('pointerleave', () => { node.classList.remove('its-open'); item.co.measure(); }); }
        }
        node.style.opacity = '0';
        this.root.appendChild(node);
        item.co = new Callout(this.root, node, this.style === 'A' ? this.line() : null);
        item.co.measure();
      }
      this.items.push(item);
    });
  }
  clearThemes() { for (const it of this.items) { if (it.co) it.co.remove(); if (it.card) it.card.remove(); if (it.lineG) it.lineG.remove(); } this.items = []; this.selected = null; this.hoverCard = null; this.themesT = null; }
  clear() { this.clearThemes(); for (const t of this.trans.values()) t.co.remove(); this.trans.clear(); for (const p of this.pins.values()) p.remove(); this.pins.clear(); this.setHover(null); this.lastT = null; this.nextTr = 0; }

  // a resident has just reacted: a short callout with the first 90 characters of their reaction
  react(id, stance, text, T) {
    if (this.themesT != null || !text) return;
    const old = this.trans.get(id); if (old) old.co.remove();
    let s = String(text).replace(/\s+/g, ' ').trim();
    if (s.length > 90) s = s.slice(0, 89).replace(/\s+\S*$/, '').replace(/[\s,;:.-]+$/, '') + '…';
    const node = el('div', 'its-glass its-co its-tr'); node.append(metaRow(stance), el('div', 'its-quote', s));
    node.style.opacity = '0'; node.style.maxWidth = '240px';
    this.root.appendChild(node);
    const co = new Callout(this.root, node, this.line()); co.measure();
    // the 2.5 s start when the resident is first on screen (they may still be walking in); unseen for 8 s, dropped
    this.trans.set(id, { id, stance, t0: null, born: T, out: null, co });
  }
  setPin(id, stance) {
    if (this.style !== 'B') return;
    let p = this.pins.get(id);
    if (!stance || stance === 'pending') { if (p) { p.remove(); this.pins.delete(id); } return; }
    if (p && p.dataset.stance === stance) return;
    if (p) p.remove();
    p = el('div', 'its-pin'); p.dataset.stance = stance; p.appendChild(mark(stance)); this.pinLayer.appendChild(p); this.pins.set(id, p);
  }
  // the resident under the pointer: their own reaction in one callout
  setHover(h) {
    if (this.hover) { this.hover.co.remove(); this.hover = null; }
    if (!h || !h.text) return;
    const node = el('div', 'its-glass its-co'); node.style.maxWidth = '260px'; node.style.zIndex = '6';
    node.append(metaRow(h.stance), el('div', 'its-quote', String(h.text)));
    node.lastChild.style.webkitLineClamp = '5';
    this.root.appendChild(node);
    this.hover = { ...h, co: new Callout(this.root, node, null) }; this.hover.co.measure(); this.hover.co.side = SIDES[0];
  }
  // ids of residents currently speaking in a shown callout
  speakers() {
    const s = new Set();
    for (const it of this.items) if (it.co && it.co.live && it.anchorId) s.add(it.anchorId);
    for (const t of this.trans.values()) if (t.co.live && !t.out) s.add(t.id);
    return s;
  }

  // world: { head(id) -> [x, y, onScreen, dist] | null, knot(item) -> {x, y, ok, ids} | null }
  update(T, W, H, world) {
    const dt = this.lastT == null ? 1 : T - this.lastT; this.lastT = T;
    const snap = this.reduced || dt <= 0 || dt > 0.5;
    const S = this.safe, small = W - S.left - S.right < 720 || H > W;
    this.root.classList.toggle('its-small', small);
    this.root.style.display = this.visible || this.style === 'B' ? '' : 'none';
    const box = { l: S.left + 8, t: S.top + 8, r: W - S.right - 8, b: H - S.bottom - 8 };
    const inSafe = a => a && a[2] && a[0] >= S.left && a[0] <= W - S.right && a[1] >= S.top && a[1] <= H - S.bottom;
    const maxThemes = Math.min(6, small ? 3 : 6);
    const placed = []; // boxes placed this frame, for sides and relaxation
    const shown = [];

    // theme callouts (A, C)
    if (this.style !== 'B') {
      this.items.forEach((it, i) => {
        const co = it.co;
        const g = world.group ? world.group(it.key) : null;
        this.applyGroup(it, g, i);
        let a = null;
        if (this.visible && i < maxThemes) {
          if (g && this.style !== 'A') a = g.ok ? [g.x, g.y, true] : null;
          else if (this.style === 'A') { a = world.head(it.anchorId); if (!inSafe(a)) { a = null; for (const id of it.memberIds) { const b = world.head(id); if (inSafe(b)) { a = b; break; } } } }
          else { const k = world.knot(it); a = k && k.ok ? [k.x, k.y, true] : null; }
        }
        if (!inSafe(a)) a = null;
        const delay = this.themesT == null ? 0 : 0.3 + i * 0.08;
        const start = g && g.start >= 0 ? g.start + i * 0.08 : this.themesT != null ? this.themesT + delay : T;
        shown.push({ co, a, kind: this.style === 'C' || (g && this.style !== 'A') ? 'cap' : 'theme', start, alphaK: g ? g.alpha : 1 });
      });
    }
    // transient reactions: at most three, nearest first
    const now = [...this.trans.values()];
    for (const t of now) if (t.out != null && T - t.out > 0.3) { t.co.remove(); this.trans.delete(t.id); }
    const cands = [];
    let onAir = 0; for (const t of this.trans.values()) if (t.t0 != null && T <= t.t0 + 2.5) onAir++;
    for (const t of this.trans.values()) {
      const a0 = this.visible ? world.head(t.id) : null;
      // a stream, not a burst: each snippet starts 0.35 s after the previous one, at most five on screen
      if (t.t0 == null && inSafe(a0) && t.out == null && onAir < TR_MAX) { t.t0 = Math.max(T, this.nextTr || 0); this.nextTr = t.t0 + TR_GAP; onAir++; }
      if (t.t0 == null) { if (t.out != null || T - t.born > 8) { t.co.remove(); this.trans.delete(t.id); } continue; }
      const end = t.out != null ? t.out : t.t0 + 2.5;
      if (T > end + 0.3) { t.co.remove(); this.trans.delete(t.id); continue; }
      const a = this.visible ? world.head(t.id) : null;
      cands.push({ t, a: inSafe(a) ? a : null });
    }
    cands.sort((p, q) => (p.t.t0 - q.t.t0) || ((p.a ? p.a[3] : 1e9) - (q.a ? q.a[3] : 1e9)));
    cands.forEach((c, i) => {
      const end = c.t.out != null ? c.t.out : c.t.t0 + 2.5;
      shown.push({ co: c.t.co, a: i < TR_MAX ? c.a : null, kind: 'tr', start: c.t.t0, end });
    });

    // targets: keep the chosen side; choose once on appearance, again only when clamping would move it far
    for (const s of shown) {
      const co = s.co;
      if (!s.a) { s.target = null; continue; }
      const gap = s.kind === 'cap' ? 0 : small ? 18 : 24;
      const at = side => { const x = s.a[0] + side.fx * co.w + side.gx * gap, y = s.a[1] + side.fy * co.h + side.gy * gap; return [x, y]; };
      const cost = side => { const [x, y] = at(side); let c = 0;
        const cx = clamp(x, box.l, box.r - co.w), cy = clamp(y, box.t, box.b - co.h); c += (Math.abs(cx - x) + Math.abs(cy - y)) * 4;
        for (const p of placed) { const ox = Math.min(cx + co.w, p.x + p.w) - Math.max(cx, p.x), oy = Math.min(cy + co.h, p.y + p.h) - Math.max(cy, p.y); if (ox > 0 && oy > 0) c += ox * oy * 0.05 + 200; }
        return c + SIDES.indexOf(side) * 8; };
      if (s.kind === 'cap') co.side = { fx: -0.5, fy: -1, gx: 0, gy: 0 };
      else if (!co.side || !co.live) co.side = SIDES.reduce((b, sd) => cost(sd) < cost(b) ? sd : b, SIDES[0]);
      else {
        const [x, y] = at(co.side); const off = Math.abs(clamp(x, box.l, box.r - co.w) - x) + Math.abs(clamp(y, box.t, box.b - co.h) - y);
        if (off > 48) { const best = SIDES.reduce((b, sd) => cost(sd) < cost(b) ? sd : b, co.side); if (cost(best) < cost(co.side) - 60) co.side = best; }
      }
      const [x, y] = at(co.side);
      s.target = { x, y, w: co.w, h: co.h };
      placed.push(s.target);
    }
    // relaxation: push overlapping boxes apart vertically (continuous in their positions), then keep inside
    const live = shown.filter(s => s.target);
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const A = live[i].target, B = live[j].target;
        const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) + 8, oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) + 8;
        if (ox <= 0 || oy <= 0) continue;
        const d = oy / 2, up = A.y + A.h / 2 <= B.y + B.h / 2;
        A.y += up ? -d : d; B.y += up ? d : -d;
      }
      for (const s of live) { const b = s.target; b.x = clamp(b.x, box.l, box.r - b.w); b.y = clamp(b.y, box.t, box.b - b.h); }
    }

    for (const s of shown) this.drawCallout(s, T, dt, snap);

    // hover callout, over everything; theme callouts under it step back
    let hr = null;
    if (this.hover) {
      const co = this.hover.co, a = world.head(this.hover.id);
      if (inSafe(a)) {
        const x = clamp(a[0] - co.w / 2, box.l, box.r - co.w), y = clamp(a[1] - co.h - 16, box.t, box.b - co.h);
        co.node.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; co.node.style.opacity = '1'; co.live = true;
        hr = [x - 6, y - 6, x + co.w + 6, y + co.h + 6];
      } else { co.node.style.opacity = '0'; co.live = false; }
    }
    if (hr) for (const s of shown) if (s.target && s.co.live) { const b = s.co; if (b.x < hr[2] && b.x + b.w > hr[0] && b.y < hr[3] && b.y + b.h > hr[1]) { b.node.style.opacity = '0.12'; if (b.line) b.line.style.opacity = '0.12'; } }

    if (this.style === 'B') this.updateRail(T, W, H, world, box, inSafe);
  }

  drawCallout(s, T, dt, snap) {
    const co = s.co, node = co.node;
    let alpha;
    if (!s.target || T < s.start) { alpha = 0; }
    else {
      if (!co.live) { co.live = true; co.t0 = snap ? s.start : Math.max(s.start, T - 0.18 * (co.alpha || 0)); co.x = s.target.x; co.y = s.target.y; co.vx = co.vy = 0; }
      if (snap) { co.x = s.target.x; co.y = s.target.y; co.vx = co.vy = 0; }
      else { [co.x, co.vx] = damp(co.x, s.target.x, co.vx, dt); [co.y, co.vy] = damp(co.y, s.target.y, co.vy, dt); }
      alpha = this.reduced ? 1 : ease((T - co.t0) / 0.18);
      if (s.end != null) alpha *= 1 - ease((T - s.end) / 0.3);
      if (s.alphaK != null) alpha *= s.alphaK;
    }
    if (!s.target) co.live = false;
    co.alpha = alpha;
    if (alpha <= 0.001) { node.style.opacity = '0'; node.style.visibility = 'hidden'; if (co.line) co.line.style.opacity = '0'; return; }
    const sc = this.reduced ? 1 : 0.94 + 0.06 * alpha;
    node.style.visibility = '';
    node.style.transform = `translate(${co.x.toFixed(1)}px,${co.y.toFixed(1)}px) scale(${sc.toFixed(3)})`;
    node.style.opacity = alpha.toFixed(3);
    if (co.line && s.kind === 'cap') co.line.style.opacity = '0';
    else if (co.line && s.a) {
      // leader from the nearest point on the box edge to the anchor
      const ax = s.a[0], ay = s.a[1] - 2;
      const ex = clamp(ax, co.x + 10, co.x + co.w - 10), ey = clamp(ay, co.y + 6, co.y + co.h - 6);
      const inside = ex === ax && ey === ay;
      const px = ey === ay ? (ax < co.x ? co.x : co.x + co.w) : ex, py = ey === ay ? ey : (ay < co.y ? co.y : co.y + co.h);
      const d = inside ? '' : `M${px.toFixed(1)},${py.toFixed(1)} L${ax.toFixed(1)},${ay.toFixed(1)}`;
      co.line.children[0].setAttribute('d', d); co.line.children[1].setAttribute('d', d);
      co.line.children[2].setAttribute('cx', ax.toFixed(1)); co.line.children[2].setAttribute('cy', ay.toFixed(1));
      co.line.style.opacity = alpha.toFixed(3);
    }
  }

  // count and quote while grouped by reason or moving between modes: the count is who has arrived, the quote
  // fades in last; otherwise the theme's own count and the style's quote rule
  applyGroup(it, g, i) {
    const n = g ? this.fmt(g.count) : it.countText;
    if (it.countEl && it.countEl.textContent !== n) it.countEl.textContent = n;
    if (!it.quoteEl) return;
    const k = g ? g.quoteK : 1;
    const want = k > 0.001 ? '' : 'none';
    if (it.quoteEl.style.display !== want) { it.quoteEl.style.display = want; if (it.co) it.co.measure(); }
    it.quoteEl.style.opacity = k < 1 ? k.toFixed(3) : '';
  }
  updateRail(T, W, H, world, box, inSafe) {
    const S = this.safe, small = W - S.left - S.right < 720 || H > W;
    const railW = small ? 220 : 280, maxCards = small ? 3 : 6;
    this.rail.style.left = (S.left + 16) + 'px'; this.rail.style.top = (S.top + 16) + 'px'; this.rail.style.width = railW + 'px';
    this.rail.style.display = this.visible || true ? '' : 'none';
    const delayOf = i => this.themesT == null ? 0 : 0.3 + i * 0.08;
    const active = this.hoverCard || this.selected;
    const hot = new Set();
    this.items.forEach((it, i) => {
      const card = it.card;
      card.style.display = i < maxCards ? '' : 'none';
      const a = this.reduced ? 1 : ease((T - (this.themesT + delayOf(i))) / 0.18);
      card.style.opacity = a.toFixed(3); card.style.transform = this.reduced ? '' : `translateX(${((1 - a) * -12).toFixed(1)}px)`;
      card.classList.toggle('its-sel', this.selected === it.key);
      const on = active === it.key && i < maxCards;
      const gi = world.group ? world.group(it.key) : null;
      this.applyGroup(it, gi, i);
      const k = gi ? { x: gi.x, y: gi.y, ok: gi.ok, ids: gi.ids } : world.knot(it);
      const g = it.lineG;
      if (on && k && k.ok && inSafe([k.x, k.y, true])) {
        for (const id of k.ids) hot.add(id);
        const r = card.getBoundingClientRect(), base = this.root.getBoundingClientRect();
        const sx = r.right - base.left, sy = r.top - base.top + r.height / 2;
        const d = `M${sx.toFixed(1)},${sy.toFixed(1)} C${(sx + 80).toFixed(1)},${sy.toFixed(1)} ${(k.x - 80).toFixed(1)},${k.y.toFixed(1)} ${k.x.toFixed(1)},${k.y.toFixed(1)}`;
        g.children[0].setAttribute('d', d); g.children[1].setAttribute('d', d);
        g.children[2].setAttribute('cx', k.x.toFixed(1)); g.children[2].setAttribute('cy', k.y.toFixed(1));
        g.style.opacity = '1';
      } else g.style.opacity = '0';
    });
    for (const [id, p] of this.pins) {
      const a = world.head(id);
      if (!inSafe(a)) { p.style.display = 'none'; continue; }
      p.style.display = '';
      p.classList.toggle('its-hot', hot.has(id));
      p.style.transform = `translate(${a[0].toFixed(1)}px,${(a[1] - 4).toFixed(1)}px)`;
    }
  }
  dispose() { this.clear(); this.root.remove(); }
}
