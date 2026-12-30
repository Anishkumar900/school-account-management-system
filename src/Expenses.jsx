import React, { useState } from 'react';
import { api, csv, toast, getYear } from './api.js';
import { Badge, Card, Chips, Empty, Form, Icon, Modal, SearchBox, Stats, Table, confirmDelete, rs, run, today, useLoad, LoadState } from './ui.jsx';
import { MODES, monthName } from './Salary.jsx';
import { useSessions } from './Sessions.jsx';

export const EXPENSE_CATEGORIES = ['Bus Fuel', 'Bus Maintenance', 'School Maintenance', 'Electricity', 'Water', 'Stationery',
  'Cleaning', 'Events', 'Internet / Phone', 'Other'];
const TONES = ['blue', 'green', 'amber', 'red', 'violet', 'grey'];
const toneOf = (c) => TONES[Math.max(0, EXPENSE_CATEGORIES.indexOf(c)) % TONES.length];
const niceDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const sessionNow = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; };

const fields = [
  { section: 'What was the money spent on?' },
  { name: 'category', label: 'Expense type', type: 'select', options: EXPENSE_CATEGORIES, required: true },
  { name: 'title', label: 'Short description', required: true, maxLength: 120, placeholder: 'e.g. Diesel for bus no. 2' },
  { section: 'Amount and date' },
  { name: 'amount', label: 'Amount (₹)', type: 'number', required: true, min: 0.01 },
  { name: 'expenseDate', label: 'Date', type: 'date', required: true },
  { name: 'mode', label: 'Paid by', type: 'select', options: MODES, required: true },
  { section: 'Optional details' },
  { name: 'vendor', label: 'Paid to (shop / person)', maxLength: 120 },
  { name: 'billNo', label: 'Bill / receipt no.', maxLength: 60 },
  { name: 'remark', label: 'Note', wide: true, maxLength: 300 },
];

/** A simple horizontal bar list: label, bar, amount. */
export function Bars({ rows, label = (r) => r.key, empty = 'No expenses yet', onPick, active }) {
  if (!rows?.length) return <Empty icon="wallet" text={empty} />;
  const max = Math.max(...rows.map((r) => Number(r.total)), 1);
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.key} className={'bar-row' + (active === r.key ? ' on' : '') + (onPick ? ' pick' : '')} onClick={onPick ? () => onPick(r.key) : undefined}>
          <span className="bar-label">{label(r)}</span>
          <div className="progress"><span style={{ width: Math.max(3, (Number(r.total) * 100) / max) + '%' }} /></div>
          <b>{rs(r.total)}</b><small className="muted">{r.count != null && `${r.count} ${r.count === 1 ? 'entry' : 'entries'}`}</small>
        </div>
      ))}
    </div>
  );
}

export function Expenses({ readOnly }) {
  const [session, setSession] = useState(getYear() || sessionNow());
  const { names: sessionNames } = useSessions(session);
  const [month, setMonth] = useState('');          // '' = whole session
  const [view, setView] = useState('Monthly');     // Daily | Monthly | Yearly | Category
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);

  const qs = `session=${session}` + (month ? `&month=${month}` : '');
  const [sum, loadSum, sumError] = useLoad('/api/school/expenses/summary?' + qs);
  const [list, loadList] = useLoad(`/api/school/expenses?${qs}`);
  const reload = () => { loadSum(); loadList(); };
  if (!sum) return <LoadState error={sumError} stats />;

  const sessions = [...new Set([...sessionNames, ...sum.bySession.map((s) => s.key)])].sort().reverse();
  const months = sum.byMonth.map((m) => m.key);
  const needle = q.trim().toLowerCase();
  const rows = list?.filter((e) => (cat === 'All' || e.category === cat)
    && (!needle || [e.title, e.vendor, e.billNo, e.remark, e.category].some((x) => String(x ?? '').toLowerCase().includes(needle))));
  const shownTotal = rows?.reduce((a, e) => a + Number(e.amount), 0) || 0;
  const cats = ['All', ...new Set([...EXPENSE_CATEGORIES, ...(list || []).map((e) => e.category)])].filter((c) => c === 'All' || (list || []).some((e) => e.category === c));

  const pickMonth = (m) => { setMonth(m); setView('Daily'); };

  return (
    <>
      <Stats items={[
        ['Today', rs(sum.today), 'clock', 'blue'],
        ['This month', rs(sum.thisMonth), 'calendar', 'amber'],
        ['This session', rs(sum.thisSession), 'wallet', 'red'],
        [`Session ${session} entries`, sum.selectedCount, 'file', 'violet'],
      ]} />

      <Card title="Expense report" tools={(
        <>
          <select aria-label="Session" value={session} onChange={(e) => { setSession(e.target.value); setMonth(''); }}>
            {sessions.map((s) => <option key={s} value={s}>Session {s}</option>)}
          </select>
          <select aria-label="Month" value={month} onChange={(e) => { setMonth(e.target.value); if (e.target.value && view === 'Monthly') setView('Daily'); }}>
            <option value="">Whole session</option>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </>
      )}>
        <Chips value={view} onChange={setView} options={[['Daily'], ['Monthly'], ['Yearly'], ['Category']]} />
        <div style={{ marginTop: 14 }}>
          {view === 'Daily' && (month
            ? <Bars rows={sum.byDay} label={(r) => shortDay(r.key)} empty={`No expenses in ${monthName(month)}`} />
            : <Empty icon="calendar" text="Choose a month above to see day-by-day expenses" />)}
          {view === 'Monthly' && <Bars rows={sum.byMonth} label={(r) => monthName(r.key)} onPick={pickMonth} active={month} empty={`No expenses in session ${session}`} />}
          {view === 'Yearly' && <Bars rows={sum.bySession} label={(r) => 'Session ' + r.key} onPick={(s) => { setSession(s); setMonth(''); }} active={session} />}
          {view === 'Category' && <Bars rows={sum.byCategory} onPick={(c) => setCat(c)} active={cat} empty={`No expenses in session ${session}`} />}
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Total for {month ? monthName(month) : 'session ' + session}: <b>{rs(month ? sum.byMonth.find((m) => m.key === month)?.total : sum.selectedTotal)}</b>.
          {' '}Session = April to March. {view === 'Monthly' && 'Click a month to see its days.'}
        </p>
      </Card>

      <Card title="All expenses" tools={(
        <>
          <button className="ghost" onClick={() => csv(`expenses-${month || session}.csv`, (rows || []).map((e) => ({
            date: e.expenseDate, session: e.session, category: e.category, description: e.title, amount: e.amount,
            paidTo: e.vendor || '', billNo: e.billNo || '', paidBy: e.mode, note: e.remark || '',
          })))}><Icon name="download" size={15} /> Export CSV</button>
          {!readOnly && <button onClick={() => setEdit({ expenseDate: today(), mode: 'Cash', category: 'Bus Fuel' })}><Icon name="plus" size={16} /> Add expense</button>}
        </>
      )}>
        <div className="filters">
          <SearchBox value={q} onChange={setQ} placeholder="Search description, shop or bill no…" />
          <select aria-label="Type" value={cat} onChange={(e) => setCat(e.target.value)}>
            {cats.map((c) => <option key={c} value={c}>{c === 'All' ? 'All types' : c}</option>)}
          </select>
        </div>
        <Table rows={rows} empty={list?.length ? 'No expense matches your search' : 'No expenses yet. Click “Add expense” to begin.'}
          cols={[['Date', (e) => niceDay(e.expenseDate)], ['Type', (e) => <Badge tone={toneOf(e.category)}>{e.category}</Badge>],
            ['Description', (e) => <><b>{e.title}</b>{e.remark && <small className="muted" style={{ display: 'block' }}>{e.remark}</small>}</>],
            ['Paid to', (e) => e.vendor || '-'], ['Bill no.', (e) => e.billNo || '-'], ['Paid by', 'mode'], ['Amount', (e) => <b>{rs(e.amount)}</b>]]}
          actions={!readOnly && ((e) => (
            <>
              <button className="small ghost" onClick={() => setEdit({ ...e })}><Icon name="edit" size={14} /> Edit</button>
              <button className="small danger" aria-label={'Delete ' + e.title} onClick={async () => {
                if (await confirmDelete(e.title) && await run(() => api('/api/school/expenses/' + e.id, { method: 'DELETE' }), 'Expense deleted')) reload();
              }}><Icon name="trash" size={14} /></button>
            </>
          ))} />
        {rows?.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>Showing {rows.length} {rows.length === 1 ? 'entry' : 'entries'}, total <b>{rs(shownTotal)}</b></p>}
      </Card>

      {edit && (
        <Modal title={edit.id ? 'Edit expense' : 'Add expense'} onClose={() => setEdit(null)} wide>
          <Form fields={fields} initial={edit} submit={edit.id ? 'Save changes' : 'Save expense'} onSubmit={async (v) => {
            await api('/api/school/expenses' + (edit.id ? '/' + edit.id : ''), { method: edit.id ? 'PUT' : 'POST', body: {
              category: v.category, title: v.title, amount: Number(v.amount), expenseDate: v.expenseDate, mode: v.mode,
              vendor: v.vendor || null, billNo: v.billNo || null, remark: v.remark || null,
            } });
            toast(edit.id ? 'Expense updated' : 'Expense saved');
            setEdit(null); reload();
          }} />
        </Modal>
      )}
    </>
  );
}
