import React, { useState } from 'react';
import { csv, getYear } from './api.js';
import { Badge, Card, Chips, Empty, Icon, SearchBox, Stats, Table, rs, today, useLoad, LoadState } from './ui.jsx';
import { monthName } from './Salary.jsx';
import { Bars } from './Expenses.jsx';
import { useSessions } from './Sessions.jsx';
import { SlipPrinter } from './SlipPrinter.jsx';

const sessionNow = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-${y + 1}`; };
const MON = (ym) => new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
const compact = (v) => { const a = Math.abs(v); const s = v < 0 ? '-' : ''; return a >= 1e7 ? s + (a / 1e7).toFixed(1) + 'Cr' : a >= 1e5 ? s + (a / 1e5).toFixed(1) + 'L' : a >= 1e3 ? s + (a / 1e3).toFixed(1) + 'k' : s + Math.round(a); };

const COLORS = { income: 'var(--green)', spend: 'var(--red)', profit: 'var(--blue)', added: 'var(--green)', left: 'var(--red)' };

/** Grouped bar chart drawn with SVG. series: [{key, label, color, kind?: 'bar' | 'line'}]. Click a month to pick it. */
export function Chart({ rows, series, money = true, picked, onPick, label }) {
  const W = 720, H = 280, L = 52, R = 12, T = 14, B = 34;
  const vals = rows.flatMap((r) => series.map((s) => Number(r[s.key] || 0)));
  let max = Math.max(...vals, 0), min = Math.min(...vals, 0);
  if (max === 0 && min === 0) max = 1;
  const span = max - min, y = (v) => T + ((max - v) / span) * (H - T - B);
  const bars = series.filter((s) => s.kind !== 'line'), lines = series.filter((s) => s.kind === 'line');
  const slot = (W - L - R) / rows.length, bw = Math.min(22, (slot - 8) / Math.max(bars.length, 1));
  const ticks = [0, 1, 2, 3, 4].map((i) => min + (span * i) / 4);
  const fmt = (v) => (money ? compact(v) : Math.round(v));
  return (
    <div>
      <div className="legend">{series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Chart by month">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{fmt(t)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--muted)" strokeWidth="1" />
        {rows.map((r, i) => {
          const cx = L + slot * i + slot / 2, x0 = cx - (bw * bars.length) / 2;
          return (
            <g key={r.month} style={{ cursor: onPick ? 'pointer' : 'default' }} onClick={() => onPick && onPick(r.month)}>
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill={picked === r.month ? 'var(--blue-bg)' : 'transparent'} />
              {bars.map((s, j) => {
                const v = Number(r[s.key] || 0), top = Math.min(y(v), y(0)), h = Math.max(Math.abs(y(v) - y(0)), v ? 1.5 : 0);
                return <rect key={s.key} x={x0 + j * bw} y={top} width={bw - 2} height={h} rx="3" fill={s.color}><title>{`${monthName(r.month)} · ${s.label}: ${money ? rs(v) : v}`}</title></rect>;
              })}
              {i % Math.ceil(rows.length / 12) === 0 && <text x={cx} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--muted)">{label ? label(r) : MON(r.month)}</text>}
            </g>
          );
        })}
        {lines.map((s) => {
          const pts = rows.map((r, i) => [L + slot * i + slot / 2, y(Number(r[s.key] || 0)), r]);
          return (
            <g key={s.key}>
              <polyline fill="none" stroke={s.color} strokeWidth="2.5" points={pts.map((p) => p[0] + ',' + p[1]).join(' ')} />
              {pts.map((p) => <circle key={p[2].month} cx={p[0]} cy={p[1]} r="3.5" fill={s.color}><title>{`${monthName(p[2].month)} · ${s.label}: ${rs(p[2][s.key])}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Overview() {
  const [session, setSession] = useState(getYear() || sessionNow());
  const { names: sessionNames } = useSessions(session);
  const [month, setMonth] = useState('');
  const [data, , error] = useLoad(`/api/school/reports?session=${session}` + (month ? `&month=${month}` : ''));
  if (!data) return <LoadState error={error} stats />;

  const y0 = Number(sessionNow().slice(0, 4));
  const sessions = sessionNames;
  const rows = data.months.map((m) => ({ ...m, spend: Number(m.salary) + Number(m.expense) }));
  const profit = Number(data.profit);
  const where = month ? monthName(month) : 'session ' + session;
  const none = Number(data.income) === 0 && Number(data.salary) === 0 && Number(data.expense) === 0;
  const pick = (m) => setMonth(m === month ? '' : m);

  return (
    <>
      <Card title="Filter" tools={(
        <>
          <select aria-label="Session" value={session} onChange={(e) => { setSession(e.target.value); setMonth(''); }}>
            {sessions.map((s) => <option key={s} value={s}>Session {s}</option>)}
          </select>
          <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">Whole session</option>
            {data.months.map((m) => <option key={m.month} value={m.month}>{monthName(m.month)}</option>)}
          </select>
        </>
      )}>
        <p className="muted" style={{ margin: 0 }}>
          Showing <b>{where}</b>. <b>Money in</b> = fees received. <b>Money out</b> = salaries paid + extra expenses.
          {' '}<b>Profit</b> = money in − money out. Session = April to March. Click a month in a graph to filter by it.
        </p>
      </Card>

      <Stats items={[
        ['Money received (fees)', rs(data.income), 'wallet', 'green'],
        ['Salaries paid', rs(data.salary), 'briefcase', 'amber'],
        ['Other expenses', rs(data.expense), 'rupee', 'red'],
        [profit >= 0 ? 'Profit' : 'Loss', rs(Math.abs(profit)), 'trend', profit >= 0 ? 'green' : 'red'],
      ]} />
      <Stats items={[
        ['Students added', data.studentsAdded, 'users', 'green'],
        ['Students left', data.studentsLeft, 'logout', 'red'],
        ['Students now (active)', data.activeStudents, 'users', 'blue'],
      ]} />

      {none && <div className="note warning">No fees, salaries or expenses recorded for {where} yet.</div>}

      <Card title="Money in, money out and profit">
        <Chart rows={rows} picked={month} onPick={pick} series={[
          { key: 'income', label: 'Money in (fees)', color: COLORS.income },
          { key: 'spend', label: 'Money out (salary + expenses)', color: COLORS.spend },
          { key: 'profit', label: 'Profit', color: COLORS.profit, kind: 'line' },
        ]} />
      </Card>

      <Card title="Students added and left">
        <Chart rows={rows} money={false} picked={month} onPick={pick} series={[
          { key: 'added', label: 'Added', color: COLORS.added },
          { key: 'left', label: 'Left', color: COLORS.left },
        ]} />
      </Card>

      <div className="two-col">
        <Card title={`Fees received by class (${where})`}>
          <Bars rows={data.incomeByClass} empty="No fees received" />
        </Card>
        <Card title={`Fees received by payment type (${where})`}>
          <Bars rows={data.incomeByMode} empty="No fees received" />
        </Card>
        <Card title={`Salary paid by department (${where})`}>
          <Bars rows={data.salaryByType} empty="No salary paid" />
        </Card>
        <Card title={`Other expenses by type (${where})`}>
          <Bars rows={data.expenseByCategory} empty="No expenses" />
        </Card>
      </div>

      <Card title="Month by month" tools={(
        <button className="ghost" onClick={() => csv(`report-${session}.csv`, rows.map((r) => ({
          month: r.month, moneyIn: r.income, salary: r.salary, expenses: r.expense, profit: r.profit, studentsAdded: r.added, studentsLeft: r.left,
        })))}><Icon name="download" size={15} /> Export CSV</button>
      )}>
        <Table rows={rows} cols={[
          ['Month', (r) => <b>{monthName(r.month)}</b>], ['Money in', (r) => rs(r.income)], ['Salaries', (r) => rs(r.salary)],
          ['Expenses', (r) => rs(r.expense)],
          ['Profit / Loss', (r) => <b style={{ color: Number(r.profit) >= 0 ? 'var(--green)' : 'var(--red)' }}>{rs(r.profit)}</b>],
          ['Added', 'added'], ['Left', 'left'],
        ]} />
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ Fee reports (date range) */

const REPORTS = [
  ['Fees Collection', 'Total received between the two dates, by payment type and class.'],
  ['Fees Record', 'Every receipt between the two dates.'],
  ['Counter & Day Wise', 'Each day, split by payment type (Cash, Online ...).'],
  ['Day Wise', 'Total collected on each day.'],
  ['Day/Month Wise', 'Total collected in each month.'],
  ['Student Wise', 'How much each student paid.'],
  ['Class Wise', 'How much each class paid.'],
  ['Dues Report', 'Students who still have fees pending (as of today).'],
  ['Demand Bill', 'What each student with dues has to pay, month by month (as of today).'],
];
const DUE_REPORTS = ['Dues Report', 'Demand Bill'];

const isoDate = (d) => d.toLocaleDateString('en-CA');
const firstOfMonth = () => today().slice(0, 7) + '-01';
const sessionStart = () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return `${y}-04-01`; };
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return isoDate(d); };
const dayLabel = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const PRESETS = [
  ['Today', () => [today(), today()]],
  ['Last 7 days', () => [daysAgo(6), today()]],
  ['This month', () => [firstOfMonth(), today()]],
  ['Last 30 days', () => [daysAgo(29), today()]],
  ['This session', () => [sessionStart(), today()]],
];

/** Sum `paid` of rows by key. Returns [{ key, total, count, rows }] sorted by key (or by total when byTotal). */
function groupBy(rows, keyOf, byTotal) {
  const map = new Map();
  rows.forEach((r) => {
    const k = keyOf(r);
    const g = map.get(k) || { key: k, total: 0, count: 0, rows: [] };
    g.total += Number(r.paid); g.count += 1; g.rows.push(r);
    map.set(k, g);
  });
  const out = [...map.values()].map((g) => ({ ...g, total: Math.round(g.total * 100) / 100 }));
  return byTotal ? out.sort((a, b) => b.total - a.total) : out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
}

function FeeReports() {
  const [type, setType] = useState('Fees Collection');
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(today());
  const [classId, setClassId] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(() => new Set());   // receipt ids ticked for slip printing
  const [classes] = useLoad('/api/school/classes');
  const dueMode = DUE_REPORTS.includes(type);
  const badRange = !!(from && to && from > to);

  const qs = [from && 'from=' + from, to && 'to=' + to, classId && 'classId=' + classId].filter(Boolean).join('&');
  const [data, , error] = useLoad(dueMode || badRange ? null : '/api/school/reports/fees?' + qs);
  const [overview, , overviewError] = useLoad(dueMode ? '/api/school/fees/overview' : null);

  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? `${c.name} - ${c.section}` : 'No class'; };
  const needle = q.trim().toLowerCase();
  const rows = (data?.rows || []).filter((r) => !needle || [r.name, r.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle)));
  const total = rows.reduce((a, r) => a + Number(r.paid), 0);
  const range = from || to ? `${from ? dayLabel(from) : 'start'} to ${to ? dayLabel(to) : 'today'}` : 'all dates';
  const info = REPORTS.find((r) => r[0] === type)[1];
  const slug = (type + '-' + (from || 'start') + '-to-' + (to || 'end')).toLowerCase().replace(/[^a-z0-9-]+/g, '-');

  const exportBtn = (name, list) => (
    <button className="ghost" onClick={() => csv(name + '.csv', list)}><Icon name="download" size={15} /> Export CSV</button>
  );
  const cut = (n) => Math.round(n * 100) / 100;

  function body() {
    if (dueMode) {
      if (!overview) return <LoadState error={overviewError} />;
      const list = overview.rows
        .filter((r) => Number(r.dues) > 0 && (!classId || String(r.classId) === String(classId))
          && (!needle || [r.name, r.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle))))
        .sort((a, b) => Number(b.dues) - Number(a.dues));
      const sum = list.reduce((a, r) => a + Number(r.dues), 0);
      return (
        <>
          <Stats items={[['Students with dues', list.length, 'users', 'amber'], ['Total pending', rs(sum), 'clock', 'red']]} />
          <Card title={type} tools={exportBtn(slug, list.map((r) => ({
            admissionNo: r.admissionNo, name: r.name, class: className(r.classId), monthlyFee: r.monthlyFee, pendingMonths: (r.pendingMonths || []).join(' '), totalPaid: r.totalPaid, dues: r.dues,
          })))}>
            <Table rows={list} empty="No student has dues" cols={[
              ['Adm no', 'admissionNo'], ['Student', (r) => <b>{r.name}</b>], ['Class', (r) => className(r.classId)],
              ['Monthly fee', (r) => rs(r.monthlyFee)],
              type === 'Demand Bill'
                ? ['Months to pay', (r) => ((r.pendingMonths || []).length ? (r.pendingMonths.map(monthName).join(', ')) : <span className="muted">Old dues only</span>)]
                : ['Months pending', (r) => (r.pendingMonths || []).length],
              ['Paid so far', (r) => rs(r.totalPaid)], ['Dues', (r) => <b className="bad">{rs(r.dues)}</b>],
            ]} />
          </Card>
        </>
      );
    }

    if (badRange) return <div className="note warning">The From date is after the To date. Please fix the dates.</div>;
    if (!data) return <LoadState error={error} stats />;

    const stats = <Stats items={[['Money received', rs(total), 'wallet', 'green'], ['Receipts', rows.length, 'file', 'blue'], ['Discount given', rs(data.discount), 'rupee', 'amber']]} />;
    const empty = <div className="note warning">No fees were received between {range}.</div>;
    const byDay = groupBy(rows, (r) => r.paidOn);
    const byMode = groupBy(rows, (r) => r.mode, true);

    if (type === 'Fees Collection') {
      return (
        <>
          {stats}
          {!rows.length && empty}
          <div className="two-col">
            <Card title="By payment type"><Bars rows={byMode.map((g) => ({ key: g.key, total: g.total }))} empty="No fees received" /></Card>
            <Card title="By class"><Bars rows={groupBy(rows, (r) => r.className, true).map((g) => ({ key: g.key, total: g.total }))} empty="No fees received" /></Card>
          </div>
        </>
      );
    }
    if (type === 'Fees Record') {
      const shownIds = rows.map((r) => r.id);
      const chosen = shownIds.filter((id) => picked.has(id));     // only receipts that are on screen are printed
      const allOn = shownIds.length > 0 && chosen.length === shownIds.length;
      const toggle = (id) => setPicked((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
      return (
        <>
          {stats}
          <Card title="Fees record" tools={exportBtn(slug, rows.map((r) => ({
            receipt: r.receiptNo, date: r.paidOn, admissionNo: r.admissionNo, student: r.name, class: r.className, months: r.fromMonth ? `${r.fromMonth} to ${r.toMonth}` : 'Dues only',
            discount: r.discount, paid: r.paid, duesAfter: r.duesAfter, mode: r.mode, paymentReason: r.paymentReason, remark: r.remark,
          })))}>
            <SlipPrinter ids={chosen} total={shownIds.length} onAll={() => setPicked(new Set(shownIds))} onNone={() => setPicked(new Set())} />
            <Table rows={rows} empty={`No fees received between ${range}`} cols={[
              [<input key="all" type="checkbox" aria-label="Select all receipts" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(shownIds))} />,
                (r) => <input type="checkbox" aria-label={'Select ' + r.receiptNo} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />],
              ['Receipt', 'receiptNo'], ['Date', (r) => dayLabel(r.paidOn)], ['Adm no', 'admissionNo'], ['Student', (r) => <b>{r.name}</b>], ['Class', 'className'],
              ['Months', (r) => (r.fromMonth ? (r.fromMonth === r.toMonth ? monthName(r.fromMonth) : `${monthName(r.fromMonth)} - ${monthName(r.toMonth)}`) : 'Dues only')],
              ['Reason', (r) => r.paymentReason || <span className="muted">-</span>],
              ['Discount', (r) => rs(r.discount)], ['Paid', (r) => <b>{rs(r.paid)}</b>], ['Dues after', (r) => rs(r.duesAfter)], ['Mode', (r) => <Badge tone="blue">{r.mode}</Badge>],
              ['Remark', (r) => (r.remark ? <span title={r.remark}>{r.remark}</span> : <span className="muted">-</span>)],
            ]} />
          </Card>
        </>
      );
    }
    if (type === 'Counter & Day Wise') {
      const modes = byMode.map((g) => g.key).sort();
      const list = byDay.map((g) => {
        const row = { date: g.key, receipts: g.count };
        modes.forEach((m) => { row[m] = cut(g.rows.filter((r) => r.mode === m).reduce((a, r) => a + Number(r.paid), 0)); });
        row.total = g.total;
        return row;
      }).reverse();
      return (
        <>
          {stats}
          <Card title="Counter & day wise collection" tools={exportBtn(slug, list)}>
            <Table rows={list.map((r) => ({ ...r, id: r.date }))} empty={`No fees received between ${range}`} cols={[
              ['Date', (r) => <b>{dayLabel(r.date)}</b>], ['Receipts', 'receipts'],
              ...modes.map((m) => [m, (r) => (r[m] ? rs(r[m]) : <span className="muted">-</span>)]),
              ['Total', (r) => <b>{rs(r.total)}</b>],
            ]} />
          </Card>
        </>
      );
    }
    if (type === 'Day Wise' || type === 'Day/Month Wise') {
      const monthly = type === 'Day/Month Wise';
      const list = (monthly ? groupBy(rows, (r) => r.paidOn.slice(0, 7)) : byDay).reverse();
      const label = (k) => (monthly ? monthName(k) : dayLabel(k));
      return (
        <>
          {stats}
          <Card title={type + ' collection'} tools={exportBtn(slug, list.map((g) => ({ [monthly ? 'month' : 'date']: g.key, receipts: g.count, total: g.total })))}>
            <Table rows={list.map((g) => ({ ...g, id: g.key }))} empty={`No fees received between ${range}`} cols={[
              [monthly ? 'Month' : 'Date', (g) => <b>{label(g.key)}</b>], ['Receipts', 'count'], ['Collected', (g) => <b>{rs(g.total)}</b>],
            ]} />
            {monthly && list.length > 1 && <Chart rows={[...list].reverse().map((g) => ({ month: g.key, total: g.total }))} series={[{ key: 'total', label: 'Collected', color: COLORS.income }]} />}
          </Card>
        </>
      );
    }
    // Student Wise / Class Wise
    const student = type === 'Student Wise';
    const list = student
      ? groupBy(rows, (r) => r.studentId + '|' + r.admissionNo + '|' + r.name + '|' + r.className, true).map((g) => { const [id, adm, name, cls] = g.key.split('|'); return { id, adm, name, cls, ...g }; })
      : groupBy(rows, (r) => r.className, true);
    return (
      <>
        {stats}
        <Card title={type + ' collection'} tools={exportBtn(slug, list.map((g) => (student ? { admissionNo: g.adm, student: g.name, class: g.cls, receipts: g.count, paid: g.total } : { class: g.key, receipts: g.count, paid: g.total })))}>
          <Table rows={list.map((g) => ({ ...g, id: g.id ?? g.key }))} empty={`No fees received between ${range}`} cols={student
            ? [['Adm no', 'adm'], ['Student', (g) => <b>{g.name}</b>], ['Class', 'cls'], ['Receipts', 'count'], ['Paid', (g) => <b>{rs(g.total)}</b>]]
            : [['Class', (g) => <b>{g.key}</b>], ['Receipts', 'count'], ['Paid', (g) => <b>{rs(g.total)}</b>]]} />
        </Card>
      </>
    );
  }

  return (
    <>
      <Card title="Fee reports" tools={null}>
        <Chips options={REPORTS.map((r) => [r[0]])} value={type} onChange={setType} />
        <p className="muted" style={{ margin: '12px 0 0' }}>{info}</p>
      </Card>

      <Card title={dueMode ? 'Filter' : 'Date duration'} tools={(
        <>
          {!dueMode && (
            <>
              <label className="inline-field"><span>From</span><input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="inline-field"><span>To</span><input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
            </>
          )}
          <select aria-label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">All classes</option>
            {(classes || []).map((c) => <option key={c.id} value={c.id}>{c.name} - {c.section}</option>)}
          </select>
        </>
      )}>
        {!dueMode && (
          <div className="chips" style={{ marginBottom: 12 }}>
            {PRESETS.map(([label, fn]) => (
              <button type="button" key={label} className="chip small" onClick={() => { const [a, b] = fn(); setFrom(a); setTo(b); }}>{label}</button>
            ))}
            <button type="button" className="chip small" onClick={() => { setFrom(''); setTo(''); }}>All dates</button>
          </div>
        )}
        <SearchBox value={q} onChange={setQ} placeholder="Search by student name or admission no…" />
        <p className="muted" style={{ margin: '10px 0 0' }}>
          {dueMode ? 'Dues are always counted up to today, so the date duration does not apply here.' : <>Showing fees received from <b>{range}</b>.</>}
        </p>
      </Card>

      {body()}
    </>
  );
}

/** Reports page: the money overview and the fee reports (with a From / To date duration). */
export function Reports() {
  const [tab, setTab] = useState('Overview');
  return (
    <>
      <Chips options={[['Overview'], ['Fee reports']]} value={tab} onChange={setTab} />
      <div style={{ height: 14 }} />
      {tab === 'Overview' ? <Overview /> : <FeeReports />}
    </>
  );
}
