// Turns a stored run log into the timed event sequence a live run would have produced.
const STRIP = ['stance', 'reaction', 'main_reason', 'would_do', 'confused_by', 'theme_id', 'card', 'cost_usd', 'latency_s', 'cached', 'error'];
const STAGES = ['ingest', 'scene', 'sample', 'cards', 'react', 'analyse', 'findings', 'compare'];

function pendingResident(r, prevById) {
  const o = { ...r, status: 'pending' };
  for (const k of STRIP) delete o[k];
  const p = prevById && prevById.get(r.id);
  if (p) {
    if (o.previous_stance == null) o.previous_stance = p.stance;
    if (o.previous_theme_id == null) o.previous_theme_id = p.theme_id;
  }
  return o;
}

export function buildTimeline(log, prevLog) {
  const prevById = prevLog ? new Map(prevLog.residents.map((r) => [r.id, r])) : null;
  const ev = [];
  const add = (t, name, data) => ev.push({ t, name, data });
  const stageDone = (t, s) => {
    const info = log.stages && log.stages[s];
    if (info && info.status === 'skipped') return;
    add(t, 'stage', { stage: s, ...(info || {}), status: 'done' });
  };
  const stageStart = (t, s) => {
    const info = log.stages && log.stages[s];
    if (info && info.status === 'skipped') return;
    add(t, 'stage', { stage: s, status: 'running' });
  };

  add(0, 'status', { status: 'running' });
  stageStart(0.1, 'ingest');
  add(2.0, 'brief', { brief: log.brief });
  if (log.scene) add(2.0, 'scene', { scene: log.scene });
  stageDone(2.0, 'ingest');
  stageStart(2.2, 'sample');
  add(2.6, 'crowd', { residents: log.residents.map((r) => pendingResident(r, prevById)) });
  stageDone(2.7, 'sample');
  stageStart(2.8, 'cards');
  stageDone(3.0, 'cards');
  stageStart(3.1, 'react');

  const n = log.residents.length;
  log.residents.forEach((r, i) => {
    const t = 3.3 + (16 - 3.3) * (n > 1 ? i / (n - 1) : 0);
    const { card, ...rest } = r;
    const p = prevById && prevById.get(r.id);
    if (p) {
      if (rest.previous_stance == null) rest.previous_stance = p.stance;
      if (rest.previous_theme_id == null) rest.previous_theme_id = p.theme_id;
    }
    add(t, 'resident', { resident: rest });
  });
  stageDone(16.3, 'react');
  stageStart(16.6, 'analyse');
  const themes = {};
  for (const r of log.residents) if (r.theme_id) themes[r.id] = r.theme_id;
  add(18.0, 'analysis', { analysis: log.analysis, themes });
  stageDone(18.1, 'analyse');
  stageStart(18.3, 'findings');
  add(21.0, 'findings', { findings: log.findings });
  stageDone(21.1, 'findings');
  if (log.compare) {
    stageStart(21.4, 'compare');
    add(23.5, 'compare', { compare: log.compare });
    stageDone(23.6, 'compare');
  }
  add(24.5, 'done', { status: log.status, totals: log.totals });
  return ev.sort((a, b) => a.t - b.t);
}

export function playTimeline(events, speed, handler, onDone) {
  const t0 = performance.now();
  let i = 0;
  let timer = 0;
  let cancelled = false;
  function tick() {
    if (cancelled) return;
    const now = ((performance.now() - t0) / 1000) * speed;
    while (i < events.length && events[i].t <= now) {
      const e = events[i++];
      handler(e.name, e.data);
    }
    if (i >= events.length) { onDone && onDone(); return; }
    timer = setTimeout(tick, 40);
  }
  tick();
  return () => { cancelled = true; clearTimeout(timer); };
}

export async function loadSample(name) {
  const safe = String(name).replace(/[^a-z0-9_]/gi, '');
  const urls = [new URL(`./samples/${safe}.json`, import.meta.url).href];
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const ct = r.headers.get('content-type') || '';
      if (!ct.includes('json')) continue;
      return await r.json();
    } catch (e) { /* try next */ }
  }
  throw new Error('sample not found');
}

export { STAGES };
