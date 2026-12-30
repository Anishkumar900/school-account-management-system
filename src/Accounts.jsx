import React, { useState } from 'react';
import { csv, getYear } from './api.js';
import { Badge, Card, Chips, Empty, Icon, SearchBox, Stats, Table, rs, today, useLoad } from './ui.jsx';
import { MODES, monthName } from './Salary.jsx';
import { Bars } from './Expenses.jsx';
import { Chart } from './Reports.jsx';
import { useSessions } from './Sessions.jsx';

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const lastDay = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
const sessionOf = (d) => { const y = +d.slice(0, 4); const s = +d.slice(5, 7) >= 4 ? y : y - 1; return `${s}-${s + 1}`; };
const niceDay = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const dayLabel = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const r2 = (x) => Math.round(x * 100) / 100;
const PERIODS = ['Day', 'Month', 'Session', 'Year', 'All time', 'Custom'];
const SOURCES = ['Student fees', 'Staff salary', 'Extra expenses'];
const SOURCE_TONE = { 'Student fees': 'green', 'Staff salary': 'amber', 'Extra expenses': 'violet' };

function rangeOf(p, s) {
  if (p === 'Day') return [s.day, s.day];
  if (p === 'Month') return [s.month + '-01', `${s.month}-${pad(lastDay(s.month))}`];
  if (p === 'Session') { const y = +s.session.slice(0, 4); return [`${y}-04-01`, `${y + 1}-03-31`]; }
  if (p === 'Year') return [`${s.year}-01-01`, `${s.year}-12-31`];
  if (p === 'All time') return ['2000-01-01', '2099-12-31'];
  return [s.from, s.to];
}

const monthsFrom = (y, m, n) => Array.from({ length: n }, (_, i) => { const d = new Date(y, m - 1 + i, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; });

export function Accounts({ readOnly, go }) {
  const now = today();
  const [period, setPeriod] = useState(getYear() ? 'Session' : 'Month');
  const [day, setDay] = useState(now);
  const [month, setMonth] = useState(now.slice(0, 7));
  const [session, setSession] = useState(getYear() || sessionOf(now));
  const [year, setYear] = useState(now.slice(0, 4));
  const [from, setFrom] = useState(now.slice(0, 7) + '-01');
  const [to, setTo] = useState(now);
  const [dir, setDir] = useState('All');
  const [source, setSource] = useState('All');
  const [mode, setMode] = useState('All');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('Transactions');
  const [limit, setLimit] = useState(100);
  const { names: sessionNames } = useSessions(session);

  const [a, b] = rangeOf(period, { day, month, session, year, from, to });
  const badRange = !a || !b || a > b;
  const [tx, , txError] = useLoad(badRange ? null : `/api/school/accounts/transactions?from=${a}&to=${b}`);
  const [dues] = useLoad('/api/school/accounts/dues?session=' + sessionOf(now));

  // ---- the period controls ----
  function shift(n) {
    if (period === 'Day') { const d = new Date(day + 'T00:00:00'); d.setDate(d.getDate() + n); setDay(ymd(d)); }
    else if (period === 'Month') setMonth(monthsFrom(+month.slice(0, 4), +month.slice(5, 7) + n, 1)[0]);
    else if (period === 'Session') { const y = +session.slice(0, 4) + n; setSession(`${y}-${y + 1}`); }
    else if (period === 'Year') setYear(String(+year + n));
    setLimit(100);
  }
  const y0 = +now.slice(0, 4);
  const sessionOptions = sessionNames;
  const yearOptions = [...new Set([...Array.from({ length: 7 }, (_, i) => String(y0 - i)), year])].sort().reverse();
  const title = period === 'Day' ? niceDay(day) : period === 'Month' ? monthName(month) : period === 'Session' ? 'Session ' + session
    : period === 'Year' ? 'Year ' + year : period === 'All time' ? 'All time' : badRange ? 'Pick both dates' : `${niceDay(a)} to ${niceDay(b)}`;

  // ---- filters (applied to the loaded list) ----
  const needle = q.trim().toLowerCase();
  const rows = (tx?.rows || []).filter((r) => (dir === 'All' || r.direction === dir) && (source === 'All' || r.source === source)
    && (mode === 'All' || r.mode === mode)
    && (!needle || [r.who].some((x) => String(x ?? '').toLowerCase().includes(needle))));
  const sum = (list, d) => r2(list.filter((r) => r.direction === d).reduce((t, r) => t + Number(r.amount), 0));
  const totalIn = sum(rows, 'IN'), totalOut = sum(rows, 'OUT'), balance = r2(totalIn - totalOut);
  const filtersOn = dir !== 'All' || source !== 'All' || mode !== 'All' || q;
  const clear = () => { setDir('All'); setSource('All'); setMode('All'); setQ(''); };

  // ---- group by day / month / session for the graph and the table ----
  const spanDays = period === 'Custom' && !badRange ? Math.round((new Date(b) - new Date(a)) / 864e5) : 0;
  const gb = period === 'Day' ? null : period === 'Month' ? 'day' : period === 'Session' || period === 'Year' ? 'month'
    : period === 'All time' ? 'session' : spanDays <= 62 ? 'day' : 'month';
  const keyOf = (r) => (gb === 'day' ? r.date : gb === 'month' ? r.date.slice(0, 7) : sessionOf(r.date));
  let groups = [];
  if (gb) {
    const m = new Map();
    let keys = [];
    if (period === 'Month') keys = Array.from({ length: lastDay(month) }, (_, i) => `${month}-${pad(i + 1)}`);
    else if (period === 'Session') keys = monthsFrom(+session.slice(0, 4), 4, 12);
    else if (period === 'Year') keys = monthsFrom(+year, 1, 12);
    keys.forEach((k) => m.set(k, { income: 0, spend: 0 }));
    rows.forEach((r) => {
      const k = keyOf(r);
      if (!m.has(k)) m.set(k, { income: 0, spend: 0 });
      m.get(k)[r.direction === 'IN' ? 'income' : 'spend'] += Number(r.amount);
    });
    groups = [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))
      .map(([k, v]) => ({ month: k, income: r2(v.income), spend: r2(v.spend), profit: r2(v.income - v.spend) }));
  }
  const groupName = (k) => (gb === 'day' ? dayLabel(k) : gb === 'month' ? monthName(k) : 'Session ' + k);
  const axis = (r) => (gb === 'day' ? String(+r.month.slice(8)) : gb === 'month' ? new Date(+r.month.slice(0, 4), +r.month.slice(5, 7) - 1, 1)
    .toLocaleDateString('en-IN', { month: 'short' }) : r.month.slice(2, 4) + '-' + r.month.slice(7));
  const drill = (k) => {
    if (gb === 'day') { setDay(k); setPeriod('Day'); } else if (gb === 'month') { setMonth(k); setPeriod('Month'); } else { setSession(k); setPeriod('Session'); }
    setLimit(100);
  };
  const byGroup = (d) => {
    const m = {};
    rows.filter((r) => r.direction === d).forEach((r) => { m[r.group] = (m[r.group] || 0) + Number(r.amount); });
    return Object.entries(m).map(([key, total]) => ({ key, total: r2(total) })).sort((x, y) => y.total - x.total);
  };

  // ---- what is still to receive / still to pay (as of today) ----
  const recv = dues?.toReceive, pay = dues?.toPay;
  const people = (list) => (list || []).filter((r) => !needle || [r.name, r.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle)));
  const recvRows = people(recv?.rows), payRows = people(pay?.rows);

  return (
    <>
      <div className="note">
        <b>How to use this page:</b> choose <b>Day, Month, Session or Year</b> below, then use the arrows to move to the next or previous one.
        Green is money you <b>received</b> (student fees), red is money you <b>paid</b> (staff salary and extra expenses).
        The tabs near the bottom show who still has to pay you and whom you still have to pay.
      </div>

      <Card title="Choose the time">
        <div className="row period-bar">
          <Chips value={period} onChange={(p) => { setPeriod(p); setLimit(100); }} options={PERIODS.map((p) => [p])} />
        </div>
        <div className="row period-controls" style={{ marginTop: 12 }}>
          {['Day', 'Month', 'Session', 'Year'].includes(period) && <button type="button" className="ghost small" aria-label="Previous" onClick={() => shift(-1)}>‹ Previous</button>}
          {period === 'Day' && <input className="inline-input" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />}
          {period === 'Month' && <input className="inline-input" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
          {period === 'Session' && <select className="inline-input" value={session} onChange={(e) => setSession(e.target.value)}>{sessionOptions.map((s) => <option key={s} value={s}>Session {s}</option>)}</select>}
          {period === 'Year' && <select className="inline-input" value={year} onChange={(e) => setYear(e.target.value)}>{yearOptions.map((y) => <option key={y}>{y}</option>)}</select>}
          {period === 'Custom' && (
            <>
              <label className="inline-label">From <input className="inline-input" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="inline-label">To <input className="inline-input" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
            </>
          )}
          {['Day', 'Month', 'Session', 'Year'].includes(period) && <button type="button" className="ghost small" aria-label="Next" onClick={() => shift(1)}>Next ›</button>}
          <span className="muted">Quick:</span>
          <button type="button" className="chip small" onClick={() => { setPeriod('Day'); setDay(now); }}>Today</button>
          <button type="button" className="chip small" onClick={() => { setPeriod('Month'); setMonth(now.slice(0, 7)); }}>This month</button>
          <button type="button" className="chip small" onClick={() => { setPeriod('Session'); setSession(sessionOf(now)); }}>This session</button>
        </div>
        <div className="filters" style={{ marginTop: 14, marginBottom: 0 }}>
          <SearchBox value={q} onChange={setQ} placeholder="Search by name or admission no…" />
          <div className="chips">
            {[['All', 'All'], ['IN', 'Money received'], ['OUT', 'Money paid']].map(([k, t]) => (
              <button type="button" key={k} className={'chip' + (dir === k ? ' on' : '')} onClick={() => setDir(k)}>{t}</button>
            ))}
          </div>
          <select className="inline-input" aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="All">All kinds</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="inline-input" aria-label="Paid by" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="All">Any payment type</option>{MODES.map((m) => <option key={m}>{m}</option>)}
          </select>
          {filtersOn && <button type="button" className="ghost small" onClick={clear}><Icon name="x" size={14} /> Clear filters</button>}
        </div>
        <p className="muted" style={{ margin: '10px 0 0' }}>IN = money received, OUT = money paid.{filtersOn && ' Filters are on, so the numbers below only count what matches.'}</p>
      </Card>

      {badRange && <div className="note warning">Choose a From date that is not after the To date.</div>}
      {txError && <div className="note danger">{txError}</div>}
      {tx?.truncated && <div className="note warning">That is a lot of entries, so only the newest 10,000 are shown. Choose a shorter time.</div>}

      <h3 className="period-title">{title}</h3>
      <Stats items={[
        ['Money received', rs(totalIn), 'wallet', 'green'],
        ['Money paid out', rs(totalOut), 'rupee', 'red'],
        [balance >= 0 ? 'Left over (profit)' : 'Short (loss)', rs(Math.abs(balance)), 'check', balance >= 0 ? 'blue' : 'red'],
        ['Entries', rows.length, 'file', 'violet'],
      ]} />
      <Stats items={[
        ['Fees still to receive (today)', recv ? rs(recv.total) : '…', 'users', 'amber'],
        ['Students who owe fees', recv ? recv.count : '…', 'user', 'amber'],
        ['Salary still to pay (this session)', pay ? rs(pay.total) : '…', 'briefcase', 'red'],
        ['Unpaid salary entries', pay ? pay.count : '…', 'clock', 'red'],
      ]} />

      {gb && (
        <Card title={gb === 'day' ? 'Day by day' : gb === 'month' ? 'Month by month' : 'Session by session'}>
          {groups.length === 0 ? <Empty icon="wallet" text="Nothing recorded for this time" /> : (
            <>
              <Chart rows={groups} onPick={drill} label={axis} series={[
                { key: 'income', label: 'Money received', color: 'var(--green)' },
                { key: 'spend', label: 'Money paid out', color: 'var(--red)' },
                { key: 'profit', label: 'Left over', color: 'var(--blue)', kind: 'line' },
              ]} />
              <p className="muted">Click a bar to open that {gb === 'day' ? 'day' : gb === 'month' ? 'month' : 'session'}.</p>
              <Table rows={groups.filter((g) => g.income || g.spend)} empty="Nothing recorded"
                cols={[[gb === 'day' ? 'Date' : gb === 'month' ? 'Month' : 'Session', (g) => <b>{groupName(g.month)}</b>],
                  ['Received', (g) => <span className="money-in">{rs(g.income)}</span>], ['Paid out', (g) => <span className="money-out">{rs(g.spend)}</span>],
                  ['Left over', (g) => <b className={g.profit >= 0 ? 'money-in' : 'money-out'}>{rs(g.profit)}</b>]]}
                actions={(g) => <button className="small ghost" onClick={() => drill(g.month)}>Open</button>} />
            </>
          )}
        </Card>
      )}

      <div className="two-col">
        <Card title={`Where money came from (${title})`}><Bars rows={byGroup('IN')} empty="No money received" /></Card>
        <Card title={`Where money went (${title})`}><Bars rows={byGroup('OUT')} empty="No money paid out" /></Card>
      </div>

      <Card title="Details" tools={(
        <button className="ghost" onClick={() => {
          if (tab === 'Transactions') csv('money-book.csv', rows.map((r) => ({ date: r.date, type: r.direction === 'IN' ? 'Received' : 'Paid', kind: r.source, group: r.group, name: r.who, details: r.detail, paidBy: r.mode, amount: r.amount })));
          else if (tab === 'Fees to receive') csv('fees-to-receive.csv', recvRows.map((r) => ({ student: r.name, class: r.className, admissionNo: r.admissionNo, paidSoFar: r.totalPaid, stillToPay: r.dues, monthsPending: r.pendingMonths.length })));
          else csv('salary-to-pay.csv', payRows.map((r) => ({ name: r.name, designation: r.designation, type: r.category, month: r.month, status: r.status, basicSalary: r.amount })));
        }}><Icon name="download" size={15} /> Export CSV</button>
      )}>
        <Chips value={tab} onChange={setTab} options={[['Transactions', rows.length], ['Fees to receive', recv?.count], ['Salary to pay', pay?.count]]} />
        <div style={{ marginTop: 14 }}>
          {tab === 'Transactions' && (
            <>
              <Table rows={tx ? rows.slice(0, limit) : null} empty={filtersOn ? 'Nothing matches your filters' : 'No money came in or went out in this time'}
                cols={[['Date', (r) => niceDay(r.date)],
                  ['Type', (r) => <Badge tone={r.direction === 'IN' ? 'green' : 'red'}>{r.direction === 'IN' ? 'Received' : 'Paid'}</Badge>],
                  ['Kind', (r) => <Badge tone={SOURCE_TONE[r.source]}>{r.source}</Badge>],
                  ['Name', (r) => <><b>{r.who}</b><small className="muted" style={{ display: 'block' }}>{r.group}</small></>],
                  ['Details', 'detail'], ['Paid by', (r) => r.mode || '-'],
                  ['Amount', (r) => <b className={r.direction === 'IN' ? 'money-in' : 'money-out'}>{r.direction === 'IN' ? '+' : '−'} {rs(r.amount)}</b>]]} />
              {rows.length > limit && <div className="row" style={{ marginTop: 12 }}><button className="ghost" onClick={() => setLimit(limit + 100)}>Show 100 more ({rows.length - limit} left)</button></div>}
              {rows.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>Total received <b className="money-in">{rs(totalIn)}</b> · Total paid <b className="money-out">{rs(totalOut)}</b> · Left over <b>{rs(balance)}</b></p>}
            </>
          )}
          {tab === 'Fees to receive' && (
            <>
              <p className="muted" style={{ marginTop: 0 }}>Students who still owe fees <b>as of today</b> (the dates above do not change this list). Biggest dues first.</p>
              <Table rows={dues ? recvRows : null} empty={recv?.count ? 'No student matches your search' : 'Great! No student has fees due.'}
                cols={[['Student', (r) => <><b>{r.name}</b><small className="muted" style={{ display: 'block' }}>Adm. {r.admissionNo}</small></>],
                  ['Class', 'className'], ['Paid so far', (r) => rs(r.totalPaid)],
                  ['Months not paid', (r) => (r.pendingMonths.length ? <span title={r.pendingMonths.map(monthName).join(', ')}>{r.pendingMonths.length} ({monthName(r.pendingMonths[0])}{r.pendingMonths.length > 1 ? ' …' : ''})</span> : '-')],
                  ['Still to pay', (r) => <b className="money-out">{rs(r.dues)}</b>]]}
                actions={!readOnly && go && (() => <button className="small" onClick={() => go('Fees')}>Take payment</button>)} />
              {recv?.count > 0 && <p className="muted" style={{ marginBottom: 0 }}>{recv.count} students owe <b className="money-out">{rs(recv.total)}</b> in total.</p>}
            </>
          )}
          {tab === 'Salary to pay' && (
            <>
              <p className="muted" style={{ marginTop: 0 }}>Staff whose salary is <b>not entered yet</b> for a month of session {pay?.session || ''}, up to this month. The amount is the basic salary; the real slip may change with leave and deductions.</p>
              <Table rows={dues ? payRows : null} empty={pay?.count ? 'No staff matches your search' : 'All salaries are entered. Nothing to pay.'}
                cols={[['Staff', (r) => <><b>{r.name}</b><small className="muted" style={{ display: 'block' }}>{r.designation}</small></>],
                  ['Type', (r) => <Badge tone={r.category === 'Teaching' ? 'blue' : 'grey'}>{r.category}</Badge>],
                  ['Salary for', (r) => monthName(r.month)],
                  ['Status', (r) => <Badge tone={r.status === 'Overdue' ? 'red' : 'amber'}>{r.status}</Badge>],
                  ['Basic salary', (r) => <b>{rs(r.amount)}</b>]]}
                actions={!readOnly && go && (() => <button className="small" onClick={() => go('Staff')}>Pay salary</button>)} />
              {pay?.count > 0 && <p className="muted" style={{ marginBottom: 0 }}>{pay.count} salary entries are waiting, about <b className="money-out">{rs(pay.total)}</b> in total.</p>}
            </>
          )}
        </div>
      </Card>
    </>
  );
}
