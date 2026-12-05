import { h, replace } from './dom.js';
import { icon } from './icons.js';
import { S } from './strings.js';
import { postAudience } from './api.js';
import { residentsMap, crowdSentence } from './map.js';
import { AREAS } from './areas.js';

const A = S.audience;
const DEBOUNCE_MS = 800;
const BASIS_ICON = { stated: 'badge-check', assumed: 'circle-help', sender: 'user-pen' };

/** The service's reason without its basis clause; a national draw for an unnamed sender reads as a plain fact. */
function plainReason(o) {
  const text = String(o.reason || '');
  const [head, basis = ''] = text.split(/;\s*basis:\s*/i);
  if (o.scope === 'national' && /unnamed|not named|no town/i.test(basis)) return S.audience.noTownNamed;
  const out = head.trim().replace(/\.?$/, '.');
  return out === '.' ? '' : out;
}

export function createAudience({ draft, getBody }) {
  if (!draft.choice) draft.choice = draft.example ? 'chosen' : null;
  let options = null;
  let recommended = 'suggested';
  let responseN = null;
  let loading = false;
  let error = null;
  let pickedForText = draft.example ? draft.text : null;
  let reqId = 0;
  let timer = null;
  let ctrl = null;
  let sheetOpt = null;
  const cache = new Map();

  const cardsEl = h('div', { class: 'aud-cards', role: 'radiogroup', 'aria-label': A.label });
  const status = h('span', { class: 'aud-status', role: 'status' });
  const errorEl = h('div', { class: 'aud-error', hidden: true });
  const sheet = buildSheet();
  const el = h('div', { class: 'aud' },
    h('div', { class: 'aud-head' }, h('span', { class: 'aud-label' }, A.label), status),
    errorEl, cardsEl, sheet.el);

  // ---------- data ----------
  const chosenOption = () => ({
    id: 'chosen', label: A.chosenLabel, reason: A.chosenReason, local: true,
    subtitle: draft.areas.length ? draft.areas.join(', ') : A.noTown,
  });
  const allOptions = () => [...(options || []), chosenOption()];
  const find = (id) => allOptions().find((o) => o.id === id);
  const countOf = (o) => (o.local ? draft.n : responseN || draft.n);

  function applyResponse(res) {
    options = (res.options || []).map((o) => ({ ...o, reason: plainReason(o) }));
    recommended = res.recommended || (options[0] && options[0].id);
    responseN = res.n;
    error = null;
    const stale = pickedForText !== draft.text && !draft.example;
    if (!draft.choice || stale || (draft.choice !== 'chosen' && !options.some((o) => o.id === draft.choice))) {
      draft.choice = recommended;
    }
  }

  function request() {
    clearTimeout(timer);
    const body = getBody();
    if (!body || !body.text || !body.text.trim()) return;
    const key = `${body.text}\u0000${body.n}\u0000${body.audience_note || ''}\u0000${body.image_base64 ? body.image_base64.length : 0}\u0000${body.sender || ''}\u0000${body.source || ''}`;
    const id = ++reqId;
    if (ctrl) ctrl.abort();
    if (cache.has(key)) { applyResponse(cache.get(key)); loading = false; draw(); return; }
    ctrl = new AbortController();
    loading = true;
    draw();
    postAudience(body, ctrl.signal).then((res) => {
      if (id !== reqId) return;
      cache.set(key, res);
      loading = false;
      applyResponse(res);
      draw();
    }).catch((e) => {
      if (id !== reqId || (e && e.name === 'AbortError')) return;
      loading = false;
      error = (e && e.message) || '';
      if (!draft.choice) draft.choice = 'chosen';
      draw();
    });
  }

  function textChanged() {
    clearTimeout(timer);
    timer = setTimeout(request, DEBOUNCE_MS);
    if (options || error) { loading = true; draw(); }
  }

  function select(id) {
    draft.choice = id;
    pickedForText = draft.text;
    draw();
  }

  // ---------- cards ----------
  function card(o) {
    const selected = draft.choice === o.id;
    const input = h('input', { type: 'radio', name: 'audience-choice', value: o.id, class: 'vh', checked: selected });
    input.addEventListener('change', () => select(o.id));
    const detail = o.local ? o.subtitle : o.reason;
    const body = h('span', { class: 'aud-body' },
      h('span', { class: 'aud-top' },
        h('span', { class: 'aud-name' }, o.label),
        !o.local && o.id === recommended ? h('span', { class: 'badge aud-badge' }, A.suggested) : null),
      h('span', { class: 'aud-count num' }, A.residents(countOf(o))),
      h('span', { class: 'aud-reason' }, detail),
      o.local ? h('span', { class: 'aud-reason' }, o.reason) : null);
    const view = h('button', { type: 'button', class: 'btn ghost aud-view', 'aria-label': A.view(o.label), onclick: () => openSheet(o.id) }, icon('chevron-right'));
    return h('div', { class: 'aud-card' + (selected ? ' is-selected' : ''), 'data-option': o.id },
      h('label', { class: 'aud-pick' }, input, h('span', { class: 'aud-dot', 'aria-hidden': 'true' }), body), view);
  }

  function draw() {
    status.replaceChildren(...(loading && options ? [icon('loader', 14), A.updating] : []));
    status.classList.toggle('is-on', !!(loading && options));
    errorEl.hidden = !error && error !== '';
    if (!errorEl.hidden) replace(errorEl, icon('alert', 14), h('span', null, h('strong', null, A.unavailable), error ? h('span', { class: 'muted' }, ` ${error}`) : null));
    cardsEl.classList.toggle('is-stale', loading && !!options);
    cardsEl.setAttribute('aria-busy', String(loading));
    if (loading && !options) {
      replace(cardsEl, [0, 1, 2].map(() => h('div', { class: 'aud-card aud-skel', 'aria-hidden': 'true' }, h('span', { class: 'aud-sk a' }), h('span', { class: 'aud-sk b' }), h('span', { class: 'aud-sk c' }))));
    } else {
      replace(cardsEl, allOptions().map(card));
    }
    if (sheet.el.open && sheetOpt) fillSheet(sheetOpt, false);
  }

  // ---------- sheet ----------
  function buildSheet() {
    const title = h('h2');
    const body = h('div', { class: 'body' });
    const dlg = h('dialog', { class: 'sheet aud-sheet', 'aria-label': A.label },
      h('header', null, title, h('button', { type: 'button', class: 'btn ghost', 'aria-label': A.close, onclick: () => dlg.close() }, icon('x'))),
      body);
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    return { el: dlg, title, body };
  }

  function openSheet(id) {
    sheetOpt = id;
    fillSheet(id, true);
    if (!sheet.el.open) sheet.el.showModal();
  }

  function stakeRow(k, basis) {
    return h('li', { class: 'aud-stake' },
      h('span', { class: 'aud-stake-text' }, k.statement_true),
      h('span', { class: 'aud-stake-meta' },
        h('span', { class: 'num aud-share' }, `${Math.round(k.share * 100)}%`, h('span', { class: 'muted' }, ` ${A.ofResidents}`)),
        h('span', { class: 'badge aud-basis' }, icon(BASIS_ICON[basis] || 'info', 12), A.basis[basis] || basis)));
  }

  function fillSheet(id, reset) {
    const o = find(id);
    if (!o) { sheet.el.close(); return; }
    if (!reset && o.local && sheet.body.querySelector('.aud-towns')) { syncChosenSheet(); return; }
    sheet.title.textContent = o.label;
    const local = !!o.local;
    const counts = {};
    if (!local) for (const a of o.areas || []) counts[a.planning_area] = a.residents;
    const caption = local ? A.mapHint : crowdSentence(counts, { scope: o.scope });
    let mapView = sheet.map;
    const mapOpts = local
      ? { mode: 'select', selected: draft.areas, caption, onToggle: toggleArea }
      : { mode: 'counts', counts, caption };
    if (reset || !mapView || sheet.mapMode !== (local ? 'select' : 'counts')) {
      mapView = sheet.map = residentsMap(mapOpts);
      sheet.mapMode = local ? 'select' : 'counts';
    } else mapView.update(mapOpts);

    const stakes = local ? draft.stakes.filter((k) => k.statement_true.trim() && k.statement_false.trim()).map((k) => stakeRow(k, 'sender'))
      : (o.stakes || []).map((k) => stakeRow(k, k.share_basis));

    const sizeGroup = h('div', { class: 'aud-seg', role: 'radiogroup', 'aria-label': A.crowd },
      A.sizes.map((n) => {
        const input = h('input', { type: 'radio', name: 'aud-size', value: String(n), class: 'vh', checked: draft.n === n });
        input.addEventListener('change', () => { draft.n = n; draw(); request(); });
        return h('label', null, input, h('span', { class: 'num' }, n.toLocaleString('en-GB')));
      }));

    const children = [
      h('div', { class: 'aud-map' }, mapView.el),
      local ? townPicker() : null,
      h('section', { class: 'aud-sec' }, h('h3', null, A.why), h('p', null, o.reason)),
      h('section', { class: 'aud-sec' }, h('h3', null, A.stakes), h('p', { class: 'aud-seg-note' }, A.assumedHelp),
        stakes.length ? h('ul', { class: 'aud-stakes' }, stakes) : h('p', { class: 'muted' }, A.stakesNone)),
      h('section', { class: 'aud-sec' }, h('h3', null, A.crowd), sizeGroup, h('p', { class: 'aud-seg-note' }, S.expectation(draft.n))),
      h('button', { type: 'button', class: 'btn primary aud-use', onclick: () => { select(id); sheet.el.close(); } }, A.use),
    ];
    replace(sheet.body, children);
  }

  function toggleArea(name) {
    draft.areas = draft.areas.includes(name) ? draft.areas.filter((x) => x !== name) : [...draft.areas, name];
    pickedForText = draft.text;
    if (sheet.map) sheet.map.update({ selected: draft.areas });
    refreshTownBoxes();
    draw();
  }

  let boxes = [];
  function refreshTownBoxes() { for (const cb of boxes) cb.checked = draft.areas.includes(cb.value); }

  function townPicker() {
    const grid = h('div', { class: 'aud-towns', role: 'group', 'aria-label': A.towns });
    const filter = h('input', { type: 'text', class: 'aud-filter', 'aria-label': A.townsFilter, placeholder: A.townsFilter, autocomplete: 'off' });
    sheet.filterEl = filter;
    const drawList = () => {
      const q = filter.value.trim().toLowerCase();
      const list = AREAS.filter((a) => a.toLowerCase().includes(q));
      boxes = [];
      replace(grid, list.length ? list.map((a) => {
        const cb = h('input', { type: 'checkbox', value: a, checked: draft.areas.includes(a) });
        cb.addEventListener('change', () => toggleArea(a));
        boxes.push(cb);
        return h('label', null, cb, h('span', null, a));
      }) : h('p', { class: 'muted' }, A.townsNone));
    };
    filter.addEventListener('input', drawList);
    drawList();
    return h('section', { class: 'aud-sec' }, h('h3', null, A.towns), filter, grid);
  }

  // Toggling a town updates the open sheet in place so the filter keeps focus.
  function syncChosenSheet() {
    if (sheet.map) sheet.map.update({ selected: draft.areas });
    refreshTownBoxes();
    for (const r of sheet.body.querySelectorAll('input[name="aud-size"]')) r.checked = Number(r.value) === draft.n;
  }

  sheet.el.addEventListener('close', () => { sheetOpt = null; });

  // ---------- api ----------
  function reachBody() {
    if (draft.choice === 'national') return { scope: 'national' };
    if (draft.choice === 'chosen') {
      if (!draft.areas.length) return { error: A.chooseTown };
      const stakes = [];
      for (const k of draft.stakes) {
        const t = (k.statement_true || '').trim(), f = (k.statement_false || '').trim();
        if (!t && !f) continue;
        if (!t || !f) return { error: A.stakeIncomplete };
        stakes.push({ ...k, statement_true: t, statement_false: f });
      }
      return { scope: 'areas', areas: [...draft.areas], stakes };
    }
    return {};
  }

  draw();
  return { el, textChanged, refresh: request, reachBody };
}
