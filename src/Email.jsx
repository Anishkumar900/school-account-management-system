import React, { useState } from 'react';
import { api, followJob, toast } from './api.js';
import { Badge, Card, Icon, Modal, SearchBox, confirmDelete, run, useLoad } from './ui.jsx';

const TEMPLATES = [
  ['Fee reminder', 'Fee reminder', 'Dear {name},\n\nThis is a gentle reminder that some school fees are still pending. Please pay them at the school office at your earliest convenience.\n\nThank you.'],
  ['Holiday notice', 'Holiday notice', 'Dear {name},\n\nThe school will remain closed on the coming holiday. Classes will start again on the next working day.\n\nThank you.'],
  ['Meeting', 'Meeting invitation', 'Dear {name},\n\nYou are invited to a meeting at the school. Please come on time. The date and time are:\n\nThank you.'],
  ['Exam notice', 'Exam notice', 'Dear {name},\n\nThe exams will start soon. Please make sure your preparation is complete and bring all required material.\n\nBest wishes.'],
];

/** Subject, message and the Send button. `build()` returns what to send to, as the server expects it. */
function Compose({ build, count, onSent, compact }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [copyMe, setCopyMe] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(e) {
    e.preventDefault();
    const target = build();
    if (!target) return;
    setBusy(true);
    try {
      const r = await api('/api/school/email/send', { method: 'POST', body: { ...target, subject, message, copyMe } });
      followJob(r);   // progress ("Sending 3 of 20", "Sent 20 emails") shows in the job tray
      onSent?.();
    } catch (err) { toast(err.message, true); }
    setBusy(false);
  }

  return (
    <form onSubmit={send} className="form">
      <div className="quick wide" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <small>Quick text:</small>
        {TEMPLATES.map(([label, sub, text]) => (
          <button type="button" key={label} className="chip small" onClick={() => { setSubject(sub); setMessage(text); }}>{label}</button>
        ))}
      </div>
      <label className="wide"><span>Subject <em>*</em></span>
        <input required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="What is this email about?" /></label>
      <label className="wide"><span>Message <em>*</em></span>
        <textarea required rows={compact ? 6 : 9} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)}
          placeholder={'Dear {name},\n\n…'} style={{ width: '100%', font: 'inherit', padding: 10, borderRadius: 8 }} />
        <small>Write <b>{'{name}'}</b> where the person's name should come. The school name, logo and address are added by themselves.</small></label>
      <label className="check wide"><input type="checkbox" checked={copyMe} onChange={(e) => setCopyMe(e.target.checked)} />
        <span>Send a copy to the school email too</span></label>
      <div className="wide row">
        <button disabled={busy || count === 0}><Icon name="mail" size={16} /> {busy ? 'Queueing…' : count == null ? 'Send email' : `Send to ${count} ${count === 1 ? 'person' : 'people'}`}</button>
      </div>
    </form>
  );
}

/** Small popup used by the Email buttons on a student or staff row. to = { type, ids, label, email } */
export function EmailModal({ to, onClose }) {
  return (
    <Modal title={'Email ' + to.label} onClose={onClose}>
      <p className="muted" style={{ marginTop: 0 }}>To: <b>{to.label}</b> ({to.email})</p>
      <Compose compact count={1} build={() => ({ type: to.type, ids: to.ids })} onSent={onClose} />
    </Modal>
  );
}

const MODES = [['STUDENTS', 'Choose students'], ['CLASS', 'A whole class'], ['ALL_STUDENTS', 'All students'],
  ['STAFF', 'Choose staff'], ['ALL_STAFF', 'All staff'], ['CUSTOM', 'Other email address']];

export function EmailCenter({ readOnly }) {
  const [mode, setMode] = useState('STUDENTS');
  const [students] = useLoad('/api/school/students');
  const [staff] = useLoad('/api/school/staff');
  const [classes] = useLoad('/api/school/classes');
  const [picked, setPicked] = useState([]);
  const [classId, setClassId] = useState('');
  const [custom, setCustom] = useState('');
  const [q, setQ] = useState('');

  const people = mode === 'STUDENTS' ? students : mode === 'STAFF' ? staff : null;
  const needle = q.trim().toLowerCase();
  const shown = (people || []).filter((p) => !needle || (mode === 'STUDENTS' ? [p.name, p.admissionNo] : [p.name, p.admissionNo, p.designation, p.email]).some((f) => String(f ?? '').toLowerCase().includes(needle)));
  const withEmail = shown.filter((p) => p.email);
  const emails = custom.split(/[\s,;]+/).filter((x) => x.includes('@'));
  const inClass = (students || []).filter((s) => String(s.classId) === String(classId));
  const all = mode === 'ALL_STUDENTS' ? students : mode === 'ALL_STAFF' ? staff : null;
  const count = mode === 'CUSTOM' ? emails.length : mode === 'CLASS' ? inClass.filter((s) => s.email).length
    : all ? all.filter((p) => p.email).length : picked.filter((id) => (people || []).find((p) => p.id === id)?.email).length;
  const noEmail = mode === 'CLASS' ? inClass.filter((s) => !s.email).length : all ? all.filter((p) => !p.email).length : 0;
  const toggle = (id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const build = () => {
    if (!count) { toast(mode === 'CLASS' && !classId ? 'Choose a class' : 'Nobody with an email address is chosen', true); return null; }
    if (mode === 'CUSTOM') return { type: 'CUSTOM', emails };
    if (mode === 'CLASS') return { type: 'CLASS', classId: Number(classId) };
    if (all) return { type: mode };
    return { type: mode, ids: picked };
  };

  if (readOnly) return <Card title="Email"><p className="muted">Only the school admin can send emails.</p></Card>;
  return (
    <>
      <Card title="Send an email">
        <div className="filters">
          <div className="chips">
            {MODES.map(([k, label]) => (
              <button type="button" key={k} className={'chip' + (mode === k ? ' on' : '')} onClick={() => { setMode(k); setPicked([]); setQ(''); }}>{label}</button>
            ))}
          </div>
        </div>
        {(mode === 'STUDENTS' || mode === 'STAFF') && (
          <div style={{ marginBottom: 12 }}>
            <div className="row">
              <SearchBox value={q} onChange={setQ} placeholder={mode === 'STUDENTS' ? 'Search name or admission no…' : 'Search name or designation…'} />
              <button type="button" className="ghost small" onClick={() => setPicked(withEmail.map((p) => p.id))}>Select all shown ({withEmail.length})</button>
              <button type="button" className="ghost small" onClick={() => setPicked([])}>Clear</button>
            </div>
            <div style={{ maxHeight: 240, overflow: 'auto', border: '1px solid var(--line, #d8dee9)', borderRadius: 8, marginTop: 8 }}>
              {!people && <p className="muted pad">Loading…</p>}
              {people && !shown.length && <p className="muted pad">Nobody found</p>}
              {shown.map((p) => (
                <label key={p.id} className="check" style={{ display: 'flex', gap: 8, padding: '6px 10px', opacity: p.email ? 1 : 0.5 }}>
                  <input type="checkbox" disabled={!p.email} checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
                  <span><b>{p.name}</b> <small className="muted">{p.email || 'no email saved'}</small></span>
                </label>
              ))}
            </div>
          </div>
        )}
        {mode === 'CLASS' && (
          <label className="field" style={{ maxWidth: 320 }}><span>Class</span>
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Select a class</option>
              {(classes || []).map((c) => <option key={c.id} value={c.id}>{c.name} {c.section}</option>)}
            </select></label>
        )}
        {mode === 'CUSTOM' && (
          <label className="wide"><span>Email addresses (separate with a comma or a new line)</span>
            <textarea rows={2} value={custom} onChange={(e) => setCustom(e.target.value)} style={{ width: '100%', font: 'inherit', padding: 10, borderRadius: 8 }} /></label>
        )}
        <p className="muted">
          This will go to <Badge tone={count ? 'green' : 'grey'}>{count} {count === 1 ? 'person' : 'people'}</Badge>
          {noEmail > 0 && <> · {noEmail} skipped because no email address is saved</>}
        </p>
        <Compose count={count} build={build} onSent={() => setPicked([])} />
      </Card>
      <MailKeyCard />
    </>
  );
}

/** The school's own sender and Brevo key. Empty = the system email is used. */
export function MailKeyCard({ readOnly }) {
  const [s, load] = useLoad('/api/school/email/settings');
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  const form = v || { senderEmail: s?.senderEmail || '', senderName: s?.senderName || '', apiKey: '' };
  const set = (k, x) => setV({ ...form, [k]: x });
  if (!s) return null;

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/school/email/settings', { method: 'PUT', body: form });
      toast('Email settings saved'); setV(null); load();
    } catch (err) { toast(err.message, true); }
    setBusy(false);
  }

  return (
    <Card title="Email id and key of your school">
      <p className="muted" style={{ marginTop: 0 }}>
        {s.ownKey
          ? <>Emails of your school are sent from <b>{s.senderEmail}</b> with your own Brevo key <code>{s.keyHint}</code>.</>
          : <>Right now emails go out through the system email. To send from your own email id, add it below with your Brevo API key
            (Brevo &gt; SMTP &amp; API &gt; API keys; the sender email must be verified in Brevo).</>}
      </p>
      {!readOnly && (
        <form onSubmit={save} className="form">
          <label><span>Sender email id <em>*</em></span><input type="email" required value={form.senderEmail} onChange={(e) => set('senderEmail', e.target.value)} /></label>
          <label><span>Sender name</span><input value={form.senderName} onChange={(e) => set('senderName', e.target.value)} placeholder="School name" /></label>
          <label className="wide"><span>Brevo API key {!s.ownKey && <em>*</em>}</span>
            <input type="password" autoComplete="off" value={form.apiKey} onChange={(e) => set('apiKey', e.target.value)}
              placeholder={s.ownKey ? 'Leave empty to keep the saved key' : 'xkeysib-…'} required={!s.ownKey} />
            <small>The key is saved encrypted and is never shown again.</small></label>
          <div className="wide row">
            <button disabled={busy}>{busy ? 'Saving…' : 'Save email settings'}</button>
            {s.ownKey && <button type="button" className="ghost" onClick={() => run(() => api('/api/school/email/settings/test', { method: 'POST' }))}>Send test email</button>}
            {s.ownKey && <button type="button" className="ghost danger" onClick={async () => {
              if (await confirmDelete('your email key (the system email will be used again)') && await run(() => api('/api/school/email/settings', { method: 'DELETE' }), 'Email key removed')) { setV(null); load(); }
            }}>Remove key</button>}
          </div>
        </form>
      )}
    </Card>
  );
}
