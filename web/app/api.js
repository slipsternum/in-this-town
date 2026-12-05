const EVENTS = ['status', 'stage', 'crowd', 'brief', 'resident', 'analysis', 'themes', 'findings', 'compare', 'error', 'done'];

async function errorMessage(res) {
  let msg = '';
  try {
    const body = await res.json();
    const d = body && body.detail;
    if (typeof d === 'string') msg = d;
    else if (Array.isArray(d)) msg = d.map((x) => x.msg || '').filter(Boolean).join('. ');
    else if (body && body.error) msg = String(body.error);
  } catch (e) { /* not JSON */ }
  if (!msg) return `Request failed with status ${res.status}.`;
  msg = msg.charAt(0).toUpperCase() + msg.slice(1);
  return /[.!?)]$/.test(msg) ? msg : msg + '.';
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

export async function postRun(body) {
  const res = await fetch('/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  return res.json();
}

export async function postAudience(body, signal) {
  const res = await fetch('/audience', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  return res.json();
}

export async function getRun(id) {
  const res = await fetch(`/runs/${encodeURIComponent(id)}`);
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  return res.json();
}

export async function listRuns() {
  const res = await fetch('/runs');
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
  const body = await res.json();
  return Array.isArray(body) ? body : body.runs || [];
}

export async function getResidentVoice(runId, residentId) {
  let res;
  try { res = await fetch(`/runs/${encodeURIComponent(runId)}/residents/${encodeURIComponent(residentId)}/voice`); } catch (e) {
    const err = new ApiError(e.message, 0);
    err.code = 'provider_error';
    throw err;
  }
  if (!res.ok) {
    // The service names each failure with a stable code; a body without one counts as a provider error.
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    const err = new ApiError((body && body.detail) || `Request failed with status ${res.status}.`, res.status);
    err.code = (body && body.code) || 'provider_error';
    throw err;
  }
  return URL.createObjectURL(await res.blob());
}

export function openEvents(runId, onEvent, onLost) {
  const es = new EventSource(`/runs/${encodeURIComponent(runId)}/events`);
  let finished = false;
  for (const name of EVENTS) {
    es.addEventListener(name, (ev) => {
      let data = {};
      try { data = JSON.parse(ev.data); } catch (e) { return; }
      if (name === 'done') { finished = true; }
      onEvent(name, data);
      if (name === 'done') es.close();
    });
  }
  es.onerror = () => {
    if (finished) return;
    if (es.readyState === EventSource.CLOSED) onLost();
  };
  return () => { finished = true; es.close(); };
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}
