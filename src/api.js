const BASE = (import.meta.env && import.meta.env.VITE_API_URL) || 'http://localhost:8080';

const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let session = store.get('session');
let viewSchool = null;           // superadmin: school being viewed (read only)
let refreshing = null;
let year = store.get('year');    // old session being looked at (null = latest data)
export const getYear = () => year;
/** Every page, PDF and export follows this. The page reloads so nothing from the other session stays on screen. */
export function setYear(y) { store.set('year', y || null); window.location.reload(); }
const listeners = new Set();

export const getSession = () => session;
export const onSession = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export function setSession(s) { session = s; store.set('session', s); if (!s) { year = null; store.set('year', null); } cache.clear(); listeners.forEach((f) => f(s)); }
export function setViewSchool(id) { viewSchool = id; }
export const prefs = store;

/** Uploaded images are saved by the backend as /files/...; this makes them load from the backend address. */
export const imgUrl = (u) => (u && u.startsWith('/files/') ? BASE + u : u || '');

// ---- progress: nothing is ever locked. A thin bar runs at the top while the server works, and the one button you pressed
// shows a spinner (and ignores a second press) until its own answer comes back. Everything else stays usable. ----
let pending = 0;
let pressed = null;            // the button being pressed right now (set by main.jsx while the click is handled)
export const markPressed = (btn) => { pressed = btn; };

function track(delta) {
  pending += delta;
  document.body.classList.toggle('busy', pending > 0);
}
export const isBusy = () => pending > 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- answers are remembered, so a page you opened before shows at once and is refreshed quietly in the background ----
const cache = new Map();
const CACHE_MAX = 150;
const cacheKey = (path) => (session?.user?.username || '') + '|' + (viewSchool || '') + '|' + (year || '') + '|' + path;
/** Last answer for this address (or null). Used by useLoad to show something immediately. */
export const peek = (path) => cache.get(cacheKey(path))?.data ?? null;
function remember(path, data) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(cacheKey(path), { data });
}
const inflight = new Map();    // the same GET asked twice at the same moment shares one request

/** Notification: toast('Saved'), toast('Failed', true), or toast('Heads up', 'warn'). */
export function toast(message, kind = false) {
  const type = kind === true ? 'error' : kind === 'warn' || kind === 'info' ? kind : 'success';
  window.dispatchEvent(new CustomEvent('toast', { detail: { message, type } }));
}

/** Confirmation popup. Resolves true when the person confirms, false otherwise. */
export function confirmBox({ title = 'Are you sure?', message, confirmText = 'Yes, delete', danger = true }) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent('confirm-box', { detail: { title, message, confirmText, danger, resolve } }));
  });
}

/** Opens the live PDF preview. emailPath (optional) adds an Email button. */
export function previewPdf(path, name, { title, emailPath } = {}) {
  window.dispatchEvent(new CustomEvent('preview-pdf', { detail: { path, name, title, emailPath } }));
}

// one refresh at a time, because the refresh token changes on every use
function refresh() {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const r = await fetch(BASE + '/api/auth/refresh', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });
        if (!r.ok) { setSession(null); throw new Error('Session expired. Please log in again'); }
        setSession(await r.json());
      } finally { refreshing = null; }
    })();
  }
  return refreshing;
}

/**
 * Every call to the server goes through here. Options: method, body, file, blob,
 *   quiet:true   no progress bar (used for background checks)
 *   timeout      milliseconds (default 60 s)
 * GET answers are shared while in flight and remembered (see peek). A GET that fails because the network blinked is tried once more.
 */
export async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  const isGet = method === 'GET' && !opts.blob;
  const btn = !opts.quiet && pressed && pressed.isConnected ? pressed : null;   // button that started this call
  if (btn) btn.setAttribute('data-loading', '');
  if (!opts.quiet) track(1);
  try {
    if (!isGet) {
      const out = await request(path, opts);
      if (method !== 'GET') cache.clear();      // something changed: older answers are only a placeholder from now on
      return out;
    }
    const key = cacheKey(path);
    if (!inflight.has(key)) inflight.set(key, shared(key, path, opts));
    return await inflight.get(key);
  } finally {
    if (!opts.quiet) track(-1);
    if (btn) btn.removeAttribute('data-loading');
  }
}

/** One real GET for everybody who asked for this address at the same moment. */
async function shared(key, path, opts) {
  try {
    let data;
    try { data = await request(path, opts); }
    catch (e) {
      if (!e.network) throw e;
      await sleep(700);            // the network blinked: one more try before giving up
      data = await request(path, opts);
    }
    remember(path, data);
    return data;
  } finally { inflight.delete(key); }
}

async function request(path, { method = 'GET', body, file, blob, timeout = 150000 } = {}, retried = false) {
  const headers = {};
  if (session) headers.Authorization = 'Bearer ' + session.accessToken;
  if (viewSchool) headers['X-School-Id'] = viewSchool;
  if (year) headers['X-Session'] = year;
  let payload;
  if (file) { payload = new FormData(); payload.append('file', file); }
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeout);   // never wait forever
  try { res = await fetch(BASE + path, { method, headers, body: payload, signal: stop.signal }); }
  catch (e) {
    const err = new Error(e.name === 'AbortError' ? 'The server took too long to answer. Please try again' : 'Cannot reach the server. Check your internet and try again');
    err.network = e.name !== 'AbortError';
    throw err;
  }
  finally { clearTimeout(timer); }
  const publicAuth = /\/api\/auth\/(login|forgot|reset)/.test(path);
  if (res.status === 401 && session && !retried && !publicAuth) {
    await refresh();
    return request(path, { method, body, file, blob, timeout }, true);
  }
  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* no body */ }
    // the superadmin suspended this account (or its subscription ended): sign out at once and say why
    if (res.status === 403 && data.code === 'SUSPENDED' && session) { setSession(null); toast(data.message, true); }
    const err = new Error(data.message || 'Request failed (' + res.status + ')');
    err.fields = data.fields || {};
    err.status = res.status;
    throw err;
  }
  return blob ? res.blob() : res.json();
}

// ---- emails (OTP codes, documents, reminders) are sent by the server in the background ----
// The API answers at once with { jobId }. watchJob follows it and the "job tray" (bottom left) shows the progress.
const emitJob = (detail) => window.dispatchEvent(new CustomEvent('job', { detail }));

/** Follows a background job until it is SENT or FAILED. Never throws. Resolves with { state, message }. */
export async function watchJob(id, label = 'Working...') {
  emitJob({ id, state: 'SENDING', message: label });
  const started = Date.now();
  let wait = 400;
  while (Date.now() - started < 5 * 60 * 1000) {
    await sleep(wait);
    wait = Math.min(Math.round(wait * 1.5), 2500);
    try {
      const job = await api('/api/jobs/' + id, { quiet: true, timeout: 15000 });
      if (job.done) { emitJob({ id, state: job.state, message: job.message }); return job; }
    } catch (e) {
      if (e.status === 404) break;              // the server forgot it (restarted)
      /* a network blink: ask again */
    }
  }
  const lost = { id, state: 'FAILED', message: 'Could not confirm. Check the inbox in a minute, or try again' };
  emitJob(lost);
  return lost;
}

/**
 * For an answer like { message, jobId }: shows progress in the job tray, and runs onSent() once the email really went out.
 * An answer without a job is just shown as a normal message.
 */
export async function followJob(r, onSent) {
  if (!r?.jobId) { toast(r?.message || 'Done'); onSent?.(); return; }
  const job = await watchJob(r.jobId, r.message);
  if (job.state === 'SENT') onSent?.();
}

/**
 * Quiet check (no spinner, buttons stay usable) so an admin who is sitting idle is signed out soon after being suspended.
 * Called every 20 seconds by the app while a school admin is signed in.
 */
export async function ping() {
  if (!session || pending > 0) return;
  try {
    const res = await fetch(BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + session.accessToken } });
    if (res.status === 403) {
      let data = {};
      try { data = await res.json(); } catch { /* no body */ }
      if (data.code === 'SUSPENDED') { setSession(null); toast(data.message || 'Your account has been suspended', true); }
    } else if (res.status === 401) { try { await refresh(); } catch { /* signed out */ } }
  } catch { /* offline: try again next time */ }
}

export async function pdfBlobUrl(path) {
  const blob = await api(path, { blob: true });
  return URL.createObjectURL(blob);
}

/** PDF is fetched with the token, then printed or downloaded. Nothing is stored on the server. */
export async function openPdf(path, name, print) {
  try {
    const url = URL.createObjectURL(await api(path, { blob: true }));
    if (print) {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
      frame.src = url;
      frame.onload = () => frame.contentWindow.print();
      document.body.appendChild(frame);
      setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60000);
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  } catch (e) { toast(e.message, true); }
}

export function csv(name, rows) {
  if (!rows.length) return toast('Nothing to export', true);
  const keys = Object.keys(rows[0]);
  // a leading = + - @ would run as a formula in Excel
  const cell = (v) => '"' + String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"';
  const text = [keys.join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' }));
  a.download = name; a.click();
}
