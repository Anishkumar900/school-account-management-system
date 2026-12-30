import React, { useState } from 'react';
import { api, confirmBox, getYear, setYear, toast } from './api.js';
import { Badge, Card, Icon, Table, confirmDelete, run, today, useLoad } from './ui.jsx';

/** Academic year (April to March) that a date belongs to: 2026-12-05 -> "2026-2027". */
export const sessionOfDate = (d = today()) => {
  const y = +d.slice(0, 4);
  const s = +d.slice(5, 7) >= 4 ? y : y - 1;
  return `${s}-${s + 1}`;
};

/**
 * The sessions of this school, newest first. The server creates the current and the next session by itself,
 * and the admin can add or delete others (see SessionManager). Every session picker in the app uses this one list.
 * `extra` keeps a value that is already chosen (for example an old record) in the list.
 */
export function useSessions(extra) {
  const [list, load] = useLoad('/api/school/sessions');
  const current = sessionOfDate();
  const names = [...new Set([...(list || []).map((x) => x.name), current, ...(extra ? [extra] : [])])].sort().reverse();
  return { list, names, current, load };
}

const nextOf = (name) => { const y = +name.slice(0, 4) + 1; return `${y}-${y + 1}`; };

/** Top bar: choose which session's data the whole app shows, prints and downloads. */
export function YearPicker() {
  const { names } = useSessions(getYear());
  return (
    <select aria-label="Session shown" className="inline-input" value={getYear() || ''} onChange={(e) => setYear(e.target.value)}>
      <option value="">Latest data</option>
      {names.map((n) => <option key={n} value={n}>Session {n}</option>)}
    </select>
  );
}

/** School Settings card: move everyone to the next class and session, with a preview first. */
export function Promotion({ readOnly }) {
  const current = sessionOfDate();
  const last = `${+current.slice(0, 4) - 1}-${current.slice(0, 4)}`;
  const [from, setFrom] = useState(current);
  const [data, setData] = useState(null);
  const [targets, setTargets] = useState({});
  const [keep, setKeep] = useState(new Set());

  async function preview() {
    await run(async () => {
      const d = await api('/api/school/promotion?from=' + from);
      setData(d);
      setTargets(Object.fromEntries(d.classes.map((c) => [c.id, c.targetId ?? ''])));
      setKeep(new Set());
    });
  }
  const cls = (id) => data.classes.find((c) => c.id === +id);
  const used = data ? data.classes.filter((c) => data.students.some((s) => s.classId === c.id)) : [];
  const missing = used.some((c) => targets[c.id] === '' && data.students.some((s) => s.classId === c.id && !keep.has(s.id)));
  const toggle = (id) => { const n = new Set(keep); if (n.has(id)) n.delete(id); else n.add(id); setKeep(n); };

  async function promote() {
    const chosen = Object.fromEntries(Object.entries(targets).filter(([, v]) => v !== ''));
    const sure = await confirmBox({ title: `Move to session ${data.to}?`, danger: false, confirmText: 'Yes, promote',
      message: `${data.students.length - keep.size} students move up (or pass out) and ${keep.size} stay in the same class.` });
    if (sure && await run(() => api('/api/school/promotion', { method: 'POST', body: { from: data.from, targets: chosen, detained: [...keep] } }), 'Promotion done')) preview();
  }
  async function undo() {
    const sure = await confirmBox({ title: `Undo promotion of ${data.from}?`, confirmText: 'Yes, undo',
      message: 'Classes and tuition fees go back to what they were. Receipts made after the promotion are not changed, so check them.' });
    if (sure && await run(() => api('/api/school/promotion?from=' + data.from, { method: 'DELETE' }), 'Promotion undone')) preview();
  }

  if (readOnly || getYear()) return null;
  return (
    <Card title="Promote students to the next session">
      <p className="muted" style={{ marginTop: 0 }}>Do this once, after final results. Each student gets the next class and its monthly tuition fee. Tick a student to keep them in the same class at the same fee.</p>
      <div className="row">
        <select className="inline-input" value={from} onChange={(e) => { setFrom(e.target.value); setData(null); }}>
          {[current, last].map((n) => <option key={n} value={n}>From {n} to {nextOf(n)}</option>)}
        </select>
        <button type="button" onClick={preview}>Show preview</button>
      </div>
      {data?.done && <p>Session {data.from} is already promoted. {data.canUndo && <button type="button" className="small danger" onClick={undo}>Undo promotion</button>}</p>}
      {data && !data.done && (
        <>
          {used.map((c) => (
            <div key={c.id} style={{ marginTop: 16 }}>
              <div className="row">
                <b>{c.label}</b> <span>moves to</span>
                <select className="inline-input" value={targets[c.id]} onChange={(e) => setTargets({ ...targets, [c.id]: e.target.value })}>
                  <option value="">Choose class</option>
                  <option value="0">Passed out of school</option>
                  {data.classes.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.label} (fee {x.monthlyFee})</option>)}
                </select>
              </div>
              {data.students.filter((s) => s.classId === c.id).map((s) => {
                const t = targets[c.id];
                return (
                  <label key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0' }}>
                    <input type="checkbox" style={{ width: 'auto' }} checked={keep.has(s.id)} onChange={() => toggle(s.id)} />
                    <span>Keep back: <b>{s.name}</b> ({s.admissionNo}){s.failed && <> <Badge tone="grey">Failed in final exam</Badge></>}
                      <span className="muted"> · tuition {s.tuitionFee}{!keep.has(s.id) && +t > 0 ? ` → ${cls(t).monthlyFee}` : ''}</span></span>
                  </label>
                );
              })}
            </div>
          ))}
          <button type="button" style={{ marginTop: 16 }} disabled={missing || !data.students.length} onClick={promote}>Promote to {data.to}</button>
          {missing && <p className="muted">Choose the next class for every class first.</p>}
        </>
      )}
    </Card>
  );
}

/** School Settings card: see, add and delete sessions. */
export function SessionManager({ readOnly }) {
  const { list, names, current, load } = useSessions();
  const [text, setText] = useState('');
  const newest = names[0] || current;

  async function add(name) {
    if (await run(() => api('/api/school/sessions', { method: 'POST', body: { name } }), `Session ${name} added`)) { setText(''); load(); }
  }

  return (
    <Card title="Sessions (academic years)">
      <p className="muted" style={{ marginTop: 0 }}>
        A session runs from April to March. The current session is <b>{current}</b>; the next one is added by itself, so a new year starts
        without any work. Every page (students, exams, fees, expenses, reports) uses this list.
      </p>
      {!readOnly && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button type="button" onClick={() => add(nextOf(newest))}><Icon name="plus" size={16} /> Add session {nextOf(newest)}</button>
          <form className="row" onSubmit={(e) => { e.preventDefault(); add(text.trim()); }}>
            <input aria-label="Session" placeholder="Or type one, e.g. 2020-2021" value={text} pattern="\d{4}-\d{4}" title="Like 2027-2028"
              onChange={(e) => setText(e.target.value)} required />
            <button className="ghost" disabled={!text.trim()}>Add</button>
          </form>
        </div>
      )}
      <Table rows={list} empty="No sessions yet"
        cols={[['Session', (x) => <b>{x.name}</b>],
          ['Status', (x) => (x.current ? <Badge tone="green">Current</Badge> : x.name > current ? <Badge tone="blue">Upcoming</Badge> : <Badge tone="grey">Previous</Badge>)],
          ['Used by records', (x) => (x.inUse ? 'Yes' : 'No')]]}
        actions={!readOnly && ((x) => x.id && (
          <button className="small danger" aria-label={'Delete session ' + x.name} onClick={async () => {
            if (await confirmDelete(`session ${x.name}`) && await run(() => api('/api/school/sessions/' + x.id, { method: 'DELETE' }), 'Session deleted')) load();
          }}><Icon name="trash" size={14} /></button>
        ))} />
      <p className="muted" style={{ marginBottom: 0 }}>Deleting a session removes it from the list and the database. Students, fees and expenses of that year are not touched.</p>
    </Card>
  );
}
