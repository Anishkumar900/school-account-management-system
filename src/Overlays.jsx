import React, { useEffect, useRef, useState } from 'react';
import { api, followJob, openPdf, pdfBlobUrl, toast } from './api.js';
import { Icon } from './ui.jsx';

/** Live PDF preview: shows the real document before it is printed, downloaded or emailed. */
export function PreviewHost() {
  const [doc, setDoc] = useState(null);      // { path, name, title, emailPath }
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const frame = useRef(null);

  useEffect(() => {
    const open = (e) => { setDoc(e.detail); setUrl(''); setError(''); };
    window.addEventListener('preview-pdf', open);
    return () => window.removeEventListener('preview-pdf', open);
  }, []);

  useEffect(() => {
    if (!doc) return undefined;
    let made = '';
    let cancelled = false;
    (async () => {
      try {
        const u = await pdfBlobUrl(doc.path);
        made = u;
        if (!cancelled) setUrl(u); else URL.revokeObjectURL(u);
      } catch (e) { if (!cancelled) setError(e.message); }
    })();
    const key = (e) => { if (e.key === 'Escape') setDoc(null); };
    window.addEventListener('keydown', key);
    return () => { cancelled = true; window.removeEventListener('keydown', key); if (made) URL.revokeObjectURL(made); };
  }, [doc]);

  if (!doc) return null;
  const close = () => setDoc(null);
  async function email() {
    setSending(true);
    try {
      const r = await api(doc.emailPath, { method: 'POST' });   // answers at once: the server sends the email in the background
      followJob(r);                                              // progress shows in the job tray (bottom left)
    } catch (e) { toast(e.message, true); }
    setSending(false);
  }
  return (
    <div className="overlay preview-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal preview-modal" role="dialog" aria-label="Document preview">
        <header>
          <h3><Icon name="file" /> {doc.title || 'Document preview'}</h3>
          <div className="row">
            <button disabled={!url} onClick={() => frame.current?.contentWindow?.print()}><Icon name="print" size={15} /> Print</button>
            <button className="ghost" onClick={() => openPdf(doc.path, doc.name)}><Icon name="download" size={15} /> Download</button>
            {doc.emailPath && <button className="ghost" disabled={sending} onClick={email}><Icon name="mail" size={15} /> {sending ? 'Queueing…' : 'Email'}</button>}
            <button data-allow className="ghost" onClick={close}><Icon name="x" size={15} /> Close</button>
          </div>
        </header>
        <div className="preview-body">
          {error && <div className="note danger">{error}</div>}
          {!error && !url && <div className="loading"><span className="spinner" />Preparing your document…</div>}
          {url && <iframe ref={frame} title="Document preview" src={url} />}
        </div>
        {url && <p className="muted small-text">Phone not showing the preview? Use Download, then open the file.</p>}
      </div>
    </div>
  );
}

/** Replaces the browser's plain confirm box with a clear popup. */
export function ConfirmHost() {
  const [ask, setAsk] = useState(null);
  useEffect(() => {
    const open = (e) => setAsk(e.detail);
    window.addEventListener('confirm-box', open);
    return () => window.removeEventListener('confirm-box', open);
  }, []);
  useEffect(() => {
    if (!ask) return undefined;
    const key = (e) => { if (e.key === 'Escape') answer(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (!ask) return null;
  function answer(yes) { ask.resolve(yes); setAsk(null); }
  return (
    <div className="overlay confirm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) answer(false); }}>
      <div className="modal confirm" role="alertdialog" aria-label={ask.title}>
        <span className={'confirm-icon' + (ask.danger ? ' red' : '')}><Icon name={ask.danger ? 'trash' : 'info'} size={26} /></span>
        <h3>{ask.title}</h3>
        {ask.message && <p className="muted">{ask.message}</p>}
        <div className="row confirm-actions">
          <button data-allow className="ghost" autoFocus onClick={() => answer(false)}>Cancel</button>
          <button className={ask.danger ? 'danger' : ''} onClick={() => answer(true)}>{ask.confirmText}</button>
        </div>
      </div>
    </div>
  );
}

const TOAST_ICON = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };

/** Pop-up alerts (bottom right) plus a bell that remembers the latest ones. */
export function useNotifications() {
  const [toasts, setToasts] = useState([]);
  const [history, setHistory] = useState([]);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const show = (e) => {
      const m = { ...e.detail, id: Math.random(), at: new Date() };
      setToasts((x) => [...x.slice(-3), m]);
      setHistory((x) => [m, ...x].slice(0, 20));
      setUnread((n) => n + 1);
      setTimeout(() => setToasts((x) => x.filter((y) => y.id !== m.id)), m.type === 'error' ? 8000 : 4500);
    };
    window.addEventListener('toast', show);
    return () => window.removeEventListener('toast', show);
  }, []);
  return { toasts, dismiss: (id) => setToasts((x) => x.filter((y) => y.id !== id)), history, unread, clearUnread: () => setUnread(0), clear: () => { setHistory([]); setUnread(0); } };
}

export function Toasts({ toasts, dismiss }) {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((m) => (
        <div key={m.id} className={'toast ' + m.type}>
          <Icon name={TOAST_ICON[m.type]} size={18} />
          <span>{m.message}</span>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dismiss(m.id)}><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}

/** Live date and time (updates every second), so every screen shows when you are working. */
export function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="clock" title="Date and time now" style={{ textAlign: 'right', lineHeight: 1.2, fontSize: 12 }}>
      <b style={{ display: 'block', fontSize: 14 }}>{now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b>
      {now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
    </div>
  );
}

export function Bell({ notes }) {
  const [open, setOpen] = useState(false);
  // a click anywhere (inside the list, on the page, on a button) or Escape closes the alerts.
  // The bell button stops its own click from reaching this listener, so it can still open and close the list.
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="bell-wrap">
      <button className="ghost icon-only" aria-label="Notifications" aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen(!open); notes.clearUnread(); }}>
        <Icon name="bell" />{notes.unread > 0 && <i className="dot">{notes.unread > 9 ? '9+' : notes.unread}</i>}
      </button>
      {open && (
        <div className="bell-panel">
          <header><b>Recent alerts</b>{notes.history.length > 0 && <button className="link" onClick={notes.clear}>Clear</button>}</header>
          {!notes.history.length && <p className="muted pad">Nothing yet. Saved changes and errors will show up here.</p>}
          {notes.history.map((m) => (
            <div key={m.id} className={'bell-item ' + m.type}>
              <Icon name={TOAST_ICON[m.type]} size={16} />
              <div><span>{m.message}</span><small>{m.at.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Emails that are being sent by the server in the background (OTP codes, documents, reminders).
 * Each card shows a spinner, then "sent" or the reason it failed, and goes away by itself.
 */
export function JobTray() {
  const [jobs, setJobs] = useState([]);
  useEffect(() => {
    const timers = new Map();
    const on = (e) => {
      const j = e.detail;
      setJobs((list) => (list.some((x) => x.id === j.id) ? list.map((x) => (x.id === j.id ? j : x)) : [...list.slice(-3), j]));
      clearTimeout(timers.get(j.id));
      if (j.state !== 'SENDING') timers.set(j.id, setTimeout(() => setJobs((list) => list.filter((x) => x.id !== j.id)), j.state === 'FAILED' ? 12000 : 6000));
    };
    window.addEventListener('job', on);
    return () => { window.removeEventListener('job', on); timers.forEach(clearTimeout); };
  }, []);
  if (!jobs.length) return null;
  return (
    <div className="jobs" role="status" aria-live="polite">
      {jobs.map((j) => (
        <div key={j.id} className={'job ' + j.state}>
          {j.state === 'SENDING' ? <span className="spinner" /> : <Icon name={j.state === 'SENT' ? 'check' : 'alert'} size={18} />}
          <span>{j.message}</span>
          <button data-allow className="icon-btn" aria-label="Dismiss" onClick={() => setJobs((list) => list.filter((x) => x.id !== j.id))}><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}
