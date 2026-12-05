import { h, replace } from './dom.js';
import { icon } from './icons.js';
import { S, DEMO_TEXT, STANCE_LABEL } from './strings.js';
import { postRun, getRun, listRuns, openEvents, fileToBase64, getResidentVoice, ApiError } from './api.js';
import { buildTimeline, playTimeline, loadSample } from './replay.js';
import { residentsMap, countByArea, crowdSentence } from './map.js';
import { disclaimerNote, runFacts, verdictSentence, verdictView, whatChangedView, peopleView, themesView, unclearView, suggestionsView, detailsView, briefView, residentView, evidenceView, howView, runsView, sampleSummary, dot } from './views.js';

const params = new URLSearchParams(location.search);
const sampleName = params.get('sample');
const speed = Math.max(0.1, Number(params.get('speed')) || 1);
const autoplay = params.get('autoplay') === '1';
const runParam = params.get('run');

const STAGE_ORDER = ['ingest', 'scene', 'sample', 'cards', 'react', 'analyse', 'findings', 'compare'];
const STANCES = ['support', 'neutral', 'oppose'];

// ---------- state ----------
let st;
function freshState(kind) {
  return { runId: null, kind, text: '', audience: '', n: 300, residents: new Map(), themeMap: {}, stages: {}, reacted: 0, status: null, brief: null, analysis: null, findings: null, compare: null, totals: null, done: false, error: null, selectedTheme: null, openResident: null, counts: null };
}
st = freshState('base');
const draft = {
  text: DEMO_TEXT, audience: '', n: 300, imageB64: null, imageUrl: null, imageName: null, imageSource: null, example: true,
  scope: 'areas', areas: [...S.compose.demoAreas], stakes: S.compose.demoStakes.map((k) => ({ ...k })), choice: 'chosen',
};
let phase = 'compose';
let stopStream = null;
let stopReplay = null;
let scene = null;
let colours = null;
let sceneP = null;
const sample = { base: null, rerun: null, rerunName: null };

// ---------- shell ----------
const r = {};
function buildShell() {
  const navBtn = (ic, label) => h('button', { type: 'button', class: 'dock-btn' }, icon(ic), h('span', null, label));
  const nav = h('nav', { class: 'dock glass', 'aria-label': S.nav.label },
    r.runsBtn = navBtn('history', S.nav.runs),
    r.evBtn = navBtn('shield', S.nav.evidence),
    r.howBtn = navBtn('info', S.nav.how));
  const top = h('header', { class: 'top' },
    h('div', { class: 'brand glass' }, h('h1', null, h('img', { class: 'lockup', src: new URL('./assets/lockup.svg', import.meta.url).href, alt: S.appName, width: '124', height: '26' }))),
    nav);

  r.canvas = h('canvas', { 'aria-label': S.scene.label, role: 'img' });
  r.overlay = h('div', { class: 'overlay' });
  r.legend = h('div', { class: 'legend glass', hidden: true, role: 'group', 'aria-label': S.scene.legend },
    STANCES.map((s) => h('span', { class: 'item' }, dot(s), STANCE_LABEL[s], ' ', r['lg_' + s] = h('span', { class: 'num' }, '0'))));
  r.cams = h('div', { class: 'cams glass', hidden: true, role: 'group', 'aria-label': S.scene.cameraGroup },
    Object.entries(S.scene.cameras).map(([k, label]) => (r['cam_' + k] = h('button', { type: 'button', 'aria-pressed': String(k === 'wide'), onclick: () => setCamera(k) }, label))));
  r.empty = h('div', { class: 'stage-empty' });
  r.hint = h('p', { class: 'scene-hint glass', hidden: true }, icon('move'), h('span', null, S.scene.hint));
  r.drawnNote = h('p', { class: 'scene-hint glass drawn-note', hidden: true, role: 'status' });
  r.fallbackNote = h('p', { class: 'scene-hint glass', hidden: true }, S.scene.fallback);
  r.drawerBody = h('div', { class: 'body' });
  r.drawerTitle = h('h2', { tabindex: '-1' }, S.resident.heading);
  r.drawer = h('aside', { class: 'drawer glass', hidden: true, 'aria-label': S.resident.heading },
    h('header', null, r.drawerTitle, h('button', { type: 'button', class: 'btn ghost', 'aria-label': S.resident.close, onclick: closeResident }, icon('x'))),
    r.drawerBody);
  r.viewport = h('div', { class: 'viewport' }, r.canvas, r.overlay, r.empty);
  const stage = h('section', { class: 'stage', 'aria-label': S.scene.label },
    r.viewport, h('div', { class: 'stage-ui' }, h('div', { class: 'stage-top' }, r.legend, buildGrouping()), r.drawer, h('div', { class: 'stage-foot' }, r.hint, r.drawnNote, r.fallbackNote, r.cams)));

  r.sampleBanner = h('div', { class: 'syn-note', hidden: true }, icon('info'), h('span', { id: 'sample-text' }));
  r.errorBox = h('div', { class: 'alert', role: 'alert', hidden: true });
  r.compose = h('section', { class: 'compose', 'aria-label': S.compose.heading });
  r.progressBody = h('div', { class: 'progress-body' });
  r.progWhere = h('div', { class: 'where', hidden: true });
  r.progress = h('section', { class: 'card', 'aria-label': S.run.heading, hidden: true }, r.progressBody, r.progWhere);
  r.brief = h('section', { class: 'card', 'aria-label': S.run.briefHeading, hidden: true });
  r.secVerdict = h('section', { class: 'card focal', 'aria-label': S.result.verdictHeading, hidden: true });
  r.secPeople = h('section', { class: 'card', 'aria-label': S.result.peopleHeading, hidden: true });
  r.secThemes = h('section', { class: 'card', 'aria-label': S.result.reasonsHeading, hidden: true });
  r.secUnclear = h('section', { class: 'card', 'aria-label': S.result.unclearHeading, hidden: true });
  r.rewrite = h('section', { class: 'card', 'aria-label': S.rewrite.heading, hidden: true });
  r.details = h('section', { class: 'card', 'aria-label': S.result.detailsHeading, hidden: true });
  r.announcement = h('section', { class: 'card', 'aria-label': S.compose.summaryHeading, hidden: true });
  r.secWhere = h('section', { class: 'card where', 'aria-label': S.map.heading, hidden: true });

  // Result tabs: Summary answers the sender; Details holds the evidence behind it.
  r.tabSummary = h('button', { type: 'button', role: 'tab', id: 'tab-summary', 'aria-controls': 'tp-summary', onclick: () => setTab('summary') }, S.result.tabs.summary);
  r.tabDetails = h('button', { type: 'button', role: 'tab', id: 'tab-details', 'aria-controls': 'tp-details', onclick: () => setTab('details') }, S.result.tabs.details);
  r.tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': S.result.heading }, r.tabSummary, r.tabDetails);
  r.copyLabel = document.createTextNode(S.result.copy);
  r.tabsRow = h('div', { class: 'tabs-row', hidden: true }, r.tablist,
    h('button', { type: 'button', class: 'btn ghost sm new-btn', title: S.compose.startOver, 'aria-label': S.compose.startOver, onclick: startOver }, icon('plus'), h('span', { class: 'btn-label' }, S.compose.startOver)));
  r.copyBtn = h('button', { type: 'button', class: 'btn copy-btn', hidden: true, onclick: copySummary }, icon('copy'), r.copyLabel);
  r.tablist.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const next = tab === 'summary' ? 'details' : 'summary'; setTab(next); (next === 'summary' ? r.tabSummary : r.tabDetails).focus(); }
  });
  r.tpSummary = h('div', { class: 'tabpanel', role: 'tabpanel', id: 'tp-summary', 'aria-labelledby': 'tab-summary' }, r.secVerdict, r.secPeople, r.secThemes, r.rewrite, r.copyBtn);
  r.tpDetails = h('div', { class: 'tabpanel', role: 'tabpanel', id: 'tp-details', 'aria-labelledby': 'tab-details', hidden: true }, r.secUnclear, r.details, r.secWhere, r.announcement, r.runFacts = h('div', { class: 'run-facts-wrap' }));
  r.result = h('div', { class: 'results', 'aria-label': S.result.heading }, r.tpSummary, r.tpDetails);
  r.sr = h('p', { class: 'vh', 'aria-live': 'polite' });
  r.collapseBtn = h('button', { type: 'button', class: 'btn ghost icon-btn panel-toggle', 'aria-controls': 'panel', 'aria-expanded': 'true', 'aria-label': S.panel.collapse, title: S.panel.collapse, onclick: () => setCollapsed(true) }, icon('panel-right-close'));
  r.panelHead = h('div', { class: 'panel-head' }, r.tabsRow, r.collapseBtn);
  r.panelTabText = h('span', { class: 'panel-tab-text' });
  r.panelTab = h('button', { type: 'button', class: 'panel-tab glass', hidden: true, 'aria-controls': 'panel', 'aria-expanded': 'false', title: S.panel.expand, onclick: () => setCollapsed(false) },
    icon('panel-right-open'), r.panelTabText, h('span', { class: 'vh' }, S.panel.expand));
  const panel = h('div', { class: 'panel glass', id: 'panel' }, r.panelHead, r.sampleBanner, r.errorBox, r.progress, r.brief, r.result, r.compose, r.sr);
  r.panel = panel;
  setTab('summary');

  r.dlgRuns = sheet(S.runs.heading);
  r.dlgEv = sheet(S.evidence.heading);
  r.dlgHow = sheet(S.how.heading);
  r.dlgImage = sheet(S.compose.imageLabel);
  r.dlgImage.el.classList.add('image-dialog');
  document.getElementById('app').append(top, h('main', { class: 'main' }, stage, panel, r.panelTab), r.dlgRuns.el, r.dlgEv.el, r.dlgHow.el, r.dlgImage.el);

  r.runsBtn.addEventListener('click', openRuns);
  r.evBtn.addEventListener('click', openEvidence);
  r.howBtn.addEventListener('click', () => { replace(r.dlgHow.body, h('div', { class: 'how' }, howView())); r.dlgHow.el.showModal(); });
  document.title = S.appName;
}

let tab = 'summary';
function setTab(name) {
  tab = name;
  r.tabSummary.setAttribute('aria-selected', String(name === 'summary'));
  r.tabDetails.setAttribute('aria-selected', String(name === 'details'));
  r.tabSummary.tabIndex = name === 'summary' ? 0 : -1;
  r.tabDetails.tabIndex = name === 'details' ? 0 : -1;
  r.tpSummary.hidden = name !== 'summary';
  r.tpDetails.hidden = name !== 'details';
  if (r.panel) r.panel.scrollTop = 0;
}

function sheet(title) {
  const body = h('div', { class: 'body' });
  const el = h('dialog', { class: 'sheet glass', 'aria-label': title },
    h('header', null, h('h2', null, title), h('button', { type: 'button', class: 'btn ghost', 'aria-label': S.how.close, onclick: () => el.close() }, icon('x'))),
    body);
  el.addEventListener('click', (ev) => { if (ev.target === el) el.close(); });
  return { el, body };
}

async function openRuns() {
  replace(r.dlgRuns.body, h('p', { class: 'muted' }, S.runs.loading));
  r.dlgRuns.el.showModal();
  const recorded = [];
  for (const name of RECORDED) {
    try { recorded.push(sampleSummary(name, await loadSample(name))); } catch (e) { /* sample missing on this server */ }
  }
  let runs = [];
  try { runs = await listRuns(); } catch (e) { runs = []; }
  replace(r.dlgRuns.body, runsView(runs, recorded));
}
const RECORDED = ['pickleball_base'];

async function openEvidence() {
  replace(r.dlgEv.body, h('p', { class: 'muted' }, S.runs.loading));
  r.dlgEv.el.showModal();
  let data = null;
  try {
    const res = await fetch(new URL('./evaluation.json', import.meta.url));
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) data = await res.json();
  } catch (e) { data = null; }
  let source = null;
  try {
    const res = await fetch(new URL('./evidence-sources.json', import.meta.url));
    if (res.ok) source = await res.json();
  } catch (e) { source = null; }
  replace(r.dlgEv.body, evidenceView(data, source));
}

// ---------- scene ----------
const hex = (v) => (typeof v === 'number' ? '#' + v.toString(16).padStart(6, '0') : v);
function applyColours(c) {
  colours = c;
  for (const k of ['support', 'neutral', 'oppose', 'pending']) if (c && c[k] != null) document.documentElement.style.setProperty(`--c-${k}`, hex(c[k]));
}

/** Canvas pixels the floating panel covers, so the scene can frame the crowd and its bubbles beside it. */
function sceneInset() {
  if (collapsed) return { right: 0, bottom: 0 };
  const p = r.panel.getBoundingClientRect();
  const phone = window.matchMedia('(max-width: 960px)').matches;
  return phone ? { right: 0, bottom: Math.round(window.innerHeight - p.top) } : { right: Math.round(window.innerWidth - p.left), bottom: 0 };
}
window.addEventListener('resize', () => { if (scene && scene.setInset) scene.setInset(sceneInset()); });

// The scene builds one place at createScene; another place needs a new scene on a fresh canvas.
const KNOWN_PLACES = ['court', 'station', 'airport', 'void_deck'];
let currentPlace = null;
let placeQueue = Promise.resolve();

const placeFor = (p) => (KNOWN_PLACES.includes(p) ? p : 'court');

/** Show the set for `place` (unknown places fall back to the court), then replay the current run onto it. */
function switchPlace(place) {
  const want = placeFor(place);
  placeQueue = placeQueue.then(async () => {
    if (want === currentPlace && scene) return;
    if (scene) {
      try { scene.dispose(); } catch (e) { /* already gone */ }
      scene = null;
      const fresh = h('canvas', { 'aria-label': S.scene.label, role: 'img' });
      r.canvas.replaceWith(fresh);
      r.canvas = fresh;
    }
    currentPlace = want;
    await initScene(want);
    replayScene();
  });
  sceneP = placeQueue;
  return placeQueue;
}

/** Put the run so far onto a newly built scene: setting, crowd, reactions, themes, grouping, shift. */
function replayScene() {
  if (!scene) return;
  if (st.scene && scene.setSetting) scene.setSetting(st.scene);
  if (!st.residents.size) return;
  const all = [...st.residents.values()].filter(isDrawn);
  scene.setCrowd(all.map((x) => ({ ...x, status: 'pending' })));
  for (const x of all) if (x.status === 'done') scene.setReaction(x);
  if (st.analysis) scene.setThemes(st.analysis.themes || [], drawnThemeMap());
  if (grouping.mode === 'reason' && scene.setGrouping) { grouping.ready = true; scene.setGrouping('reason'); drawGrouping(); }
  if (st.compare && scene.showShift) scene.showShift(drawnMoves(st.compare.moves));
  if (st.openResident && scene.focus) scene.focus(st.openResident);
}

async function initScene(place = 'court') {
  const opts = { place, maxPeople: SCENE_MAX, quality: params.get('quality') || 'auto', overlay: r.overlay, inset: sceneInset() };
  currentPlace = place;
  let mod = null;
  try { mod = await import('../scene/index.js'); } catch (e) { mod = null; }
  let made = null;
  if (mod) {
    try {
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('scene timeout')), 12000));
      made = await Promise.race([mod.createScene(r.canvas, opts), timeout]);
      applyColours(mod.STANCE_COLOURS);
      // Blurring glass over a software-rendered canvas stalls the page, so blur only on a GPU.
      try { if (made.stats && !made.stats().software) document.documentElement.classList.add('blur'); } catch (e) { /* stats unavailable */ }
    } catch (e) { made = null; }
  }
  if (!made) {
    const fb = await import('./scene-fallback.js');
    const fresh = h('canvas', { 'aria-label': S.scene.label, role: 'img' });
    r.canvas.replaceWith(fresh);
    r.canvas = fresh;
    made = await fb.createScene(fresh, opts);
    applyColours(fb.STANCE_COLOURS);
    r.fallbackNote.hidden = false;
  }
  scene = made;
  scene.on('select', (id) => openResident(id));
  wireGrouping();
  if (scene.controlsHint && !sessionStorage.getItem('itt-hint')) {
    r.hint.hidden = false;
    const dismiss = () => {
      sessionStorage.setItem('itt-hint', '1');
      r.hint.classList.add('is-leaving');
      setTimeout(() => { r.hint.hidden = true; }, 200);
      for (const t of ['pointerdown', 'wheel', 'keydown']) r.canvas.removeEventListener(t, dismiss);
    };
    for (const t of ['pointerdown', 'wheel', 'keydown']) r.canvas.addEventListener(t, dismiss);
  }
}

/** Preset buttons move the camera; an automatic change (auto) leaves a camera the visitor is flying alone. */
function setCamera(k, auto) {
  if (scene && !(auto && scene.freeCamera)) scene.setCamera(k);
  for (const c of Object.keys(S.scene.cameras)) r['cam_' + c].setAttribute('aria-pressed', String(c === k));
}

// ---------- grouping control: the sender decides when residents regroup by reason ----------
const grouping = { mode: 'stake', ready: false, busy: false, auto: null };

function buildGrouping() {
  const seg = (mode) => h('button', { type: 'button', 'aria-pressed': String(mode === 'stake'), onclick: () => chooseGrouping(mode) }, S.grouping[mode]);
  r.grpStake = seg('stake');
  r.grpReason = seg('reason');
  r.grpReason.disabled = true;
  r.grpStatus = h('span', { class: 'grp-status', role: 'status' });
  r.grpPrompt = h('button', { type: 'button', class: 'btn primary sm', hidden: true, onclick: () => chooseGrouping('reason') }, S.grouping.action);
  r.grouping = h('div', { class: 'grouping glass', hidden: true, role: 'group', 'aria-label': S.grouping.label },
    h('div', { class: 'seg' }, r.grpStake, r.grpReason), r.grpStatus, r.grpPrompt);
  return r.grouping;
}

function chooseGrouping(mode) {
  if (!scene || !scene.setGrouping || (mode === 'reason' && !grouping.ready) || mode === grouping.mode) return;
  if (grouping.auto) { clearTimeout(grouping.auto); grouping.auto = null; }
  grouping.mode = mode;
  scene.setGrouping(mode);
  drawGrouping();
}

function drawGrouping(status) {
  if (!r.grouping) return;
  r.grpStake.setAttribute('aria-pressed', String(grouping.mode === 'stake'));
  r.grpReason.setAttribute('aria-pressed', String(grouping.mode === 'reason'));
  r.grpReason.disabled = !grouping.ready;
  r.grpPrompt.hidden = !(grouping.ready && grouping.mode === 'stake' && !grouping.busy);
  r.grpStatus.textContent = status || (grouping.ready && grouping.mode === 'stake' ? S.grouping.ready : '');
  r.grpStatus.hidden = !r.grpStatus.textContent;
}

function resetGrouping() {
  if (grouping.auto) clearTimeout(grouping.auto);
  Object.assign(grouping, { mode: 'stake', ready: false, busy: false, auto: null });
  if (r.grouping) { r.grouping.hidden = true; drawGrouping(); }
}

function wireGrouping() {
  if (!scene || !scene.setGrouping || !scene.on) return;
  scene.on('groupingavailable', () => {
    grouping.ready = true;
    drawGrouping();
    // Replays move on by themselves after a short beat, so the regrouping is still seen.
    if (sampleName && autoplay) grouping.auto = setTimeout(() => chooseGrouping('reason'), 1800 / speed);
  });
  scene.on('grouping', (g) => {
    const moving = ['announce', 'gather', 'release', 'disperse'].includes(g.phase);
    grouping.busy = moving;
    const total = st.residents.size;
    drawGrouping(moving ? S.grouping.progress(Math.round(g.progress * total), total) : null);
  });
}

/** Verdict, groups, reasons and edits as plain text for pasting into a message or minutes. */
async function copySummary() {
  const a = st.analysis;
  if (!a) return;
  const P = (x) => `${Math.round(x * 100)}%`;
  const lines = [st.brief && st.brief.title ? st.brief.title : S.compose.summaryHeading, '', `${S.result.verdictHeading}: ${verdictSentence(a, st.findings, (st.brief && st.brief.stakes) || [])}`,
    ['support', 'neutral', 'oppose'].map((k) => `${STANCE_LABEL[k]} ${P(a.stance[k].share)}`).join(', ')];
  const themes = (a.themes || []).slice(0, 5);
  if (themes.length) lines.push('', `${S.result.reasonsHeading}:`, ...themes.map((t) => `- ${t.name || t.label}: ${S.result.residentCount(t.count)}`));
  const edits = (st.findings && st.findings.rewrite_suggestions) || [];
  if (edits.length) lines.push('', `${S.result.suggestionsHeading}:`, ...edits.map((e, i) => `${i + 1}. ${e.suggestion}`));
  lines.push('', S.syntheticNote);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    r.copyLabel.textContent = S.result.copied;
  } catch (e) {
    r.copyLabel.textContent = S.result.copyFailed;
  }
  setTimeout(() => { r.copyLabel.textContent = S.result.copy; }, 2000);
}

// ---------- crowd larger than the scene ----------
// The scene draws at most SCENE_MAX figures: the residents with the lowest draw index. The draw is ordered so
// any prefix keeps the crowd's region, age and sex mix; every resident still counts in the results.
const SCENE_MAX = 300;

function drawnSet(residents) {
  const order = residents.map((x, i) => ({ id: x.id, k: x.index != null ? x.index : i })).sort((a, b) => a.k - b.k);
  return new Set(order.slice(0, SCENE_MAX).map((x) => x.id));
}

const isDrawn = (x) => !st.drawn || st.drawn.has(x.id || x.resident_id);
const drawnMoves = (moves) => (moves || []).filter(isDrawn);

function drawnThemeMap() {
  if (!st.drawn) return st.themeMap;
  return Object.fromEntries(Object.entries(st.themeMap || {}).filter(([id]) => st.drawn.has(id)));
}

function drawDrawnNote() {
  const total = st.residents.size;
  r.drawnNote.hidden = total <= SCENE_MAX;
  r.drawnNote.textContent = total > SCENE_MAX ? S.drawnNote(SCENE_MAX, total) : '';
}

// ---------- resident drawer ----------
function openResident(id) {
  const res = st.residents.get(id);
  if (!res) return;
  st.openResident = id;
  const theme = st.analysis && (st.analysis.themes || []).find((t) => t.id === res.theme_id);
  stopVoice();
  replace(r.drawerBody, res.status === 'done' && st.runId ? voiceControl(id) : null, residentView(res, theme && theme.label, (st.brief && st.brief.stakes) || []));
  r.drawer.hidden = false;
  if (scene) scene.focus(id);
  for (const c of Object.keys(S.scene.cameras)) r['cam_' + c].setAttribute('aria-pressed', 'false');
  r.drawerTitle.focus({ preventScroll: true });
}

function closeResident() {
  stopVoice();
  st.openResident = null;
  r.drawer.hidden = true;
  if (scene) scene.focus(null);
  setCamera('wide', true);
  setThemePressed(null);
}

// ---------- error helper ----------
function showAlert(el, title, msg) {
  replace(el, icon('alert', 18), h('div', null, h('strong', null, title), msg ? h('span', null, msg) : null));
  el.hidden = false;
}

// ---------- compose ----------
function slug(text, taken) {
  const words = String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4);
  let base = words.join('_') || 'stake';
  if (!/^[a-z]/.test(base)) base = 's_' + base;
  base = base.slice(0, 34);
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
  return id;
}

/** Extra POST /runs fields for the chosen audience, with stake ids filled in. */
function collectReach() {
  const extra = audience ? audience.reachBody() : { scope: draft.scope, areas: draft.areas, stakes: draft.stakes };
  if (extra.error) return { error: extra.error };
  if (extra.stakes) {
    const taken = new Set(extra.stakes.map((k) => k.id).filter(Boolean));
    extra.stakes = extra.stakes.map((k) => {
      if (k.id) return k;
      const id = slug(k.statement_true, taken);
      taken.add(id);
      return { ...k, id };
    });
    if (!extra.stakes.length) delete extra.stakes;
  }
  return { body: extra };
}

let audience = null;
let examples = [{ id: 'pickleball', label: S.compose.examplePickleball, text: DEMO_TEXT, image: 'examples/pickleball.png', scope: 'areas', areas: [...S.compose.demoAreas], stakes: S.compose.demoStakes }];
const examplesP = fetch(new URL('./examples.json', import.meta.url))
  .then((res) => (res.ok && (res.headers.get('content-type') || '').includes('json') ? res.json() : null))
  .then((data) => {
    const list = data && (Array.isArray(data) ? data : data.examples);
    if (Array.isArray(list) && list.length) examples = list;
    const current = examples.find((ex) => ex.text === draft.text);
    if (current) {
      if (!draft.imageUrl) setImage(exampleImage(current));
      Object.assign(draft, exampleOrigin(current));
    }
  })
  .catch(() => {});

/** Load an example: its text, its notice image, and its audience when it names towns. */
function useExample(ex) {
  if (ex.place) switchPlace(ex.place);
  draft.text = ex.text;
  setImage(exampleImage(ex));
  Object.assign(draft, exampleOrigin(ex));
  const towns = ex.scope === 'areas' && (ex.areas || []).length;
  draft.example = !!towns;
  draft.scope = towns ? 'areas' : 'national';
  draft.areas = towns ? [...ex.areas] : [];
  draft.stakes = towns ? (ex.stakes || []).map((k) => ({ ...k })) : [];
  draft.choice = towns ? 'chosen' : null;
}

/** A plain edit: once the text is no longer an example's, the example's towns no longer apply. */
function editText(text) {
  draft.text = text;
  // A pasted or edited notice has no known sender or source.
  if (!examples.some((ex) => ex.text === text)) { draft.sender = null; draft.source = null; }
  if (draft.example && !examples.some((ex) => ex.text === text)) {
    draft.example = false;
    draft.areas = [];
    draft.stakes = [];
    draft.choice = null;
  }
}

/** Who issued an example and where it was reported; ingest reads both to place the notice. */
function exampleOrigin(ex) {
  const src = ex.image_source;
  return {
    sender: ex.sender || null,
    source: src ? [src.outlet, src.date, src.url].filter(Boolean).join(', ') : null,
  };
}

function exampleImage(ex) {
  return ex.image ? { url: new URL(ex.image, import.meta.url).href, name: ex.image.split('/').pop(), b64: null, source: ex.image_source || null } : null;
}

function setImage(img) {
  if (draft.imageUrl && draft.imageUrl.startsWith('blob:')) URL.revokeObjectURL(draft.imageUrl);
  draft.imageUrl = img ? img.url : null;
  draft.imageName = img ? img.name : null;
  draft.imageB64 = img ? img.b64 : null;
  draft.imageSource = img ? img.source || null : null;
}

function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso || '') : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The attached image as base64, read once from an example's file when needed. */
async function imageReady() {
  if (!draft.imageUrl) return undefined;
  if (!draft.imageB64) {
    try { draft.imageB64 = await fileToBase64(await (await fetch(draft.imageUrl)).blob()); } catch (e) { return undefined; }
  }
  return draft.imageB64;
}

/** Fields the audience preview and the run share, so the run reads ingest from the cache. */
function noticeBody() {
  return {
    text: draft.text.trim() || undefined,
    image_base64: draft.imageB64 || undefined,
    audience_note: draft.audience.trim() || undefined,
    sender: draft.sender || undefined,
    source: draft.source || undefined,
    n: draft.n,
  };
}

async function refreshAudience() {
  await imageReady();
  if (audience) audience.refresh();
}

function openImage() {
  if (!draft.imageUrl) return;
  replace(r.dlgImage.body, h('img', { class: 'image-large', src: draft.imageUrl, alt: S.compose.imageAlt(draft.imageName || '') }));
  r.dlgImage.el.showModal();
}

function renderCompose() {
  if (phase !== 'compose') {
    r.compose.hidden = true;
    replace(r.announcement,
      h('h2', null, S.compose.summaryHeading),
      h('p', { class: 'full-text' }, st.text || ''));
    r.announcement.hidden = false;
    return;
  }
  r.compose.hidden = false;
  r.announcement.hidden = true;
  const err = h('div', { class: 'alert', role: 'alert', hidden: true });
  const text = h('textarea', { id: 'f-text', rows: '6', name: 'text', placeholder: S.compose.textPlaceholder, 'aria-label': S.compose.textLabel });
  text.value = draft.text;
  const clear = h('button', { type: 'button', class: 'btn ghost sm', hidden: !draft.text }, icon('x'), S.compose.clearText);

  const chips = h('div', { class: 'examples', role: 'group', 'aria-label': S.compose.examplesLabel });
  const drawChips = () => replace(chips,
    h('span', { class: 'examples-label' }, S.compose.examplesLabel),
    examples.map((ex) => h('button', {
      type: 'button', class: 'example', 'aria-pressed': String(draft.text === ex.text),
      onclick: () => {
        useExample(ex);
        text.value = ex.text;
        syncText();
        drawImg();
        refreshAudience();
      },
    }, ex.label)));
  drawChips();
  examplesP.then(() => { drawChips(); drawImg(); });

  const syncText = () => {
    clear.hidden = !draft.text;
    chips.querySelectorAll('.example').forEach((b, i) => b.setAttribute('aria-pressed', String(!!examples[i] && draft.text === examples[i].text)));
  };
  text.addEventListener('input', () => {
    editText(text.value);
    syncText();
    if (audience) audience.textChanged();
  });
  text.addEventListener('blur', () => { if (audience) audience.refresh(); });
  clear.addEventListener('click', () => {
    editText('');
    text.value = '';
    syncText();
    text.focus();
  });

  const file = h('input', { type: 'file', id: 'f-img', class: 'vh', accept: 'image/png,image/jpeg,image/webp' });
  const preview = h('div', { class: 'image-preview' });
  const drawImg = () => {
    if (!draft.imageUrl) { preview.hidden = true; preview.replaceChildren(); return; }
    preview.hidden = false;
    replace(preview,
      h('button', { type: 'button', class: 'thumb', 'aria-label': S.compose.imageOpen(draft.imageName || ''), onclick: openImage },
        h('img', { src: draft.imageUrl, alt: '' })),
      h('div', { class: 'image-meta' },
        h('span', { class: 'image-name' }, draft.imageName || S.compose.imageLabel),
        draft.imageSource ? h('p', { class: 'image-credit' },
          h('a', { href: draft.imageSource.url, target: '_blank', rel: 'noopener' }, draft.imageSource.outlet),
          h('span', { class: 'num' }, formatDate(draft.imageSource.date))) : null,
        h('button', { type: 'button', class: 'link-btn', onclick: openImage }, S.compose.imageView)),
      h('button', { type: 'button', class: 'btn ghost sm', 'aria-label': S.compose.imageRemove, onclick: () => { setImage(null); file.value = ''; drawImg(); refreshAudience(); } }, icon('x'), S.compose.imageRemoveShort));
  };
  const takeFile = async (f) => {
    if (!f) return;
    err.hidden = true;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { showAlert(err, S.compose.imageType); return; }
    if (f.size > 4 * 1024 * 1024) { showAlert(err, S.compose.imageTooLarge); return; }
    setImage({ url: URL.createObjectURL(f), name: f.name || S.compose.imageLabel, b64: await fileToBase64(f) });
    drawImg();
    refreshAudience();
  };
  file.addEventListener('change', () => { takeFile(file.files && file.files[0]); file.value = ''; });
  text.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (item) { e.preventDefault(); takeFile(item.getAsFile()); }
  });
  text.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); text.classList.add('is-drop'); } });
  text.addEventListener('dragleave', () => text.classList.remove('is-drop'));
  text.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    text.classList.remove('is-drop');
    if (f) { e.preventDefault(); takeFile(f); }
  });
  const addImage = h('label', { class: 'btn ghost sm', for: 'f-img', tabindex: '0', role: 'button', title: S.compose.imageHelp, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } } }, icon('image'), S.compose.imageChoose);
  drawImg();

  const audienceSlot = h('div', { class: 'audience-slot' });
  const run = h('button', { type: 'submit', class: 'btn primary block' }, icon('play'), S.compose.run);
  const form = h('form', { class: 'compose-form', novalidate: true },
    h('h2', { class: 'focal-heading' }, S.compose.heading),
    h('div', { class: 'field' },
      text,
      preview,
      h('div', { class: 'text-actions' }, h('div', { class: 'image-row' }, addImage, file), clear)),
    chips,
    audienceSlot,
    err,
    h('div', { class: 'actions dock' }, run, h('p', { class: 'help' }, S.syntheticNote)));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    err.hidden = true;
    if (!draft.text.trim() && !draft.imageUrl) { showAlert(err, S.compose.empty); return; }
    const reach = collectReach();
    if (reach.error) { showAlert(err, reach.error); return; }
    run.disabled = true;
    try {
      if (sampleName) await startSample(true);
      else { await imageReady(); await startLive({ ...noticeBody(), ...reach.body }, 'base'); }
    } catch (e) {
      showAlert(err, S.run.submitFailed, e instanceof ApiError ? e.message : S.run.network);
      run.disabled = false;
    }
  });
  replace(r.compose, form);
  mountAudience(audienceSlot);
}

async function mountAudience(slot) {
  try {
    const mod = await import('./audience.js');
    if (!audience) {
      audience = mod.createAudience({
        draft,
        getBody: noticeBody,
      });
      if (!sampleName) examplesP.then(refreshAudience);
    }
    replace(slot, audience.el);
  } catch (e) {
    replace(slot, h('p', { class: 'help' }, S.compose.audienceUnavailable));
  }
}

function startOver() { location.href = location.pathname + (sampleName ? `?sample=${encodeURIComponent(sampleName)}${autoplay ? '&autoplay=1' : ''}${params.get('speed') ? '&speed=' + encodeURIComponent(params.get('speed')) : ''}` : ''); }

// ---------- run lifecycle ----------
function begin(kind, meta = {}) {
  if (stopStream) { stopStream(); stopStream = null; }
  const keepText = meta.text != null ? meta.text : st.text;
  const prevResidents = st.residents;
  st = freshState(kind);
  st.text = keepText;
  st.audience = meta.audience != null ? meta.audience : draft.audience;
  st.n = meta.n || draft.n;
  st.runId = meta.runId || null;
  setPhase('running');
  r.errorBox.hidden = true;
  for (const el of [r.brief, r.rewrite, r.details, r.secVerdict, r.secPeople, r.secThemes, r.secUnclear, r.secWhere]) el.hidden = true;
  for (const el of [r.secVerdict, r.secPeople, r.secThemes, r.secUnclear, r.details, r.rewrite]) el.replaceChildren();
  r.tabsRow.hidden = true;
  r.copyBtn.hidden = true;
  r.runFacts.replaceChildren();
  r.drawnNote.hidden = true;
  setTab('summary');
  resetGrouping();
  closeDrawerQuiet();
  renderCompose();
  renderProgress();
  void prevResidents;
  r.panel.scrollTop = 0;
}

function setPhase(p) {
  phase = p;
  document.getElementById('app').dataset.phase = p;
  drawPanelTab();
}

// ---------- collapsible panel: the scene can take the whole window ----------
let collapsed = sessionStorage.getItem('itt-panel') === 'collapsed';

function setCollapsed(on) {
  collapsed = on;
  sessionStorage.setItem('itt-panel', on ? 'collapsed' : 'open');
  document.getElementById('app').classList.toggle('panel-collapsed', on);
  r.panel.setAttribute('aria-hidden', String(on));
  r.panel.inert = on;
  r.panelTab.hidden = !on;
  r.collapseBtn.setAttribute('aria-expanded', String(!on));
  drawPanelTab();
  if (scene && scene.setInset) scene.setInset(sceneInset());
  (on ? r.panelTab : r.collapseBtn).focus({ preventScroll: true });
}

/** The collapsed tab says what the run is doing: the stage, the stance counts, or the first screen. */
function drawPanelTab() {
  if (!r.panelTabText) return;
  const c = { support: 0, neutral: 0, oppose: 0 };
  for (const x of st.residents.values()) if (x.status === 'done' && c[x.stance] != null) c[x.stance]++;
  const reacted = c.support + c.neutral + c.oppose;
  if (phase === 'compose') { replace(r.panelTabText, S.panel.compose); return; }
  if (phase === 'running' && !reacted) {
    const s = STAGE_ORDER.find((k) => st.stages[k] === 'running');
    replace(r.panelTabText, s ? S.run.stages[s] : S.run.heading);
    return;
  }
  replace(r.panelTabText, STANCES.map((s) => h('span', { class: 'tab-count' }, dot(s), h('span', { class: 'vh' }, STANCE_LABEL[s] + ' '), h('span', { class: 'num' }, String(c[s])))));
}

function closeDrawerQuiet() { stopVoice(); r.drawer.hidden = true; }

// ---------- resident voice ----------
const audio = new Audio();
const voiceUrls = new Map();
let voiceReset = null;

function stopVoice() {
  audio.pause();
  if (voiceReset) { const f = voiceReset; voiceReset = null; f(); }
}
audio.addEventListener('ended', stopVoice);

function voiceControl(residentId) {
  const msg = h('p', { class: 'help', role: 'status', hidden: true });
  const label = document.createTextNode(S.voice.hear);
  let ic = icon('volume');
  const btn = h('button', { type: 'button', class: 'btn sm' }, ic, label);
  const root = h('div', { class: 'voice' }, btn, msg);
  const setState = (state) => {
    const next = state === 'loading' ? icon('loader') : state === 'playing' ? icon('square') : icon('volume');
    if (state === 'loading') next.classList.add('spin');
    ic.replaceWith(next);
    ic = next;
    label.textContent = state === 'loading' ? S.voice.preparing : state === 'playing' ? S.voice.stop : S.voice.hear;
    btn.disabled = state === 'loading';
    btn.setAttribute('aria-pressed', String(state === 'playing'));
  };
  const fail = (text) => { msg.textContent = text; msg.hidden = false; setState('idle'); };
  btn.addEventListener('click', async () => {
    if (voiceReset && btn.getAttribute('aria-pressed') === 'true') { stopVoice(); return; }
    stopVoice();
    msg.hidden = true;
    let url = voiceUrls.get(residentId);
    if (!url) {
      setState('loading');
      try {
        url = await getResidentVoice(st.runId, residentId);
        voiceUrls.set(residentId, url);
      } catch (e) {
        const code = (e && e.code) || 'provider_error';
        // Recorded replays have no stored run on the server, so the control goes rather than erroring.
        if (code === 'run_not_found' && sampleName) { root.remove(); return; }
        fail(S.voice.errors[code] || S.voice.errors.provider_error);
        return;
      }
      if (!root.isConnected) { setState('idle'); return; }
    }
    audio.src = url;
    try { await audio.play(); } catch (e) { fail(S.voice.errors.playback); return; }
    voiceReset = () => setState('idle');
    setState('playing');
  });
  return root;
}

async function startLive(body, kind) {
  const res = await postRun(body);
  begin(kind, { runId: res.run_id, text: body.text || '', n: body.n || draft.n, audience: body.audience_note || '' });
  await sceneP;
  stopStream = openEvents(res.run_id, handleEvent, () => showAlert(r.errorBox, S.run.failed, S.run.connection));
}

async function startRewrite(text, errEl, btn) {
  errEl.hidden = true;
  btn.disabled = true;
  try {
    if (sampleName) {
      if (!sample.rerun) { showAlert(errEl, S.sample.noRewrite); btn.disabled = false; return; }
      await startSampleRerun();
      return;
    }
    await startLive({ text, previous_run_id: st.runId, audience_note: st.audience || undefined }, 'rerun');
  } catch (e) {
    showAlert(errEl, S.run.submitFailed, e instanceof ApiError ? e.message : S.run.network);
    btn.disabled = false;
  }
}

// ---------- events ----------
let progressQueued = false;
function queueProgress() {
  if (progressQueued) return;
  progressQueued = true;
  requestAnimationFrame(() => { progressQueued = false; renderProgress(); updateLegend(); });
}

function handleEvent(name, d) {
  switch (name) {
    case 'status': st.status = d.status; break;
    case 'stage': {
      const s = d.status;
      st.stages[d.stage] = s === 'started' ? 'running' : s;
      renderProgress();
      r.sr.textContent = `${S.run.stages[d.stage] || d.stage}: ${S.run.stageState[st.stages[d.stage]] || ''}`;
      break;
    }
    case 'crowd': {
      st.residents = new Map(d.residents.map((x) => { const { card, ...rest } = x; return [x.id, { ...rest, status: 'pending' }]; }));
      r.empty.hidden = true;
      r.legend.hidden = false;
      r.cams.hidden = false;
      if (scene && scene.setGrouping) { r.grouping.hidden = false; drawGrouping(); }
      st.drawn = drawnSet(d.residents);
      drawDrawnNote();
      if (scene) { scene.setCrowd([...st.residents.values()].filter(isDrawn)); }
      setCamera('crowd', true);
      st.counts = countByArea(d.residents);
      replace(r.progWhere, whereBlock());
      r.progWhere.hidden = false;
      renderProgress(); updateLegend();
      break;
    }
    case 'brief':
      st.brief = d.brief;
      renderBrief();
      break;
    case 'scene':
      st.scene = d.scene;
      if (placeFor(d.scene && d.scene.place) !== currentPlace) switchPlace(d.scene.place);
      else if (scene && scene.setSetting) scene.setSetting(d.scene);
      break;
    case 'resident': {
      const { card, ...res } = d.resident;
      st.residents.set(res.id, res);
      st.reacted++;
      if (scene && isDrawn(res)) scene.setReaction(res);
      queueProgress();
      break;
    }
    case 'analysis': {
      st.analysis = d.analysis;
      st.themeMap = d.themes || {};
      if (scene) scene.setThemes(d.analysis.themes || [], drawnThemeMap());
      for (const [id, tid] of Object.entries(st.themeMap)) { const x = st.residents.get(id); if (x) x.theme_id = tid; }
      renderResult();
      break;
    }
    case 'themes': {
      // Names and summaries arrive after the analysis; merge them into the themes already shown.
      if (!st.analysis) break;
      const byId = new Map((d.themes || []).map((t) => [t.id, t]));
      st.analysis.themes = (st.analysis.themes || []).map((t) => (byId.has(t.id) ? { ...t, name: byId.get(t.id).name ?? t.name, summary: byId.get(t.id).summary ?? t.summary } : t));
      section(r.secThemes, S.result.reasonsHeading, themesView(st.analysis, onTheme, st.selectedTheme));
      break;
    }
    case 'findings': st.findings = d.findings; renderFindings(); break;
    case 'compare': {
      st.compare = d.compare;
      renderVerdict();
      renderDetails();
      if (scene) scene.showShift(drawnMoves(d.compare.moves));
      break;
    }
    case 'error': st.error = d.error; showAlert(r.errorBox, S.run.failed, d.error); break;
    case 'done': finish(d); break;
  }
}

function finish(d) {
  st.done = true;
  st.status = d.status;
  st.totals = d.totals || null;
  setPhase('result');
  if (d.status === 'failed' && !st.error) showAlert(r.errorBox, S.run.failed, '');
  if (d.status === 'stopped_cost_cap') showAlert(r.errorBox, S.run.stopped, '');
  renderProgress();
  updateLegend();
  setCamera('wide', true);
  renderDetails();
  renderRewrite();
  renderCompose();
  r.sr.textContent = '';
  if (sampleName && sample.rerun && st.kind === 'base' && autoplay) {
    setTimeout(() => { const b = r.rewrite.querySelector('button[type="submit"]'); if (b) b.click(); }, 4000 / speed);
  }
}

// ---------- renderers ----------
function updateLegend() {
  const c = { support: 0, neutral: 0, oppose: 0 };
  for (const x of st.residents.values()) if (x.status === 'done' && c[x.stance] != null) c[x.stance]++;
  for (const s of STANCES) r['lg_' + s].textContent = String(c[s]);
  if (collapsed) drawPanelTab();
}

function renderProgress() {
  if (collapsed) drawPanelTab();
  if (phase === 'compose' || (st.done && !st.error)) { r.progress.hidden = true; return; }
  r.progress.hidden = false;
  const stages = STAGE_ORDER.filter((s) => s !== 'compare' || st.kind === 'rerun');
  const total = st.residents.size || st.n;
  const pct = total ? Math.min(100, (st.reacted / total) * 100) : 0;
  const current = stages.find((s) => st.stages[s] === 'running') || stages.find((s) => !st.stages[s] || st.stages[s] === 'pending') || stages[stages.length - 1];
  const step = stages.indexOf(current) + 1;
  const failed = stages.some((s) => st.stages[s] === 'failed');
  const spin = icon(failed ? 'alert' : 'loader', 18);
  if (!failed) spin.classList.add('spin');
  replace(r.progressBody,
    h('div', { class: 'prog-head' },
      spin,
      h('div', { class: 'prog-stage' },
        h('h2', null, S.run.stages[current]),
        h('p', { class: 'help num' }, S.run.step(step, stages.length)))),
    h('div', { class: 'prog-steps', 'aria-hidden': 'true' }, stages.map((s) => h('span', { 'data-state': st.stages[s] || 'pending' }))),
    h('div', { class: 'prog-count' },
      h('div', { class: 'react-count' }, h('span', null, S.run.reacted), h('span', { class: 'num' }, `${st.reacted} ${S.run.of} ${total}`)),
      h('div', { class: 'meter', role: 'progressbar', 'aria-label': S.run.reacted, 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(st.reacted) }, h('span', { style: { width: `${pct}%` } }))));
}

function setThemePressed(id) {
  st.selectedTheme = id;
  r.secThemes.querySelectorAll('.theme').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === id)));
}

function onTheme(t) {
  if (st.selectedTheme === t.id) { closeResident(); return; }
  setThemePressed(t.id);
  if (t.quote_resident_id && st.residents.has(t.quote_resident_id)) openResident(t.quote_resident_id);
  else if (scene) scene.focus(null);
}

function whereBlock() {
  const map = residentsMap({ mode: 'counts', counts: st.counts, caption: crowdSentence(st.counts, st.brief && st.brief.reach) });
  return [h('h3', null, S.map.heading), map.el];
}

function renderBrief() {
  const b = st.brief;
  if (!b) return;
  const compact = b.summary || b.what_changes || '';
  replace(r.brief,
    h('h2', null, S.run.briefHeading),
    h('p', { class: 'brief-title' }, b.title),
    compact ? h('p', { class: 'summary-text' }, compact) : null,
    h('details', { class: 'more' }, h('summary', null, icon('chevron'), S.run.briefDetails), briefView(b)));
  r.brief.hidden = false;
}

function section(el, heading, body) {
  if (!body) { el.hidden = true; el.replaceChildren(); return; }
  replace(el, h('h2', null, heading), body);
  el.hidden = false;
}

function renderVerdict() {
  if (!st.analysis) return;
  if (st.compare) {
    section(r.secVerdict, S.compare.heading, h('div', null, whatChangedView(st.compare, onMove), disclaimerNote()));
    return;
  }
  section(r.secVerdict, S.result.verdictHeading, h('div', null, verdictView(st.analysis, st.findings, (st.brief && st.brief.stakes) || []), disclaimerNote()));
}

const moveCursor = {};
function onMove(t) {
  const key = `${t.before}>${t.after}`;
  const ids = ((st.compare && st.compare.moves) || []).filter((m) => m.before === t.before && m.after === t.after).map((m) => m.resident_id);
  if (!ids.length) return;
  moveCursor[key] = ((moveCursor[key] ?? -1) + 1) % ids.length;
  openResident(ids[moveCursor[key]]);
}

function renderDetails() {
  if (!st.analysis) return;
  const body = detailsView({ analysis: st.analysis, findings: st.findings, brief: st.brief, compare: st.compare, totals: st.totals });
  replace(r.details, body);
  r.details.hidden = false;
  replace(r.runFacts, runFacts(st.totals));
  r.tabsRow.hidden = false;
  r.copyBtn.hidden = false;
}

function renderResult() {
  const a = st.analysis;
  r.brief.hidden = true;
  renderVerdict();
  const people = peopleView(a, st.brief);
  section(r.secPeople, S.result.peopleHeading, people);
  if (st.counts) { replace(r.secWhere, whereBlock()); r.secWhere.hidden = false; }
  section(r.secThemes, S.result.reasonsHeading, (a.themes || []).length ? themesView(a, onTheme, st.selectedTheme) : null);
  section(r.secUnclear, S.result.unclearHeading, unclearView(st.findings, a));
  renderDetails();
}

function renderFindings() {
  if (!st.analysis) return;
  renderVerdict();
  section(r.secUnclear, S.result.unclearHeading, unclearView(st.findings, st.analysis));
  renderDetails();
  if (st.done) renderRewrite();
}

function renderRewrite() {
  r.rewrite.hidden = false;
  const seed = sampleName && sample.rerun && st.kind === 'base' ? (sample.rerun.request.text || st.text) : st.text;
  const ta = h('textarea', { id: 'rw-text', name: 'rewrite' });
  ta.value = seed;
  const err = h('div', { class: 'alert', role: 'alert', hidden: true });
  const btn = h('button', { type: 'submit', class: 'btn primary block' }, icon('rerun'), S.rewrite.run);
  // Apply puts the edit into the draft as its own paragraph and selects it, so the change is visible.
  const applyEdit = (s) => {
    editor.hidden = false;
    open.hidden = true;
    const base = ta.value.replace(/\s+$/, '');
    const start = base.length + 2;
    ta.value = `${base}\n\n${s.suggestion}`;
    ta.focus();
    ta.setSelectionRange(start, ta.value.length);
    ta.scrollTop = ta.scrollHeight;
  };
  const sugg = suggestionsView(st.findings, (s) => applyEdit(s));
  const editor = h('div', { class: 'rewrite-editor', hidden: true },
    h('p', { class: 'help' }, S.rewrite.help),
    h('div', { class: 'field' }, h('label', { for: 'rw-text' }, S.rewrite.label), ta),
    err,
    h('div', { class: 'actions' }, btn));
  const open = h('button', { type: 'button', class: 'btn primary block', onclick: () => { editor.hidden = false; open.hidden = true; ta.focus(); } }, icon('rerun'), S.rewrite.heading);
  const form = h('form', { class: 'rewrite-form', novalidate: true },
    sugg ? [h('h2', null, S.result.suggestionsHeading), sugg] : null,
    open,
    editor);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!sampleName && ta.value.trim() === st.text.trim()) { showAlert(err, S.rewrite.unchanged); return; }
    startRewrite(ta.value.trim(), err, btn);
  });
  replace(r.rewrite, form);
}

// ---------- replay ----------
function sampleBanner() {
  r.sampleBanner.hidden = false;
  r.sampleBanner.querySelector('#sample-text').textContent = S.sample.banner;
}

async function startSample(fromUser) {
  const log = sample.base;
  begin('base', { runId: log.run_id, text: log.request.text || '', n: log.request.n });
  await sceneP;
  stopReplay = playTimeline(buildTimeline(log, null), speed, handleEvent);
  void fromUser;
}

async function startSampleRerun() {
  const log = sample.rerun;
  const prevResidents = new Map(st.residents);
  begin('rerun', { runId: log.run_id, text: log.request.text || '', n: log.request.n });
  await sceneP;
  const prev = { residents: [...prevResidents.values()].map((x) => ({ id: x.id, stance: x.stance, theme_id: x.theme_id })) };
  stopReplay = playTimeline(buildTimeline(log, prev), speed, handleEvent);
}

async function prepareSample() {
  sampleBanner();
  const first = await loadSample(sampleName);
  if (first.kind === 'rerun') {
    sample.rerun = first;
    const baseName = sampleName.replace('rerun', 'base');
    sample.base = await loadSample(baseName);
  } else {
    sample.base = first;
    try { sample.rerun = await loadSample(sampleName.replace('base', 'rerun')); } catch (e) { sample.rerun = null; }
  }
  if (sample.base.scene && sample.base.scene.place) await switchPlace(sample.base.scene.place);
  draft.text = sample.base.request.text || '';
  draft.n = sample.base.request.n;
  const rq = sample.base.request;
  draft.scope = rq.scope || 'national';
  draft.areas = rq.areas || [];
  draft.stakes = (rq.stakes || []).map((k) => ({ ...k }));
  draft.example = false;
  st.text = draft.text;
}

// ---------- stored runs ----------
async function loadStored(id) {
  let log;
  try { log = await getRun(id); if (log.scene && log.scene.place) await switchPlace(log.scene.place); } catch (e) {
    showAlert(r.errorBox, S.errors.loadFailed, e instanceof ApiError && e.status === 404 ? S.errors.notFound : e.message);
    return;
  }
  if (log.status === 'queued' || log.status === 'running') {
    begin(log.kind, { runId: log.run_id, text: log.request.text || '', n: log.request.n });
    await sceneP;
    stopStream = openEvents(log.run_id, handleEvent, () => showAlert(r.errorBox, S.run.failed, S.run.connection));
    return;
  }
  begin(log.kind, { runId: log.run_id, text: log.request.text || '', n: log.request.n, audience: log.request.audience_note || '' });
  await sceneP;
  for (const e of buildTimeline(log, null)) handleEvent(e.name, e.data);
  if (log.error) showAlert(r.errorBox, S.run.failed, log.error);
}

// ---------- boot ----------
buildShell();
setPhase('compose');
if (collapsed) setCollapsed(true);
renderCompose();
sceneP = switchPlace('court');
(async () => {
  try {
    if (runParam) { await loadStored(runParam); return; }
    if (sampleName) {
      try { await prepareSample(); } catch (e) { showAlert(r.errorBox, S.sample.missing, ''); return; }
      renderCompose();
      if (autoplay) await startSample(false);
    }
  } catch (e) { showAlert(r.errorBox, S.errors.generic, e.message); }
})();
