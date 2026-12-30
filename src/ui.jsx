import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, confirmBox, imgUrl, openPdf, peek, previewPdf, toast, watchJob } from './api.js';
import { prepareImage } from './imageCompress.js';

export const rs = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const today = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd, local time


const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  school: 'M3 21h18M5 21V9l7-5 7 5v12M9 21v-6h6v6M12 10h.01',
  users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  book: 'M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5v14zM4 19.5A2.5 2.5 0 006.5 22H20v-5',
  exam: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h9',
  rupee: 'M6 4h12M6 9h12M6 4c6 0 8 2 8 5s-2 5-8 5l8 6',
  briefcase: 'M3 7h18v13H3zM8 7V4h8v3M3 13h18',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  user: 'M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 118 0v4',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  eyeOff: 'M17.9 17.9A10.9 10.9 0 0112 20C5 20 1 12 1 12a18 18 0 015.1-5.9M9.9 4.2A10.7 10.7 0 0112 4c7 0 11 8 11 8a18 18 0 01-2.2 3.2M1 1l22 22M14.1 14.1a3 3 0 01-4.2-4.2',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  file: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6M8 13h8M8 17h8',
  award: 'M12 15a6 6 0 100-12 6 6 0 000 12zM8.2 13.9L7 23l5-3 5 3-1.2-9.1',
  swap: 'M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16',
  card: 'M2 5h20v14H2zM2 10h20',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  menu: 'M3 6h18M3 12h18M3 18h18',
  x: 'M18 6L6 18M6 6l12 12',
  check: 'M20 6L9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  info: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 16v-4M12 8h.01',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',
  plus: 'M12 5v14M5 12h14',
  print: 'M6 9V3h12v6M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v7H6z',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3',
  mail: 'M3 5h18v14H3zM3 7l9 6 9-6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z',
  eyeSm: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  trend: 'M23 6l-9.5 9.5-5-5L1 18M17 6h6v6',
  wallet: 'M3 7h16a2 2 0 012 2v10H3zM3 7V5a2 2 0 012-2h12M16 14h.01',
  clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
  mortar: 'M22 10L12 5 2 10l10 5zM6 12v5c3 3 9 3 12 0v-5',
  image: 'M3 5h18v14H3zM8.5 10a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM21 15l-5-5L5 19',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0114.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0020.5 15',
  upload: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  more: 'M12 12h.01M19 12h.01M5 12h.01',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  bus: 'M4 16V6a2 2 0 012-2h12a2 2 0 012 2v10M4 16h16M4 16v2h3v-2M17 16v2h3v-2M4 11h16M8 13.5h.01M16 13.5h.01',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
};

export function Icon({ name, size = 18, className = '' }) {
  return (
    <svg className={'icon ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name] || ICONS.info} /></svg>
  );
}

const STATUS_TONE = { Paid: 'green', Partial: 'amber', Due: 'red', ACTIVE: 'green', SUSPENDED: 'amber' };
/** Colour-coded pill. tone: green | amber | red | blue | grey (picked from the label when omitted). */
export const Badge = ({ children, tone }) => <span className={'badge ' + (tone || STATUS_TONE[children] || 'blue')}>{children}</span>;

export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  return (
    <div className="search">
      <Icon name="search" size={16} />
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {value && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => onChange('')}><Icon name="x" size={14} /></button>}
    </div>
  );
}

/** Pill-style filter buttons: options = [['All', 12], ['Paid', 5]]. */
export const Chips = ({ options, value, onChange }) => (
  <div className="chips">
    {options.map(([label, count]) => (
      <button type="button" key={label} className={'chip' + (value === label ? ' on' : '')} onClick={() => onChange(label)}>
        {label}{count != null && <span>{count}</span>}
      </button>
    ))}
  </div>
);

export const Empty = ({ icon = 'file', text }) => (
  <div className="empty"><Icon name={icon} size={30} /><p>{text}</p></div>
);

/**
 * Loads a GET address. Returns [data, reload, error, refreshing].
 * - A page you opened before shows its last answer at once and is refreshed quietly (refreshing = true meanwhile).
 * - Only the newest answer is used, so a slow old answer can never overwrite a new one.
 * - reload() keeps the old data on screen while the new data comes (no blank flash).
 */
export function useLoad(path) {
  const [data, setData] = useState(() => (path ? peek(path) : null));
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!path) { setData(null); return; }
    const mine = ++latest.current;
    setRefreshing(true);
    try {
      const d = await api(path);
      if (mine === latest.current) { setData(d); setError(''); }
    } catch (e) {
      if (mine === latest.current) setError(e.message);
    } finally {
      if (mine === latest.current) setRefreshing(false);
    }
  }, [path]);
  useEffect(() => {
    setData(path ? peek(path) : null);
    setError('');
    load();
    return () => { latest.current += 1; };   // leaving the page or changing the address: ignore the old answer
  }, [load, path]);
  return [data, load, error, refreshing];
}

/** Follows a background email job. null until the first update, then { state: SENDING | SENT | FAILED, message }. */
export function useJob(id) {
  const [job, setJob] = useState(null);
  useEffect(() => {
    setJob(null);
    if (!id) return undefined;
    const on = (e) => { if (e.detail.id === id) setJob(e.detail); };
    window.addEventListener('job', on);
    return () => window.removeEventListener('job', on);
  }, [id]);
  return job;
}

/** One line under an OTP box: "Sending...", "Code sent" or the reason it failed. */
export function OtpStatus({ jobId }) {
  const job = useJob(jobId);
  if (!jobId) return null;
  const state = job?.state || 'SENDING';
  return (
    <div className={'otp-status ' + state} role="status">
      {state === 'SENDING' && <><span className="spinner" />{job?.message || 'Sending the code...'}</>}
      {state === 'SENT' && <><Icon name="check" size={16} />{job.message}. Check your inbox (and spam).</>}
      {state === 'FAILED' && <><Icon name="alert" size={16} />{job.message}</>}
    </div>
  );
}

/** Placeholder with the shape of the page while data loads. stats = a row of tiles first. */
export function Skeleton({ rows = 4, stats = false }) {
  return (
    <div className="skel" aria-busy="true" aria-label="Loading">
      {stats && <div className="skel-stats">{[0, 1, 2, 3].map((i) => <div key={i} className="skel-row tall" />)}</div>}
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skel-row" style={{ width: 100 - ((i * 13) % 40) + '%' }} />)}
    </div>
  );
}

/** What to show while `data` is empty: the error (with a Retry button) or a skeleton. */
export function LoadState({ error, onRetry, rows, stats }) {
  if (error) return <div className="load-error"><Icon name="alert" size={18} /><span>{error}</span>{onRetry && <button className="small" onClick={onRetry}>Try again</button>}</div>;
  return <Skeleton rows={rows} stats={stats} />;
}

/** Run an action, show success or error message. */
export async function run(fn, success) {
  try {
    const r = await fn();
    if (r?.jobId) watchJob(r.jobId, r.message);   // email goes out in the background: progress shows in the job tray
    else toast(success || r?.message || 'Saved');
    return true;
  } catch (e) { toast(e.message, true); return false; }
}

export const PASSWORD_RULE = {
  pattern: '(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^A-Za-z0-9]).{8,64}',
  title: '8+ characters with upper, lower, number and symbol',
};

/**
 * Forms are built from a list: { name, label, type, options, required, ... } or { section: 'Title' }.
 * Add a line to the list to add a field.
 */
/** Password box with a show / hide eye button. */
export function PasswordInput({ icon = 'lock', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="with-icon">
      <Icon name={icon} size={16} />
      <input {...props} type={show ? 'text' : 'password'} />
      <button type="button" className="icon-btn eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={16} />
      </button>
    </div>
  );
}

export function Form({ fields, initial = {}, onSubmit, submit = 'Save', onChange, extra, resetOnSave }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (name, value) => {
    const next = { ...v, [name]: value };
    setV(onChange ? onChange(next, name) : next);
  };
  async function send(e) {
    e.preventDefault();
    setBusy(true); setErrors({});
    try { await onSubmit(v); if (resetOnSave) setV(initial); }
    catch (err) { setErrors(err.fields || {}); toast(err.message, true); }
    setBusy(false);
  }
  return (
    <form onSubmit={send} className="form">
      {fields.map((f) => {
        if (f.section) return <h4 key={f.section} className="section">{f.section}</h4>;
        const { name, label, type = 'text', options, hint, wide, icon, ...rest } = f;
        const value = v[name] ?? '';
        let input;
        if (type === 'select') {
          input = (
            <select {...rest} value={value} onChange={(e) => set(name, e.target.value)}>
              <option value="">Select</option>
              {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}
            </select>
          );
        } else if (type === 'checkbox') {
          input = <input type="checkbox" checked={!!v[name]} onChange={(e) => set(name, e.target.checked)} />;
        } else if (type === 'password') {
          input = <PasswordInput {...rest} value={value} onChange={(e) => set(name, e.target.value)} icon={icon} />;
        } else if (icon) {
          input = <div className="with-icon"><Icon name={icon} size={16} /><input {...rest} type={type} value={value} onChange={(e) => set(name, e.target.value)} /></div>;
        } else {
          input = <input {...rest} type={type} value={value} step={type === 'number' ? 'any' : undefined}
            min={type === 'number' ? rest.min ?? 0 : rest.min} onChange={(e) => set(name, e.target.value)} />;
        }
        return (
          <label key={name} className={wide ? 'wide' : type === 'checkbox' ? 'check' : ''}>
            <span>{label}{rest.required && <em> *</em>}</span>
            {input}
            {hint && <small>{hint}</small>}
            {errors[name] && <small className="err">{errors[name]}</small>}
          </label>
        );
      })}
      <div className="wide row">
        <button disabled={busy}>{busy ? 'Please wait…' : submit}</button>
        {extra && extra(v)}
      </div>
    </form>
  );
}

export function Table({ cols, rows, actions, empty = 'Nothing here yet' }) {
  if (!rows) return <Skeleton rows={5} />;
  if (!rows.length) return <Empty text={empty} />;
  return (
    <div className="scroll">
      <table>
        <thead><tr>{cols.map((c) => <th key={c[0]}>{c[0]}</th>)}{actions && <th />}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id ?? r.studentId ?? i}>
              {cols.map((c) => <td key={c[0]}>{typeof c[1] === 'function' ? c[1](r) : r[c[1]]}</td>)}
              {actions && <td className="actions">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const Card = ({ title, tools, children }) => (
  <section className="card">
    {(title || tools) && <header><h3>{title}</h3><div className="row">{tools}</div></header>}
    {children}
  </section>
);

/** Summary cards: items are [label, value, icon?, tone?]. tone: blue | green | amber | red | violet. */
export const Stats = ({ items }) => (
  <div className="stats">
    {items.map(([k, v, icon, tone = 'blue']) => (
      <div key={k} className={'stat ' + tone}>
        {icon && <span className="stat-icon"><Icon name={icon} size={20} /></span>}
        <div><small>{k}</small><b>{v}</b></div>
      </div>
    ))}
  </div>
);

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={'modal' + (wide ? ' wide-modal' : '')} role="dialog" aria-label={title}>
        <header><h3>{title}</h3><button data-allow className="ghost small" onClick={onClose}><Icon name="x" size={14} /> Close</button></header>
        {children}
      </div>
    </div>
  );
}

export function DocButtons({ kind, id, query = '', readOnly, hasEmail, title }) {
  const path = `/api/school/documents/${kind}/${id}`;
  return (
    <>
      <button className="small" onClick={() => previewPdf(path + query, kind + '.pdf', {
        title, emailPath: !readOnly && hasEmail ? path + '/email' + query : null })}><Icon name="eye" size={14} /> Preview</button>
      <button className="small ghost" onClick={() => openPdf(path + query, kind + '.pdf', true)}><Icon name="print" size={14} /> Print</button>
      <button className="small ghost" onClick={() => openPdf(path + query, kind + '.pdf')}><Icon name="download" size={14} /> Download</button>
    </>
  );
}

/** Choose-a-file button. The page is told when the upload is finished. */
function PickButton({ path, label, icon = 'upload', ghost, onDone, success = 'Image uploaded' }) {
  const input = useRef(null);
  return (
    <>
      <button type="button" className={'small' + (ghost ? ' ghost' : '')} onClick={() => input.current?.click()}>
        <Icon name={icon} size={14} /> {label}
      </button>
      <input ref={input} type="file" hidden accept="image/png,image/jpeg" onChange={async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        let ready;
        try { ready = await prepareImage(file, (m) => toast(m, 'info')); }   // big pictures are shrunk here, before upload
        catch (err) { return toast(err.message, true); }
        if (await run(() => api(path, { method: 'POST', file: ready }), success)) onDone?.();
      }} />
    </>
  );
}

/** Photo upload (students, staff). */
export function Upload({ path, label, onDone }) {
  return <span className="upload"><PickButton path={path} label={(label || 'Upload photo').trim()} ghost icon="image" onDone={onDone} /></span>;
}

/**
 * Logo box: shows the current picture and two buttons, "Change logo" (or "Upload logo" when there is none)
 * and "Remove logo". removePath is the DELETE address on the server.
 */
export function ImageManager({ url, uploadPath, removePath, readOnly, onDone, what = 'logo' }) {
  return (
    <div className="logo-box">
      <div className="logo-preview">
        {url ? <img src={imgUrl(url)} alt={what} /> : <span className="muted"><Icon name="image" size={28} /><small>No {what} yet</small></span>}
      </div>
      <div className="logo-side">
        <b>School {what}</b>
        <small className="muted">JPG or PNG. Big pictures are made smaller automatically. It is printed on every PDF document.</small>
        {!readOnly && (
          <div className="row">
            <PickButton path={uploadPath} label={url ? `Change ${what}` : `Upload ${what}`} icon={url ? 'refresh' : 'upload'} success={`${what[0].toUpperCase() + what.slice(1)} saved`} onDone={onDone} />
            {url && (
              <button type="button" className="small ghost danger-text" onClick={async () => {
                if (await confirmBox({ title: `Remove the ${what}?`, message: `The ${what} will no longer appear on documents. You can upload a new one any time.`, confirmText: `Yes, remove ${what}` })
                  && await run(() => api(removePath, { method: 'DELETE' }), `${what[0].toUpperCase() + what.slice(1)} removed`)) onDone?.();
              }}><Icon name="trash" size={14} /> Remove {what}</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Popup before anything is deleted. Use: if (await confirmDelete('this receipt') && ...) */
export const confirmDelete = (what) => confirmBox({
  title: 'Delete ' + what + '?', message: 'This cannot be undone from the app. Please make sure this is what you want.', confirmText: 'Yes, delete',
});
