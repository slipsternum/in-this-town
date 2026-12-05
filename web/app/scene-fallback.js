// 2D stand-in with the same API as web/scene/index.js. Draws one dot per resident.
export const STANCE_COLOURS = { support: '#3d7cc9', neutral: '#d9b443', oppose: '#d2583a', pending: '#a4a29b' };

function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return ((x >>> 0) % 10000) / 10000;
}

export async function createScene(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const listeners = {};
  let people = [];
  const byId = new Map();
  let focusId = null;
  let moved = null;
  let camera = 'wide';
  let raf = 0;
  let w = 0, h = 0, dpr = 1;
  let shiftT = 0;

  const emit = (ev, ...a) => (listeners[ev] || []).forEach((f) => f(...a));

  function layout() {
    const n = people.length || 1;
    const aspect = w / Math.max(h, 1);
    const cols = Math.max(1, Math.ceil(Math.sqrt(n * aspect)));
    const rows = Math.ceil(n / cols);
    const pad = 48;
    const cw = (w - pad * 2) / cols;
    const ch = (h - pad * 2 - 40) / rows;
    const r = Math.max(3, Math.min(11, Math.min(cw, ch) * 0.34));
    people.forEach((p, i) => {
      const c = i % cols, rw = Math.floor(i / cols);
      p.r = r;
      p.x = pad + cw * (c + 0.5) + (hash(p.id + 'x') - 0.5) * cw * 0.35;
      p.y = pad + ch * (rw + 0.5) + (hash(p.id + 'y') - 0.5) * ch * 0.35;
    });
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f3f5f8';
    ctx.fillRect(0, 0, w, h);
    shiftT = Math.min(1, shiftT + 0.03);
    for (const p of people) {
      const dim = moved && !p.moved ? 0.35 : 1;
      const pop = p.pop > 0 ? p.pop : 0;
      if (p.pop > 0) p.pop -= 0.06;
      ctx.globalAlpha = dim;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + pop * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = STANCE_COLOURS[p.stance] || STANCE_COLOURS.pending;
      ctx.fill();
      if (p.moved) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#111827';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 3 + (1 - shiftT) * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const f = focusId && byId.get(focusId);
    if (f) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#111827';
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    raf = requestAnimationFrame(draw);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    layout();
  }

  function hit(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    let best = null, bd = 1e9;
    for (const p of people) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) { bd = d; best = p; }
    }
    return best && bd <= best.r + 8 ? best : null;
  }
  const onClick = (ev) => { const p = hit(ev); if (p) emit('select', p.id); };
  canvas.addEventListener('click', onClick);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  raf = requestAnimationFrame(draw);
  queueMicrotask(() => emit('ready'));

  return {
    fallback: true,
    setCrowd(residents) {
      people = residents.map((r) => ({ id: r.id, stance: r.status === 'done' ? r.stance : 'pending', pop: 0, moved: false }));
      byId.clear();
      people.forEach((p) => byId.set(p.id, p));
      moved = null; focusId = null;
      layout();
    },
    setReaction(r) {
      const p = byId.get(r.id);
      if (p) { p.stance = r.stance || 'pending'; p.pop = 1; }
    },
    setThemes() {},
    showShift(moves) {
      moved = new Set();
      for (const m of moves || []) {
        const p = byId.get(m.resident_id);
        if (!p) continue;
        p.stance = m.after;
        p.moved = m.direction !== 'unchanged';
        if (p.moved) moved.add(p.id);
      }
      if (!moved.size) moved = null;
      shiftT = 0;
    },
    setCamera(c) { camera = c; },
    focus(id) { focusId = id || null; },
    on(ev, fn) { (listeners[ev] ||= []).push(fn); },
    setTime() {},
    step() {},
    resize,
    getCamera: () => camera,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('click', onClick);
    },
  };
}
