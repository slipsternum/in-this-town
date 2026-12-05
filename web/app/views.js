import { h, pct, pts } from './dom.js';
import { icon } from './icons.js';
import { S, STANCE_LABEL } from './strings.js';

const STANCES = ['support', 'neutral', 'oppose'];
const noiseOf = (c) => (c.flip_noise_band_points != null ? c.flip_noise_band_points : c.noise_band_points);

export const dot = (stance) => h('span', { class: `dot st-${stance}`, 'aria-hidden': 'true' });

export function stackedBar(shares, label, cls = '') {
  const parts = STANCES.map((s) => h('span', { class: `seg st-${s}`, style: { width: `${Math.max(0, shares[s] || 0) * 100}%` } }));
  const aria = `${label}: ${STANCES.map((s) => `${STANCE_LABEL[s]} ${pct(shares[s] || 0)}`).join(', ')}`;
  return h('div', { class: `bar ${cls}`, role: 'img', 'aria-label': aria }, parts);
}

function rangeTrack(share, lo, hi, stance) {
  return h('div', { class: 'track', 'aria-hidden': 'true' },
    h('span', { class: `ci st-${stance}`, style: { left: `${lo * 100}%`, width: `${Math.max(0.5, (hi - lo) * 100)}%` } }),
    h('span', { class: 'tick', style: { left: `${share * 100}%` } }));
}

export function stanceView(analysis) {
  const st = analysis.stance;
  const shares = Object.fromEntries(STANCES.map((s) => [s, st[s].share]));
  const rows = STANCES.map((s) => {
    const d = st[s];
    return h('div', { class: 'stance-row' },
      h('div', { class: 'stance-name' }, dot(s), STANCE_LABEL[s]),
      h('div', { class: 'stance-share num' }, pct(d.share, 1)),
      h('div', { class: 'stance-ci muted num' }, `${S.result.interval} ${pct(d.ci_low, 1)} to ${pct(d.ci_high, 1)}`),
      rangeTrack(d.share, d.ci_low, d.ci_high, s));
  });
  const band = analysis.stance.noise_band_points;
  return h('div', null,
    stackedBar(shares, S.result.stanceBarLabel, 'bar-lg'),
    h('div', { class: 'stance-rows' }, rows),
    h('p', { class: 'help' }, S.result.reacted(analysis.n_reacted, analysis.n_reacted + (analysis.n_failed || 0)), analysis.n_failed ? ' ' + S.result.failedResidents(analysis.n_failed) : ''),
    band != null ? h('p', { class: 'help' }, S.result.intervalHelp, ' ', S.result.noiseBand(Number(band).toFixed(1))) : null);
}

export function affectedView(analysis) {
  const a = analysis.affected;
  if (!a || !a.n) return null;
  const all = analysis.stance;
  return h('div', null,
    h('p', { class: 'help' }, S.result.affectedHelp(a.n), a.n < 20 ? ' ' + S.result.affectedSmall : ''),
    h('table', null,
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, S.result.stanceHeading),
        h('th', { scope: 'col', class: 'r' }, S.result.allResidents),
        h('th', { scope: 'col', class: 'r' }, `${S.result.withStake} (${a.n})`),
        h('th', { scope: 'col', class: 'r' }, S.result.affectedInterval))),
      h('tbody', null, STANCES.map((s) => h('tr', null,
        h('th', { scope: 'row' }, dot(s), STANCE_LABEL[s]),
        h('td', { class: 'r num' }, pct(all[s].share)),
        h('td', { class: 'r num' }, pct(a[s].share)),
        h('td', { class: 'r num' }, `${pct(a[s].ci_low)} to ${pct(a[s].ci_high)}`))))));
}

export function reachView(brief, n) {
  if (!brief) return null;
  const reach = brief.reach || { scope: 'national' };
  const count = n || 0;
  let line;
  if (reach.scope === 'areas' && (reach.planning_areas || []).length) line = S.result.reachAreas(count, reach.planning_areas.join(', '));
  else if (reach.scope === 'destination') line = S.result.reachDestination(count, reach.place);
  else line = S.result.reachNational(count);
  const stakes = brief.stakes || [];
  return h('div', null,
    h('p', { class: 'reach-line' }, line),
    reach.basis ? h('p', { class: 'help' }, `${S.result.reachBasis}: ${reach.basis}.`) : null,
    reach.note ? h('p', { class: 'help' }, reach.note) : null,
    stakes.length ? h('div', null,
      h('h4', { class: 'label' }, S.result.stakesHeading),
      h('ul', { class: 'stake-list' }, stakes.map((k) => h('li', null,
        h('p', { class: 'stake-true' }, k.statement_true),
        h('p', { class: 'help' }, h('span', { class: 'num' }, S.result.shareOf(pct(k.share))), ' ', S.result.shareBasis[k.share_basis] || k.share_basis, k.note ? `. ${k.note}` : '')))),
      h('p', { class: 'help' }, S.result.stakesHelp)) : null);
}

export function confusionView(analysis) {
  const c = analysis.confusion;
  const phrases = c.phrases || [];
  const max = Math.max(1, ...phrases.map((p) => p.count));
  return h('div', null,
    h('div', { class: 'stat' },
      h('div', { class: 'stat-value num' }, pct(c.rate, 1)),
      h('div', { class: 'stat-label' }, S.result.confusionRate, h('span', { class: 'muted num' }, ` (${c.count} of ${analysis.n_reacted}; ${S.result.interval} ${pct(c.ci_low, 1)} to ${pct(c.ci_high, 1)})`))),
    h('h4', { class: 'label' }, S.result.phrasesHeading),
    phrases.length
      ? h('ul', { class: 'phrases' }, phrases.map((p) => h('li', null,
          h('span', { class: 'phrase-text' }, p.phrase),
          h('span', { class: 'phrase-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${(p.count / max) * 100}%` } })),
          h('span', { class: 'muted num' }, S.result.mentions(p.count)))))
      : h('p', { class: 'muted' }, c.count ? S.result.phrasesNone : S.result.confusionNone));
}

const lower = (s) => STANCE_LABEL[s].toLowerCase();
const OTHER_REASONS = 'Other reasons';

function sharesOf(counts) {
  const total = Math.max(1, STANCES.reduce((a, s) => a + (counts[s] || 0), 0));
  return Object.fromEntries(STANCES.map((s) => [s, (counts[s] || 0) / total]));
}

function leadOf(shares) {
  return STANCES.reduce((best, s) => ((shares[s] || 0) > (shares[best] || 0) ? s : best), 'support');
}

export function roundPercents(text) {
  return String(text).replace(/(\d+(?:\.\d+)?)%/g, (_, v) => `${Math.round(parseFloat(v))}%`);
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);
function titleCase(words) {
  return words.map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/** Short Title Case label for a stake: a known label, else its id in words. */
export function stakeLabel(k) {
  if (S.result.stakeLabels[k.id]) return S.result.stakeLabels[k.id];
  return titleCase(String(k.id || '').split('_').filter(Boolean)) || shortLabel(k.statement_true, 32);
}

/** The stake group that leans differently from the crowd, as {stance, label}, or null. */
function standoutGroup(analysis, stakes, overall) {
  let best = null;
  for (const k of stakes) {
    const bd = (analysis.breakdowns || []).find((d) => d.dimension === `stake:${k.id}`);
    const g = bd && bd.groups.find((x) => String(x.value) === 'true');
    if (!g || g.n < 8) continue;
    const lead = leadOf(g);
    if (lead === overall || (g[lead] || 0) < 0.5) continue;
    if (!best || g[lead] > best.share) best = { stance: lead, share: g[lead], label: stakeLabel(k) };
  }
  return best;
}

/** One plain sentence with no figures: the crowd's lead stance, and the group that leans the other way. */
export function verdictSentence(analysis, findings, stakes = []) {
  const shares = Object.fromEntries(STANCES.map((s) => [s, analysis.stance[s].share]));
  const lead = leadOf(shares);
  const head = shares[lead] > 0.5 ? S.result.verdictMost(S.result.leadPhrase[lead]) : S.result.verdictLargest(S.result.leadPhrase[lead]);
  const odd = standoutGroup(analysis, stakes, lead);
  return odd ? S.result.verdictWithGroup(head, S.result.stanceNoun[odd.stance], groupClause(odd.label)) : `${head}.`;
}

// "Lives Beside a Court" -> "live beside a court", to follow "residents who".
function groupClause(label) {
  const words = label.split(' ');
  const first = words[0].toLowerCase();
  words[0] = first.endsWith('s') && !first.endsWith('ss') ? first.slice(0, -1) : first;
  return words.map((w, i) => (i === 0 ? w : w.toLowerCase())).join(' ');
}

function shortLabel(text, max = 60) {
  const clause = String(text || '').split(/[;,.]/)[0].trim();
  let out = clause.length >= 12 ? clause : String(text || '').trim();
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return out;
}

export function verdictView(analysis, findings, stakes = []) {
  const st = analysis.stance;
  const shares = Object.fromEntries(STANCES.map((s) => [s, st[s].share]));
  return h('div', null,
    h('p', { class: 'lead' }, verdictSentence(analysis, findings, stakes)),
    stackedBar(shares, S.result.stanceBarLabel, 'bar-lg'),
    h('div', { class: 'tiles' }, STANCES.map((s) => h('div', { class: 'tile' },
      h('div', { class: 'tile-label' }, dot(s), STANCE_LABEL[s]),
      h('div', { class: 'tile-value num' }, pct(st[s].share)),
      h('div', { class: 'tile-count muted num' }, S.result.residentCount(st[s].count))))));
}

const SMALL_GROUP = 8;

function groupRow(label, statement, n, shares) {
  const lead = leadOf(shares);
  const head = h('div', { class: 'group-head' },
    h('span', { class: 'group-name' }, label),
    h('span', { class: 'group-n muted num' }, S.result.residentCount(n)),
    stackedBar(shares, `${label}, stance of residents`, 'bar-sm group-bar'),
    n < SMALL_GROUP
      ? h('span', { class: 'group-lead is-small', title: S.result.smallGroupHelp }, S.result.smallGroup)
      : h('span', { class: 'group-lead num' }, dot(lead), STANCE_LABEL[lead], ' ', pct(shares[lead] || 0)));
  if (!statement) return h('li', { class: 'group' }, head);
  return h('li', { class: 'group' }, h('details', { class: 'group-more' },
    h('summary', null, head, icon('chevron', 14)),
    h('p', { class: 'help' }, statement)));
}

export function peopleView(analysis, brief) {
  const stakes = (brief && brief.stakes) || [];
  const rows = [];
  for (const k of stakes) {
    const bd = (analysis.breakdowns || []).find((d) => d.dimension === `stake:${k.id}`);
    const g = bd && bd.groups.find((x) => String(x.value) === 'true');
    if (!g || !g.n) continue;
    rows.push(groupRow(stakeLabel(k), k.statement_true, g.n, g));
  }
  if (!rows.length) return null;
  const a = analysis.affected, all = analysis.stance;
  const restN = a ? all.n - a.n : 0;
  if (restN > 0) {
    const shares = Object.fromEntries(STANCES.map((s) => [s, (all[s].count - a[s].count) / restN]));
    rows.push(groupRow(S.result.everyoneElse, null, restN, shares));
  }
  return h('ul', { class: 'groups' }, rows);
}

/** Where the group sizes come from; shown in Details. */
export function sharesNote(brief) {
  const bases = new Set(((brief && brief.stakes) || []).map((k) => k.share_basis));
  return bases.has('assumed') ? S.result.sharesAssumed : bases.has('sender') ? S.result.sharesSender : null;
}

export function themesView(analysis, onSelect, selectedId) {
  const themes = analysis.themes || [];
  let main = themes.filter((t) => t.label !== OTHER_REASONS).slice(0, 3);
  if (!main.length) main = themes.slice(0, 3);
  const rest = themes.filter((t) => !main.includes(t));
  const item = (t) => {
    const lead = leadOf(sharesOf(t.stance_counts || {}));
    return h('li', null, h('button', {
      type: 'button', class: 'theme', 'aria-pressed': String(selectedId === t.id), 'aria-expanded': String(selectedId === t.id), 'data-theme': t.id,
      onclick: () => onSelect(t),
    },
    h('span', { class: 'theme-head' },
      h('span', { class: 'theme-name' }, dot(lead), h('span', { class: 'theme-label' }, t.name ? titleCase(t.name.split(' ').map((w) => (SMALL_WORDS.has(w.toLowerCase()) ? w.toLowerCase() : w))) : t.label)),
      h('span', { class: 'theme-n muted num' }, S.result.residentCount(t.count)),
      icon('chevron', 14)),
    t.summary || t.quote ? h('span', { class: 'theme-more' },
      t.summary ? h('span', { class: 'theme-summary' }, t.summary) : null,
      t.quote ? h('blockquote', null, t.quote) : null) : null));
  };
  let more = null;
  if (rest.length) {
    more = h('details', { class: 'more' }, h('summary', null, icon('chevron'), S.result.moreReasons(rest.length)), h('ul', { class: 'themes' }, rest.map(item)));
    const sum = more.querySelector('summary');
    more.addEventListener('toggle', () => {
      const t = more.open ? S.result.fewerReasons : S.result.moreReasons(rest.length);
      sum.lastChild.textContent = t;
    });
  }
  return h('div', null,
    h('ul', { class: 'themes' }, main.map(item)),
    more);
}

export function unclearView(findings, analysis) {
  const items = (findings && findings.what_is_unclear) || [];
  const c = analysis && analysis.confusion;
  const confused = c && c.count > 0;
  if (!items.length && !confused) return null;
  return h('div', null,
    items.length ? h('ul', { class: 'plain' }, items.map((u) => h('li', null, u))) : null,
    confused ? h('p', { class: 'help' }, S.result.confusionLine(c.count, analysis.n_reacted, pct(c.rate))) : null);
}

/** Each edit as one line; its evidence on expand; Apply hands the edit to onApply. */
export function suggestionsView(f, onApply) {
  const items = (f && f.rewrite_suggestions) || [];
  if (!items.length) return null;
  return h('ol', { class: 'suggestions' }, items.map((s) => h('li', null,
    h('details', { class: 'edit-more' },
      h('summary', null, h('span', { class: 'suggestion' }, s.suggestion), icon('chevron', 14)),
      s.evidence ? h('p', { class: 'help' }, s.evidence) : null),
    onApply ? h('button', { type: 'button', class: 'btn ghost sm edit-apply', 'aria-label': S.rewrite.applyLabel(s.suggestion), onclick: () => onApply(s) }, icon('plus', 14), S.rewrite.apply) : null)));
}

export function breakdownsView(analysis, stakes = []) {
  const dims = analysis.breakdowns || [];
  const dimName = (d) => {
    if (S.result.dimension[d]) return S.result.dimension[d];
    const k = stakes.find((x) => `stake:${x.id}` === d);
    return k ? k.statement_true : d;
  };
  const groupName = (d, v) => (d.startsWith('stake:') && S.result.stakeGroup[String(v)] ? S.result.stakeGroup[String(v)] : v);
  return h('div', { class: 'breakdowns' }, dims.map((d) => h('div', { class: 'bd' },
    h('h4', { class: 'label' }, dimName(d.dimension)),
    h('table', null,
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, S.result.group),
        h('th', { scope: 'col', class: 'r' }, S.result.groupN),
        h('th', { scope: 'col' }, S.result.stanceHeading),
        h('th', { scope: 'col', class: 'r' }, S.result.groupConfused))),
      h('tbody', null, d.groups.map((g) => h('tr', { class: g.small ? 'small' : '' },
        h('th', { scope: 'row' }, groupName(d.dimension, g.value), g.small ? h('span', { class: 'small-note' }, S.result.small) : null),
        h('td', { class: 'r num' }, g.n),
        h('td', null, stackedBar(g, `${g.value}`, 'bar-sm')),
        h('td', { class: 'r num' }, pct(g.confused_rate)))))))));
}

export function briefView(b) {
  const row = (k, v) => h('div', { class: 'kv' }, h('dt', null, k), h('dd', null, v));
  const F = S.run.briefFields;
  return h('div', null,
    h('p', { class: 'brief-title' }, b.title),
    h('dl', { class: 'kvs' },
      row(F.what, b.what_changes || S.run.notStated),
      row(F.whom, b.for_whom || S.run.notStated),
      row(F.from, b.effective_from || S.run.notStated),
      row(F.reason, b.stated_reason || S.run.noReason),
      b.stated_help ? row(F.help, b.stated_help) : null),
    (b.facts || []).length ? h('div', null,
      h('h4', { class: 'label' }, S.result.facts),
      h('dl', { class: 'kvs' }, b.facts.map((f) => row(f.label, f.value)))) : null,
    (b.ambiguities || []).length ? h('div', null,
      h('h4', { class: 'label' }, S.result.ambiguities),
      h('ul', { class: 'plain' }, b.ambiguities.map((a) => h('li', null, a)))) : null);
}

const bandText = (c) => { const band = noiseOf(c); return band != null ? Number(band).toFixed(1) : '0.0'; };
const beyondNoise = (c) => (c.changes || []).some((x) => x.exceeds_noise);

export function changedSentence(c) {
  const parts = [[c.toward_support, 'support'], [c.toward_oppose, 'oppose']].filter(([n]) => n > 0);
  if (!parts.length) return S.compare.noMovement(c.unchanged);
  const moved = [S.compare.movedToward(parts[0][0], parts[0][1]), ...parts.slice(1).map(([n, d]) => S.compare.alsoToward(n, d))].join(' and ');
  return `${moved}; ${S.compare.didNotMove(c.unchanged)}`;
}

function caption(shares) {
  return h('div', { class: 'caption muted num' }, STANCES.map((s) => h('span', null, dot(s), S.result.shareLabel(pct(shares[s] || 0), lower(s)))));
}

const plainStatement = (t) => roundPercents(String(t).replace(/\s*\([^)]*interval[^)]*\)/i, ''));

export function whatChangedView(c, onMove) {
  const beyond = beyondNoise(c);
  const before = Object.fromEntries((c.changes || []).map((x) => [x.stance, x.before]));
  const after = Object.fromEntries((c.changes || []).map((x) => [x.stance, x.after]));
  const trans = (c.transitions || []).filter((t) => t.count > 0 && t.before !== t.after).sort((a, b) => b.count - a.count);
  return h('div', null,
    h('p', { class: 'lead' }, changedSentence(c)),
    c.statement ? h('p', { class: 'help' }, plainStatement(c.statement)) : null,
    h('p', { class: `noise-badge ${beyond ? 'yes' : ''}`, title: S.compare.noiseNote(bandText(c)) },
      icon(beyond ? 'check' : 'info', 14), beyond ? S.compare.beyondNoise : S.compare.withinNoise),
    h('div', { class: 'ba' },
      h('div', { class: 'ba-label' }, S.compare.before), stackedBar(before, S.compare.before, 'bar-lg'), caption(before),
      h('div', { class: 'ba-label' }, S.compare.after), stackedBar(after, S.compare.after, 'bar-lg'), caption(after)),
    trans.length ? h('div', null,
      h('h3', { class: 'label' }, S.compare.transitionsHeading),
      h('ul', { class: 'transitions' }, trans.map((t) => h('li', null, h('button', {
        type: 'button', class: 'move', title: S.compare.transitionsHelp, onclick: () => onMove && onMove(t),
      }, h('span', null, dot(t.before), icon('arrow', 12), dot(t.after), S.compare.transition(t.before, t.after)), h('span', { class: 'num' }, t.count)))))) : null);
}

export function compareDetailsView(c) {
  const sign = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + pts(v);
  return h('div', null,
    c.statement ? h('p', { class: 'help' }, c.statement) : null,
    h('p', { class: 'help' }, S.compare.noiseNote(bandText(c)), ' ', S.compare.paired(c.n_paired)),
    h('table', null,
      h('thead', null, h('tr', null,
        h('th', { scope: 'col' }, S.result.stanceHeading),
        h('th', { scope: 'col', class: 'r' }, S.compare.pointsHeader),
        h('th', { scope: 'col', class: 'r' }, S.compare.intervalHeader),
        h('th', { scope: 'col' }, ''))),
      h('tbody', null, (c.changes || []).map((x) => h('tr', null,
        h('th', { scope: 'row' }, dot(x.stance), STANCE_LABEL[x.stance]),
        h('td', { class: 'r num' }, sign(x.change_points)),
        h('td', { class: 'r num' }, `${sign(x.ci_low_points)} to ${sign(x.ci_high_points)}`),
        h('td', { class: x.exceeds_noise ? 'flag yes' : 'flag' }, x.exceeds_noise ? S.compare.beyondNoise : S.compare.withinNoise))))),
    h('p', { class: 'help' }, S.compare.confusionLine(pct(c.confusion_before, 1), pct(c.confusion_after, 1))));
}

export function detailsView({ analysis, findings, brief, compare, totals }) {
  const G = S.result.detailGroups;
  const group = (title, ...body) => h('section', { class: 'dgroup' }, h('h3', null, title), ...body);
  const row = (k, v) => h('div', { class: 'kv' }, h('dt', null, k), h('dd', { class: 'num' }, v));
  const stakes = (brief && brief.stakes) || [];
  const aff = affectedView(analysis);
  const t = totals || {};
  const run = [
    row(S.result.runFields.reacted, `${analysis.n_reacted} ${S.run.of} ${analysis.n_reacted + (analysis.n_failed || 0)}`),
    analysis.n_failed ? row(S.result.runFields.failed, String(analysis.n_failed)) : null,
    t.calls != null ? row(S.result.runFields.calls, String(t.calls)) : null,
  ];
  return h('div', { class: 'dgroups' },
    group(G.confidence, stanceView(analysis)),
    compare ? group(G.change, compareDetailsView(compare)) : null,
    aff ? group(S.result.affectedHeading, aff, sharesNote(brief) ? h('p', { class: 'help' }, sharesNote(brief)) : null) : null,
    group(S.result.breakdownsHeading, h('p', { class: 'help' }, S.result.breakdownsHelp), breakdownsView(analysis, stakes)),
    group(G.confusion, confusionView(analysis)),
    findings ? group(G.reason,
      h('p', { class: 'reason' }, icon(findings.reason_stated ? 'check' : 'alert', 16), h('span', null, findings.reason_stated ? S.result.reasonStated : S.result.reasonMissing)),
      findings.reason_comment ? h('p', { class: 'help' }, findings.reason_comment) : null) : null,
    brief ? group(G.announcement, briefView(brief), reachView(brief, analysis.stance.n)) : null,
    group(G.run, h('dl', { class: 'kvs' }, run)));
}

/** Cost and time of the finished run, two labelled values on one quiet line. Totals are 0 until the run ends. */
export function runFacts(t) {
  if (!t || !t.seconds) return null;
  const fact = (label, value) => h('div', { class: 'run-fact' }, h('dt', null, label), h('dd', { class: 'num' }, value));
  return h('dl', { class: 'run-facts' },
    t.cost_usd != null ? fact(S.result.runFields.cost, S.result.usd(t.cost_usd)) : null,
    fact(S.result.runFields.time, S.result.seconds(t.seconds)));
}

export function residentView(r, themeLabel, stakes = []) {
  const row = (k, v) => (v == null || v === '' ? null : h('div', { class: 'kv' }, h('dt', null, k), h('dd', null, v)));
  const c = r.circumstances || {};
  const R = S.resident;
  const cares = [c.cares_children ? R.caringChildren : null, c.cares_elder ? R.caringElder : null].filter(Boolean).join(', ') || R.caringNone;
  const done = r.status === 'done';
  return h('div', null,
    h('div', { class: 'res-stance' }, dot(done ? r.stance : 'pending'), h('strong', null, done ? STANCE_LABEL[r.stance] : STANCE_LABEL.pending)),
    done && r.previous_stance && r.previous_stance !== r.stance
      ? h('p', { class: 'muted' }, `${R.previous}: ${STANCE_LABEL[r.previous_stance] || r.previous_stance}`) : null,
    done ? h('div', null, h('h4', { class: 'label' }, R.reaction), h('blockquote', { class: 'big' }, r.reaction || '')) : h('p', { class: 'muted' }, r.status === 'failed' ? R.failed : R.pending),
    h('dl', { class: 'kvs' },
      done ? row(R.reason, r.main_reason) : null,
      done ? row(R.would, r.would_do) : null,
      done ? row(R.confused, r.confused_by || R.nothingConfused) : null,
      row(R.ageBand, r.age_band), row(R.region, r.region), row(R.occupation, r.occupation),
      row(R.household, c.household), row(R.housing, c.housing), row(R.income, c.income), row(R.commute, c.commute), row(R.caring, cares)),
    stakes.length && r.stakes ? h('div', null, h('h4', { class: 'label' }, R.stakes),
      h('ul', { class: 'plain' }, stakes.filter((k) => k.id in r.stakes).map((k) => h('li', null, r.stakes[k.id] ? k.statement_true : k.statement_false)))) : null);
}

const meterBlock = (label, count, shares, cls = '') => h('div', { class: `ev-meter ${cls}` },
  h('div', { class: 'ev-meter-head' }, h('span', { class: 'ev-meter-label' }, label), h('span', { class: 'ev-meter-n num muted' }, count)),
  stackedBar(shares, label, 'bar-lg'),
  h('ul', { class: 'ev-legend' }, STANCES.map((s) => h('li', null, dot(s), h('span', { class: 'ev-legend-name' }, STANCE_LABEL[s]), h('span', { class: 'ev-legend-val num' }, pct(shares[s] || 0, 0))))));

function leadStance(g) {
  return STANCES.reduce((a, s) => ((g[s] || 0) > (g[a] || 0) ? s : a), STANCES[0]);
}

function agrees(c) {
  if (typeof c.agrees === 'boolean') return c.agrees;
  if (c.verdict) return /^agrees/i.test(c.verdict.trim());
  const real = c.real || {}, sim = c.simulated_affected || c.simulated || {};
  return leadStance(real) === leadStance(sim);
}

function agreementBadge(ok) {
  return h('span', { class: `ev-badge ${ok ? 'ok' : 'warn'}` }, icon(ok ? 'circle-check' : 'triangle-alert', 14), ok ? S.evidence.agrees : S.evidence.differs);
}

/** The standing caveat on every result: a direction check, not a measure of the population. */
export function disclaimerNote() {
  return h('p', { class: 'disclaimer' }, icon('info', 14), h('span', null, S.disclaimer));
}

/** Outlet links for the case, one per source, named by site. */
function sourceLinks(urls) {
  if (!urls || !urls.length) return null;
  const byName = new Map();
  for (const u of urls) {
    let host = '';
    try { host = new URL(u).hostname.replace(/^www\./, ''); } catch (e) { continue; }
    const key = Object.keys(S.evidence.outlets).find((k) => host === k || host.endsWith('.' + k));
    const name = key ? S.evidence.outlets[key] : host;
    byName.set(name, (byName.get(name) || []).concat(u));
  }
  return h('ul', { class: 'ev-links' }, [...byName.entries()].flatMap(([name, list]) => list.map((u, i) => h('li', null,
    h('a', { href: u, target: '_blank', rel: 'noopener' }, list.length > 1 ? `${name} ${i + 1}` : name)))));
}

/** One checked case: the comparison and verdict, then sources, sample size, method, caveat and details. */
export function evidenceView(data, source = null) {
  const all = (data && data.cases) || [];
  const c = (source && all.find((x) => x.title === source.title)) || all[0];
  if (!c) return h('div', { class: 'empty' }, h('strong', null, S.evidence.unavailable), h('p', { class: 'muted' }, S.evidence.unavailableHelp));
  const real = c.real || {}, sim = c.simulated || {}, aff = c.simulated_affected;
  const range = (g, s) => (g.ci && g.ci[s] ? ` (${pct(g.ci[s][0], 0)} to ${pct(g.ci[s][1], 0)})` : '');
  const fact = (label, value) => h('div', { class: 'kv' }, h('dt', null, label), h('dd', { class: 'num' }, value));
  return h('div', { class: 'ev-v2' },
    h('article', { class: 'ev-card' },
      h('div', { class: 'ev-card-head' }, h('h3', null, c.title), agreementBadge(agrees(c))),
      h('div', { class: 'ev-meters' },
        meterBlock(S.evidence.real, S.evidence.n(real.n), real),
        aff ? meterBlock(S.evidence.affected, S.evidence.residents(aff.n), aff) : null,
        meterBlock(S.evidence.simulated, S.evidence.residents(sim.n), sim)),
      c.verdict ? h('p', { class: 'ev-verdict' }, c.verdict) : null),
    source && source.urls && source.urls.length ? h('section', { class: 'ev-sec' }, h('h3', { class: 'label' }, S.evidence.sources), sourceLinks(source.urls)) : null,
    h('section', { class: 'ev-sec' }, h('h3', { class: 'label' }, S.evidence.sampleHeading),
      h('dl', { class: 'kvs' },
        fact(S.evidence.sampleReal, String(real.n)),
        fact(S.evidence.sampleSim, String(sim.n)),
        aff ? fact(S.evidence.sampleAffected, String(aff.n)) : null)),
    h('section', { class: 'ev-sec' }, h('h3', { class: 'label' }, S.evidence.methodHeading),
      h('ul', { class: 'plain' }, S.evidence.method.map((m) => h('li', null, m)))),
    h('div', { class: 'ev-caveat' }, disclaimerNote()),
    h('details', { class: 'ev-details' },
      h('summary', null, icon('chevron-right', 14), S.evidence.details),
      h('div', { class: 'ev-details-body' },
        h('table', null, h('thead', null, h('tr', null, h('th', { scope: 'col' }, S.result.stanceHeading), h('th', { scope: 'col', class: 'r' }, S.evidence.real), aff ? h('th', { scope: 'col', class: 'r' }, S.evidence.affected) : null, h('th', { scope: 'col', class: 'r' }, S.evidence.simulated))),
          h('tbody', null, STANCES.map((s) => h('tr', null,
            h('th', { scope: 'row' }, dot(s), STANCE_LABEL[s]),
            h('td', { class: 'r num' }, pct(real[s] || 0, 0)),
            aff ? h('td', { class: 'r num' }, pct(aff[s] || 0, 0), h('span', { class: 'muted' }, range(aff, s))) : null,
            h('td', { class: 'r num' }, pct(sim[s] || 0, 0), h('span', { class: 'muted' }, range(sim, s))))))),
        (c.theme_overlap || []).length ? h('div', null, h('h4', { class: 'label' }, S.evidence.themes),
          h('ul', { class: 'plain' }, c.theme_overlap.map((t) => h('li', null, t.real_theme, ': ', h('span', { class: 'muted' }, t.matched_sim_theme ? `${S.evidence.matched}: ${t.matched_sim_theme}` : S.evidence.unmatched))))) : null,
        c.source_note ? h('p', { class: 'help' }, c.source_note) : null,
        c.notes ? h('p', { class: 'muted' }, h('strong', null, S.evidence.notes), ' ', c.notes) : null)));
}

export function howView() {
  const list = (items) => h('ul', { class: 'method-list' }, items.map((i) => h('li', null, i)));
  return h('div', { class: 'method-v2' },
    h('section', null, h('h3', { class: 'label' }, S.how.stepsTitle),
      h('ol', { class: 'method-strip' }, S.method.steps.map((st, i) => h('li', { class: 'method-step' },
        h('span', { class: 'method-num num', 'aria-hidden': 'true' }, i + 1),
        h('div', { class: 'method-step-body' },
          h('strong', null, st.title),
          h('p', { class: 'method-text' }, st.text),
          h('dl', { class: 'method-model' }, h('dt', null, S.how.model), h('dd', null, st.model)))))) ),
    h('section', { class: 'method-card' }, h('h3', { class: 'label' }, S.method.supportTitle),
      h('dl', { class: 'kvs' }, S.method.support.map((m) => h('div', { class: 'kv' }, h('dt', null, m.title), h('dd', null, h('strong', null, m.model), h('span', { class: 'help' }, ' ', m.text)))))),
    h('section', { class: 'method-card' }, h('h3', { class: 'label' }, S.how.limitsTitle), list(S.how.limits)),
    h('section', { class: 'method-card' }, h('h3', { class: 'label' }, S.how.sourcesTitle), list(S.how.sources)));
}

const SAMPLE_DATE = new Intl.DateTimeFormat('en-SG', { dateStyle: 'medium' });
const fmtDate = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? SAMPLE_DATE.format(d) : ''; };

export function sampleSummary(name, log) {
  const st = (log.analysis && log.analysis.stance) || {};
  const shares = STANCES.every((s) => st[s] && st[s].share != null) ? Object.fromEntries(STANCES.map((s) => [s, st[s].share])) : null;
  return { name, title: (log.brief && log.brief.title) || S.runs.untitled, n: log.request && log.request.n, created_at: log.created_at, kind: log.kind, shares };
}

function runRow(href, r) {
  const meta = [
    r.created_at ? [S.runs.dateLabel, fmtDate(r.created_at)] : null,
    r.n != null ? [S.runs.residents, S.runs.residentsCount(r.n)] : null,
    r.kind ? [S.runs.kindLabel, S.runs.kind[r.kind] || r.kind] : null,
  ].filter(Boolean);
  return h('li', null, h('a', { class: 'run-row', href },
    h('span', { class: 'run-main' },
      h('span', { class: 'run-title' }, r.title || S.runs.untitled),
      h('dl', { class: 'run-meta' }, meta.map(([k, v]) => h('div', null, h('dt', { class: 'vh' }, k), h('dd', { class: 'num' }, v))))),
    r.shares ? stackedBar(r.shares, r.title || S.runs.untitled, 'run-meter') : null,
    icon('chevron-right', 16)));
}

export function runsView(runs, samples = []) {
  const section = (title, help, rows) => h('section', { class: 'runs-section' },
    h('div', { class: 'runs-head' }, h('h3', { class: 'label' }, title), h('p', { class: 'help muted' }, help)),
    h('ul', { class: 'runs-list' }, rows));
  const stored = (runs || []).map((r) => runRow(`?run=${encodeURIComponent(r.id || r.run_id)}`, { ...r, shares: r.shares || null }));
  return h('div', { class: 'runs-v2' },
    samples.length ? section(S.runs.recorded, S.runs.recordedHelp, samples.map((s) => runRow(`?sample=${encodeURIComponent(s.name)}&autoplay=1`, s))) : null,
    stored.length ? section(S.runs.yours, S.runs.yoursHelp, stored)
      : h('section', { class: 'runs-section' }, h('div', { class: 'runs-head' }, h('h3', { class: 'label' }, S.runs.yours)), h('p', { class: 'muted' }, S.runs.none)));
}
