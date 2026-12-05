import { h } from './dom.js';
import { SG_MAP } from './sgmap.js';
import { AREAS } from './areas.js';
import { S } from './strings.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  return el;
};
const SAMPLED = new Set(AREAS);
const STEPS = 4;

// Label anchor: centroid of the largest ring of an area's path.
const anchors = {};
function anchor(name) {
  if (anchors[name]) return anchors[name];
  let best = null;
  for (const ring of SG_MAP.areas[name].split('Z').filter(Boolean)) {
    const p = ring.replace('M', '').split('L').map((s) => s.split(' ').map(Number));
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < p.length; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length];
      const f = x0 * y1 - x1 * y0;
      a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
    }
    if (!best || Math.abs(a) > Math.abs(best.a)) best = { a, x: cx / (3 * a), y: cy / (3 * a) };
  }
  anchors[name] = best;
  return best;
}

/**
 * Planning-area map. Modes:
 * - counts: shade each area by residents drawn there (counts: {area: n}).
 * - select: chosen areas filled; sampled areas toggle on click (onToggle(area)).
 * - even: every sampled area tinted the same (a national draw before residents exist).
 * Returns { el, update(opts) }; paths persist across updates so hover and focus survive.
 */
export function residentsMap(initial) {
  let opts = initial;
  const root = svg('svg', { viewBox: SG_MAP.viewBox, class: 'sgmap-svg', role: 'group' });
  const shapes = svg('g');
  const labels = svg('g', { class: 'sgmap-labels', 'aria-hidden': 'true' });
  root.append(shapes, labels);
  const readout = h('p', { class: 'sgmap-readout', 'aria-live': 'polite' });
  const legend = h('div', { class: 'sgmap-legend', 'aria-hidden': 'true' });
  const el = h('div', { class: 'sgmap' }, h('div', { class: 'sgmap-frame' }, root), h('div', { class: 'sgmap-side' }, readout, legend));

  let active = null;
  const paths = {};
  for (const [name, d] of Object.entries(SG_MAP.areas)) {
    const title = svg('title');
    const p = svg('path', { d, class: 'sgmap-area', 'data-area': name });
    p.append(title);
    p.addEventListener('mouseenter', () => { active = name; showReadout(); });
    p.addEventListener('mouseleave', () => { if (active === name) { active = null; showReadout(); } });
    p.addEventListener('focus', () => { active = name; showReadout(); });
    p.addEventListener('blur', () => { if (active === name) { active = null; showReadout(); } });
    p.addEventListener('click', () => toggle(name));
    p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(name); } });
    shapes.append(p);
    paths[name] = { p, title };
  }

  function toggle(name) {
    if (opts.mode === 'select' && SAMPLED.has(name) && opts.onToggle) opts.onToggle(name);
  }

  function describe(name) {
    if (!SAMPLED.has(name)) return S.map.notSampled(name);
    if (opts.mode === 'counts') return S.map.areaCount(name, (opts.counts || {})[name] || 0);
    if (opts.mode === 'select') return (opts.selected || []).includes(name) ? S.map.areaChosen(name) : S.map.areaNotChosen(name);
    return S.map.areaNational(name);
  }

  function showReadout() {
    readout.textContent = active ? describe(active) : (opts.caption || '');
    readout.classList.toggle('is-active', !!active);
  }

  function render() {
    const counts = opts.counts || {};
    const selected = new Set(opts.selected || []);
    const max = Math.max(0, ...Object.values(counts));
    root.setAttribute('aria-label', opts.label || S.map.label);
    root.classList.toggle('is-select', opts.mode === 'select');
    for (const [name, { p, title }] of Object.entries(paths)) {
      let level = 0;
      if (opts.mode === 'counts') {
        const n = counts[name] || 0;
        level = n > 0 ? Math.max(1, Math.ceil((n / max) * STEPS)) : 0;
      } else if (opts.mode === 'select') level = selected.has(name) ? STEPS : 0;
      else level = SAMPLED.has(name) ? 1 : 0;
      p.setAttribute('data-level', String(level));
      p.classList.toggle('is-off', !SAMPLED.has(name));
      const focusable = opts.mode === 'select' ? SAMPLED.has(name) : level > 0;
      if (focusable) p.setAttribute('tabindex', '0'); else p.removeAttribute('tabindex');
      if (opts.mode === 'select' && SAMPLED.has(name)) { p.setAttribute('role', 'checkbox'); p.setAttribute('aria-checked', String(selected.has(name))); }
      else { p.removeAttribute('role'); p.removeAttribute('aria-checked'); }
      title.textContent = describe(name);
      p.setAttribute('aria-label', describe(name));
    }
    labels.replaceChildren();
    const named = opts.mode === 'counts'
      ? Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k)
      : opts.mode === 'select' ? [...selected].slice(0, 3) : [];
    for (const name of named) {
      const a = anchor(name);
      if (!a) continue;
      const t = svg('text', { x: a.x.toFixed(0), y: a.y.toFixed(0), class: 'sgmap-label', 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
      t.textContent = name;
      labels.append(t);
    }
    legend.replaceChildren(...legendItems(max));
    showReadout();
  }

  function legendItems(max) {
    const sw = (level) => h('span', { class: 'sgmap-swatch', 'data-level': String(level) });
    const item = (level, text) => h('span', { class: 'sgmap-key' }, sw(level), text);
    if (opts.mode === 'select') return [item(STEPS, S.map.legendChosen), item(0, S.map.legendNotChosen)];
    if (opts.mode === 'even') return [item(1, S.map.legendDrawn)];
    if (max <= 0) return [];
    const levels = Array.from({ length: STEPS }, (_, i) => sw(i + 1));
    const ramp = max > STEPS
      ? h('span', { class: 'sgmap-key' }, h('span', { class: 'num' }, '1'), h('span', { class: 'sgmap-ramp' }, levels), h('span', { class: 'num' }, String(max)), S.map.legendPerArea)
      : item(STEPS, S.map.legendDrawn);
    return [ramp, item(0, S.map.legendNone)];
  }

  render();
  return { el, update(next) { opts = { ...opts, ...next }; render(); } };
}

/** Residents per planning area, from crowd residents. */
export function countByArea(residents) {
  const c = {};
  for (const r of residents) if (r.planning_area) c[r.planning_area] = (c[r.planning_area] || 0) + 1;
  return c;
}

/** One sentence on where a drawn crowd comes from. */
export function crowdSentence(counts, reach) {
  const names = Object.keys(counts);
  const n = Object.values(counts).reduce((a, b) => a + b, 0);
  const scope = reach && reach.scope;
  if (scope === 'national' || scope === 'destination' || (!scope && names.length > 3)) return S.map.drawnNational(n, names.length);
  return S.map.drawnAreas(n, names.sort((a, b) => counts[b] - counts[a]));
}
