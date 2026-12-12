import React, { useState } from 'react';
import { api, toast } from './api.js';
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
