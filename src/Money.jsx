import React, { useState } from 'react';
import { api, csv, followJob, previewPdf, toast } from './api.js';
import { Badge, Card, Chips, DocButtons, Form, Icon, Modal, PASSWORD_RULE, SearchBox, Stats, ImageManager, Table, Upload, confirmDelete, rs, run, today, useLoad, Skeleton, LoadState } from './ui.jsx';
import { MODES, SalaryModal, monthName } from './Salary.jsx';
import { EmailModal, MailKeyCard } from './Email.jsx';
import { Promotion, SessionManager } from './Sessions.jsx';
import { monthParts, splitAmount, studentMonthCharge } from './prorata.js';
import { FamiliesCard, FamilyPanel } from './Family.jsx';
import { ServicesPanel } from './Services.jsx';
import { SlipPrinter } from './SlipPrinter.jsx';
const r2 = (x) => Math.round(x * 100) / 100;
const shortMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }); };
const monthIndex = (ym) => { const [y, m] = ym.split('-').map(Number); return y * 12 + m; };
const REASONS = ['Tuition fee', 'Admission fee', 'Exam fee', 'Annual fee', 'Transport fee', 'Old dues', 'Late fine', 'Other'];
const HEADS = ['Admission Fee', 'Registration Fee', 'Tie/Belt/Diary/ID', 'Maintenance', 'Annual Fee', 'Exam Fee', 'Late Fine'];

function monthsBetween(from, to) {
  const out = [];
  if (!from || !to) return out;
  let [y, m] = from.split('-').map(Number);
  while (out.length < 24) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > to) break;
    out.push(key);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/** pending months that are already over (this month is "due", not "late") */
const lateCount = (months) => (months || []).filter((m) => m < today().slice(0, 7)).length;

export function Fees({ readOnly }) {
  const [data, load, error] = useLoad('/api/school/fees/overview');
  const [classes] = useLoad('/api/school/classes');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('All');
  const [sid, setSid] = useState(null);
  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? `${c.name} - ${c.section}` : ''; };
  if (!data) return <LoadState error={error} stats />;

  const all = data.rows;
  const count = (st) => all.filter((r) => r.status === st).length;
  const needle = q.trim().toLowerCase();
  // instant search: student name or admission no only
  const rows = all.filter((r) => (status === 'All' || r.status === status)
    && (!needle || [r.name, r.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle))));
  const total = Number(data.collected) + Number(data.pending);
  const pct = total > 0 ? Math.round((Number(data.collected) * 100) / total) : 0;

  return (
    <>
      <Stats items={[
        ['Total collected', rs(data.collected), 'wallet', 'green'],
        ['Total pending', rs(data.pending), 'clock', 'red'],
        ['Students with dues', count('Partial') + count('Due'), 'users', 'amber'],
        ['Fully paid students', count('Paid'), 'check', 'blue'],
      ]} />
      <div className="progress-card">
        <div className="row between"><b>Collection progress</b><span className="muted">{pct}% of billed fees received</span></div>
        <div className="progress"><span style={{ width: pct + '%' }} /></div>
      </div>
      <FamiliesCard readOnly={readOnly} onChanged={load} />
      <Card title="Student fees" tools={(
        <button className="ghost" onClick={() => csv('student-fees.csv', rows.map((r) => ({
          admissionNo: r.admissionNo, rollNo: r.rollNo, name: r.name, class: className(r.classId), status: r.status,
          paid: r.totalPaid, dues: r.dues, unbilledMonths: r.pendingMonths.join(' '),
        })))}><Icon name="download" size={15} /> Export CSV</button>
      )}>
        <div className="filters">
          <SearchBox value={q} onChange={setQ} placeholder="Search by student name or admission no…" />
          <Chips value={status} onChange={setStatus} options={[['All', all.length], ['Paid', count('Paid')], ['Partial', count('Partial')], ['Due', count('Due')]]} />
        </div>
        <Table rows={rows} empty={all.length ? 'No student matches your search' : 'No students yet'}
          cols={[['Roll', (r) => r.rollNo || '-'], ['Name', (r) => <b>{r.name}</b>], ['Class', (r) => className(r.classId) || '-'],
            ['Monthly', (r) => rs(r.monthlyFee)], ['Paid', (r) => rs(r.totalPaid)],
            ['Pending', (r) => (Number(r.dues) > 0 ? <b className="bad">{rs(r.dues)}</b> : <span className="muted">-</span>)],
            ['Late months', (r) => lateCount(r.pendingMonths) > 0 ? <Badge tone="red">{lateCount(r.pendingMonths)} late</Badge> : <span className="muted">-</span>],
            ['Status', (r) => <Badge>{r.status}</Badge>]]}
          actions={(r) => <button className="small" onClick={() => setSid(r.studentId)}>{readOnly ? 'View' : Number(r.dues) > 0 ? 'Collect' : 'Open'}</button>} />
      </Card>
      {sid && <FeeModal studentId={sid} classes={classes} readOnly={readOnly} onClose={() => { setSid(null); load(); }} />}
    </>
  );
}

export function FeeModal({ studentId, classes, readOnly, onClose }) {
  const [student, , error] = useLoad('/api/school/students/' + studentId);
  return (
    <Modal title={student ? `Fees: ${student.name}` : 'Student fees'} onClose={onClose} wide>
      {student ? <StudentFees student={student} classes={classes} readOnly={readOnly} onSaved={() => {}} />
        : <LoadState error={error} stats />}
    </Modal>
  );
}


/**
 * Month-by-month fee status for one student (same idea as the month chips in the staff salary screen).
 * Paid = a receipt covers the month and it was paid in full. Part paid = receipt covers it but was not paid in full.
 * Late = month is over and nothing was billed. Due now = this month, not billed yet.
 */
function monthStatuses(f, student) {
  const now = today().slice(0, 7);
  const byMonth = new Map();
  [...f.receipts].reverse().forEach((r) => {            // oldest first, so the newest receipt wins
    if (!r.fromMonth) return;
    monthsBetween(r.fromMonth, r.toMonth).forEach((m) => byMonth.set(m, r));
  });
  const pending = new Set(f.pendingMonths);
  const first = [student.admissionDate?.slice(0, 7), ...byMonth.keys(), ...pending].filter(Boolean).sort()[0];
  const end = student.leftOn ? student.leftOn.slice(0, 7) : now;
  const free = Number(f.monthlyFee) === 0;
  const clear = Number(f.dues) <= 0;
  const out = [];
  if (!first) return out;
  let [y, m] = first.split('-').map(Number);
  for (let guard = 0; guard < 120; guard += 1) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    if (ym > end) break;
    const r = byMonth.get(ym);
    let st;
    if (free) st = { key: 'free', label: 'No fee', tone: 'grey' };
    else if (r) {
      const owed = Number(r.monthsAmount || 0) + Number(r.extrasAmount || 0) - Number(r.discount || 0);
      st = clear || Number(r.paid) >= owed ? { key: 'paid', label: '✓ Paid', tone: 'green' }
        : { key: 'part', label: 'Part paid', tone: 'amber' };
    } else if (ym < now) {
      const late = monthIndex(now) - monthIndex(ym);
      st = { key: 'late', label: `Late · ${late} mo`, tone: 'red' };
    } else st = { key: 'due', label: 'Due now', tone: 'amber' };
    out.push({ ym, ...st, receipt: r });
    if (++m > 12) { m = 1; y += 1; }
  }
  return out;
}

function FeeMonths({ f, student, readOnly, pick, picked }) {
  const [all, setAll] = useState(false);
  const list = monthStatuses(f, student);
  if (!list.length) return null;
  const count = (k) => list.filter((x) => x.key === k).length;
  const late = count('late'), part = count('part'), due = count('due');
  const shown = all ? list : list.slice(-12);
  const bad = late > 0;
  const msg = bad ? `${late} month${late > 1 ? 's' : ''} late`
    : part ? 'Some months are only part paid' : due ? `${monthName(list[list.length - 1].ym)} fee is due` : 'All months are paid';
  return (
    <Card title="Month-by-month fees">
      <div className={'month-banner fee-banner' + (bad ? ' bad' : part || due ? ' warn' : ' ok')}>
        <Icon name="calendar" size={26} />
        <div>
          <small>Fee status</small>
          <b>{msg}</b>
        </div>
        <div className="fee-counts">
          <Badge tone="green">{count('paid')} paid</Badge>
          {part > 0 && <Badge tone="amber">{part} part</Badge>}
          {(late + due) > 0 && <Badge tone="red">{late + due} unpaid</Badge>}
        </div>
      </div>
      <div className="month-pick">
        {shown.map((x) => (
          <button type="button" key={x.ym} disabled={readOnly || x.key === 'paid' || x.key === 'free'}
            className={'month-chip fee-' + x.key + (picked(x.ym) ? ' on' : '')}
            title={x.receipt ? `Receipt R-${x.receipt.schoolId}-${x.receipt.id}, paid on ${x.receipt.paidOn}` : undefined}
            onClick={() => pick(x.ym)}>
            <b>{shortMonth(x.ym)}</b>
            <small>{x.label}</small>
          </button>
        ))}
      </div>
      <div className="row between">
        <span className="muted">{readOnly ? '' : 'Tap unpaid months to fill the From / To month below.'}</span>
        {list.length > 12 && <button type="button" className="ghost small" onClick={() => setAll(!all)}>{all ? 'Show last 12 months' : `Show all ${list.length} months`}</button>}
      </div>
    </Card>
  );
}

function StudentFees({ student, classes, readOnly, onSaved }) {
  const [f, load] = useLoad(student ? `/api/school/students/${student.id}/fees` : null);
  const blank = { fromMonth: '', toMonth: '', monthsOverride: '', discount: '', paid: '', mode: 'Cash', paidOn: today(), paymentReason: '', remark: '' };
  const [editing, setEditing] = useState(null);
  const [v, setV] = useState(blank);
  const [heads, setHeads] = useState(HEADS.map((name) => ({ name, amount: '' })));
  const [busy, setBusy] = useState(false);
  const [rq, setRq] = useState('');
  const [sel, setSel] = useState(() => new Set());   // receipts ticked for slip printing
  if (!f || !student) return <Skeleton rows={3} />;

  const c = classes?.find((x) => x.id === student.classId);
  const months = monthsBetween(v.fromMonth, v.toMonth);
  const monthly = Number(f.monthlyFee);
  // part months (admission or leaving month) are charged by days: joined on the 21st of a 30-day month = 10/30 of the fee
  // transport / hostel joined, left or rejoined during a month are charged by days too
  const services = (f.services || []).map((p) => ({ kind: p.kind, start: p.start, end: p.end, fee: Number(p.fee) }));
  const info = { tuitionNet: Number(f.tuitionNet), freeStudent: f.freeStudent };
  const charge = (ym) => studentMonthCharge(info, services, student, ym);
  const partDays = months.map((ym) => ({ ym, ...dayInfo(ym, student), amount: charge(ym) })).filter((x) => x.active < x.days || Math.abs(x.amount - monthly) > 0.004);
  const monthsAuto = r2(months.reduce((a, ym) => a + charge(ym), 0));
  const overridden = v.monthsOverride !== '' && Number(v.monthsOverride) !== monthsAuto;
  const monthsAmount = v.monthsOverride !== '' ? Number(v.monthsOverride) : monthsAuto;
  // the months amount split into tuition / transport / hostel (an override keeps the transport and hostel shares)
  const autoParts = months.reduce((a, ym) => { const p = monthParts(info, services, student, ym); return [a[0] + p[0], a[1] + p[1], a[2] + p[2]]; }, [0, 0, 0]).map(r2);
  const parts = months.length ? splitAmount(v.monthsOverride !== '' ? Number(v.monthsOverride) : monthsAuto, autoParts) : [0, 0, 0];
  const extras = heads.filter((h) => h.name && Number(h.amount) > 0).map((h) => ({ name: h.name, amount: Number(h.amount) }));
  const extraTotal = extras.reduce((a, h) => a + h.amount, 0);
  // dues that are not part of the months selected now
  const pendingAmount = new Map((f.pendingBreakdown || []).map((b) => [b.month, Number(b.amount)]));
  const previous = r2(Number(f.dues) - months.reduce((a, ym) => a + (pendingAmount.get(ym) || 0), 0));
  const total = previous + monthsAmount + extraTotal - Number(v.discount || 0);
  // every line of this receipt, so the person can see what the money is for
  const lines = [];
  if (months.length) {
    lines.push(['Tuition fee', parts[0]]);
    if (parts[1]) lines.push(['Transport fee', parts[1]]);
    if (parts[2]) lines.push(['Hostel fee', parts[2]]);
  }
  extras.forEach((h) => lines.push([`Other: ${h.name}`, h.amount]));
  if (Math.abs(previous) > 0.004) lines.push(['Dues before this receipt (old dues / balance)', previous]);
  if (Number(v.discount) > 0) lines.push(['Less: discount', -Number(v.discount)]);
  const pickMonth = (ym) => setV((o) => (!o.fromMonth || o.toMonth !== o.fromMonth || ym < o.fromMonth ? { ...o, fromMonth: ym, toMonth: ym } : { ...o, toMonth: ym }));
  const picked = (ym) => !!v.fromMonth && ym >= v.fromMonth && ym <= (v.toMonth || v.fromMonth);
  const input = (name, label, type = 'text') => (
    <label><span>{label}</span><input type={type} min="0" value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} /></label>
  );

  const rneedle = rq.trim().toLowerCase();
  const shownReceipts = !rneedle ? f.receipts : f.receipts.filter((r) => ['R-' + r.schoolId + '-' + r.id, r.paymentReason, r.mode, r.remark, r.paidOn]
    .some((x) => String(x ?? '').toLowerCase().includes(rneedle)));

  const shownIds = shownReceipts.map((r) => r.id);
  const chosenIds = shownIds.filter((id) => sel.has(id));          // only receipts on screen are printed
  const allOn = shownIds.length > 0 && chosenIds.length === shownIds.length;
  const toggleSel = (id) => setSel((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function take() {
    setBusy(true);
    try {
      const r = await api('/api/school/fees', { method: 'POST', body: {
        studentId: student.id, fromMonth: v.fromMonth || null, toMonth: v.toMonth || null, extras,
        monthsAmount: v.monthsOverride !== '' && months.length ? Number(v.monthsOverride) : null,
        discount: Number(v.discount || 0), paid: Number(v.paid || 0), mode: v.mode, paidOn: v.paidOn, paymentReason: v.paymentReason.trim() || null, remark: v.remark,
      } });
      toast('Fee saved');
      setV(blank); setHeads(HEADS.map((name) => ({ name, amount: '' }))); load(); onSaved();
      previewPdf('/api/school/documents/fee/' + r.id, 'fee-receipt.pdf', { title: 'Fee Receipt', emailPath: student.email ? `/api/school/documents/fee/${r.id}/email` : null });
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  return (
    <>
      <div className="fee-grid">
        <Card title="Student">
          <dl>
            {[['Admission no', student.admissionNo], ['Roll no', student.rollNo], ['Name', student.name],
              ['Class', c ? `${c.name} , ${c.section}` : '-'], ['Session', student.session], ['Monthly fee', rs(monthly)],
              ['Transport in monthly fee', Number(f.transportFee) > 0 ? rs(f.transportFee) : 'None'],
              ['Hostel in monthly fee', Number(f.hostelFee) > 0 ? rs(f.hostelFee) : 'None'],
              ['Total paid', rs(f.totalPaid)], ['Current dues', rs(f.dues)]].map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x || '-'}</dd></div>)}
          </dl>
          <p className="muted">Unbilled months: {f.pendingMonths.map(monthName).join(', ') || 'none'}</p>
          {f.itemized && (
            <>
              <h4 className="section">Dues breakdown</h4>
              <table className="items"><tbody>
                {[['Tuition', f.itemized.tuition], ['Transport', f.itemized.transport], ['Hostel', f.itemized.hostel], ['Other / old dues', f.itemized.other]]
                  .map(([k, x]) => <tr key={k}><td>{k}</td><td>{rs(x)}</td></tr>)}
                <tr className="sum"><td>Total dues</td><td>{rs(f.dues)}</td></tr>
              </tbody></table>
            </>
          )}
          <h4 className="section">Brothers &amp; sisters</h4>
          <FamilyPanel student={student} readOnly={readOnly} onChanged={() => { load(); onSaved(); }} />
          <h4 className="section">Transport &amp; hostel</h4>
          <ServicesPanel student={student} readOnly={readOnly} onChanged={(r) => {
            student.transportPointId = r.transport.current?.pointId ?? null; load(); onSaved();
          }} />
        </Card>
        <FeeMonths f={f} student={student} readOnly={readOnly} pick={pickMonth} picked={picked} />
        {!readOnly && (
          <Card title="Fee collection">
            <div className="form">
              {input('fromMonth', 'From month', 'month')}{input('toMonth', 'To month', 'month')}
              <p className="wide">{months.length} month(s), full monthly fee {rs(monthly)} = <b>{rs(monthsAuto)}</b> (automatic)
                {partDays.map((x) => <span key={x.ym}><br /><Badge tone="blue">Part month</Badge> {monthName(x.ym)}: {x.active < x.days ? `${x.active} of ${x.days} days enrolled` : 'transport / hostel changed this month'} = {rs(x.amount)}</span>)}
              </p>
              {lines.length > 0 && (
                <div className="wide">
                  <table className="items"><thead><tr><th>Charges in this receipt</th><th>Amount</th></tr></thead><tbody>
                    {lines.map(([k, x]) => <tr key={k}><td>{k}</td><td>{x < 0 ? '-' + rs(-x) : rs(x)}</td></tr>)}
                    <tr className="sum"><td>Total to pay</td><td>{rs(total)}</td></tr>
                  </tbody></table>
                </div>
              )}
              {months.length > 0 && (
                <label><span>Months amount (override)</span>
                  <input type="number" min="0" step="any" placeholder={String(monthsAuto)} value={v.monthsOverride} onChange={(e) => setV({ ...v, monthsOverride: e.target.value })} />
                  <small>{overridden ? <b className="bad">Changed from the automatic {rs(monthsAuto)}</b> : 'Leave empty to use the automatic amount'}</small>
                </label>
              )}
              {heads.map((h, i) => (
                <label key={i}>
                  {i < HEADS.length ? <span>{h.name}</span> : (
                    <input placeholder="Fee name" value={h.name} onChange={(e) => setHeads(heads.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  )}
                  <input type="number" min="0" value={h.amount} onChange={(e) => setHeads(heads.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                </label>
              ))}
              <button type="button" className="ghost" onClick={() => setHeads([...heads, { name: '', amount: '' }])}>+ Other fee</button>
              {input('discount', 'Discount', 'number')}
            </div>
            <div className="totals">
              <div><small>Previous dues</small><b>{rs(previous)}</b></div>
              <div className="yellow"><small>Total</small><b>{rs(total)}</b></div>
              <div className="red"><small>Dues after payment</small><b>{rs(total - Number(v.paid || 0))}</b></div>
            </div>
            <div className="form">
              {input('paid', 'Paid now', 'number')}
              <label><span>Payment mode</span><select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}>
                {MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
              {input('paidOn', 'Date', 'date')}
              <label><span>Payment reason</span>
                <input list="fee-reasons" maxLength={200} placeholder="e.g. Tuition fee, Exam fee, Old dues" value={v.paymentReason}
                  onChange={(e) => setV({ ...v, paymentReason: e.target.value })} />
                <datalist id="fee-reasons">{REASONS.map((x) => <option key={x} value={x} />)}</datalist>
              </label>
              {input('remark', 'Remark')}
              <div className="wide"><button disabled={busy} onClick={take}>Take fee + Show receipt</button></div>
            </div>
          </Card>
        )}
      </div>
      <Card title="Receipts" tools={f.receipts.length > 0 && <SearchBox value={rq} onChange={setRq} placeholder="Search receipt no, reason, mode or remark…" />}>
        {f.receipts.length > 0 && (
          <SlipPrinter ids={chosenIds} total={shownIds.length} onAll={() => setSel(new Set(shownIds))} onNone={() => setSel(new Set())}
            hint="Tick the receipts you want to print in the table below." />
        )}
        <Table rows={shownReceipts} empty={f.receipts.length ? 'No receipt matches your search' : 'No payments yet'} cols={[
          [<input key="all" type="checkbox" aria-label="Select all receipts" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(shownIds))} />,
            (r) => <input type="checkbox" aria-label={'Select receipt ' + r.id} checked={sel.has(r.id)} onChange={() => toggleSel(r.id)} />],
          ['Receipt', (r) => <>{'R-' + r.schoolId + '-' + r.id}{r.payGroup && <> <Badge tone="violet">Family</Badge></>}</>], ['Date', 'paidOn'],
          ['Reason', (r) => r.paymentReason || <span className="muted">-</span>],
          ['Remark', (r) => (r.remark ? <span title={r.remark}>{r.remark}</span> : <span className="muted">-</span>)],
          ['Months', (r) => (r.fromMonth ? (r.fromMonth === r.toMonth ? monthName(r.fromMonth) : `${monthName(r.fromMonth)} to ${monthName(r.toMonth)}`) : '-')],
          ['Months amount', (r) => (r.fromMonth ? <>{rs(r.monthsAmount)}{r.monthsAutoAmount != null && Number(r.monthsAutoAmount) !== Number(r.monthsAmount) && <> <Badge tone="amber">Overridden</Badge></>}
            {r.tuitionAmount != null && <small className="muted block">Tuition {rs(r.tuitionAmount)}{Number(r.transportAmount) > 0 && <> · Transport {rs(r.transportAmount)}</>}{Number(r.hostelAmount) > 0 && <> · Hostel {rs(r.hostelAmount)}</>}</small>}</> : '-')],
          ['Other heads', (r) => { const e = receiptExtras(r); return e.length ? <small>{e.map((x) => `${x.name} ${rs(x.amount)}`).join(' · ')}</small> : <span className="muted">-</span>; }],
          ['Paid', (r) => rs(r.paid)],
          ['Dues after', (r) => rs(r.duesAfter)], ['Mode', 'mode']]}
          actions={(r) => (
            <>
              <DocButtons kind="fee" id={r.id} readOnly={readOnly} hasEmail={student.email} title="Fee Receipt" />
              {r.payGroup && <button className="small ghost" onClick={() => previewPdf('/api/school/documents/feegroup/' + r.id, 'family-fee-receipt.pdf', {
                title: 'Family Fee Receipt', emailPath: !readOnly && student.email ? `/api/school/documents/feegroup/${r.id}/email` : null })}>Family receipt</button>}
              {!readOnly && <button className="small ghost" onClick={() => setEditing(r)}><Icon name="edit" size={14} /> Edit</button>}
              {!readOnly && <button className="small danger" onClick={async () => {
                if (await confirmDelete('this receipt') && await run(() => api('/api/school/fees/' + r.id, { method: 'DELETE' }))) { load(); onSaved(); }
              }}>Delete</button>}
            </>
          )} />
      </Card>
      {editing && <ReceiptEdit receipt={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); onSaved(); }} />}
    </>
  );
}

/** Other fee heads (exam fee, ...) saved on a receipt. */
function receiptExtras(r) {
  try { const x = JSON.parse(r.extrasJson || '[]'); return Array.isArray(x) ? x.filter((e) => Number(e.amount) > 0) : []; } catch { return []; }
}

/** Days a student was enrolled in a month (for the "part month" note). */
function dayInfo(ym, student) {
  const [y, m] = ym.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const first = `${ym}-01`, last = `${ym}-${String(days).padStart(2, '0')}`;
  const start = student.admissionDate && student.admissionDate > first ? student.admissionDate : first;
  const end = student.leftOn && student.leftOn < last ? student.leftOn : last;
  return { days, active: start > end ? 0 : Number(end.slice(8, 10)) - Number(start.slice(8, 10)) + 1 };
}

/** Admin override of a saved receipt: months amount, discount, paid amount, remark. Dues are worked out again by the server. */
function ReceiptEdit({ receipt, onClose, onSaved }) {
  const [v, setV] = useState({ monthsAmount: receipt.fromMonth ? String(receipt.monthsAmount) : '', discount: String(receipt.discount ?? 0), paid: String(receipt.paid ?? 0), paymentReason: receipt.paymentReason || '', remark: receipt.remark || '' });
  const [busy, setBusy] = useState(false);
  async function save(resetMonths) {
    setBusy(true);
    try {
      await api('/api/school/fees/' + receipt.id, { method: 'PUT', body: {
        monthsAmount: !receipt.fromMonth || resetMonths || v.monthsAmount === '' ? null : Number(v.monthsAmount),
        discount: Number(v.discount || 0), paid: Number(v.paid || 0), paymentReason: v.paymentReason, remark: v.remark } });
      toast('Receipt updated'); onSaved();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  const field = (name, label, type = 'number') => (
    <label className="field"><span>{label}</span><input type={type} min="0" step="any" value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} /></label>
  );
  return (
    <Modal title={`Edit receipt R-${receipt.schoolId}-${receipt.id}`} onClose={onClose}>
      <div className="form">
        {receipt.fromMonth && field('monthsAmount', `Months amount (automatic ${rs(receipt.monthsAutoAmount ?? receipt.monthsAmount)})`)}
        {field('discount', 'Discount')}
        {field('paid', 'Paid')}
        {field('paymentReason', 'Payment reason', 'text')}
        {field('remark', 'Remark', 'text')}
        <div className="wide row">
          <button disabled={busy} onClick={() => save(false)}>Save changes</button>
          {receipt.fromMonth && <button type="button" className="ghost" disabled={busy} onClick={() => save(true)}>Back to automatic amount</button>}
        </div>
      </div>
    </Modal>
  );
}

// ---------------- staff and salary ----------------

const staffFields = [
  { section: 'Job details' },
  { name: 'name', label: 'Full name', required: true, placeholder: 'e.g. Anita Sharma' },
  { name: 'category', label: 'Staff type', type: 'select', options: ['Teaching', 'Non-teaching'], required: true },
  { name: 'designation', label: 'Designation / subject', required: true, placeholder: 'e.g. Maths Teacher, Clerk' },
  { name: 'joiningDate', label: 'Joining date', type: 'date', required: true, hint: 'Salary of the joining month is counted from this day' },
  { name: 'leftOn', label: 'Last working day', type: 'date', hint: 'Leave empty while still working. Salary is paid only for the days between joining and this date' },
  { name: 'monthlySalary', label: 'Basic monthly salary (₹)', type: 'number', required: true, hint: 'Used as the starting Basic Pay when you make a salary slip' },
  { section: 'Contact' },
  { name: 'phone', label: 'Phone', pattern: '[0-9+\\- ]{10,15}', placeholder: '10-digit mobile', title: '10 to 15 digits' },
  { name: 'email', label: 'Email', type: 'email', hint: 'Salary slips can be emailed here' },
  { name: 'address', label: 'Address', wide: true },
  { section: 'Personal details (optional)' },
  { name: 'gender', label: 'Gender', type: 'select', options: ['Male', 'Female', 'Other'] },
  { name: 'dob', label: 'Date of birth', type: 'date' }, { name: 'fatherName', label: 'Father / spouse name' },
  { name: 'qualification', label: 'Qualification' }, { name: 'experience', label: 'Experience (years)' },
  { section: 'Bank and ID (optional)' },
  { name: 'bankName', label: 'Bank name' }, { name: 'bankAccount', label: 'Account number' }, { name: 'ifsc', label: 'IFSC code' },
  { name: 'panNo', label: 'PAN' }, { name: 'aadhaarNo', label: 'Aadhaar no', pattern: '\\d{12}', title: '12 digits' },
];
const STAFF_CORE = ['name', 'category', 'designation', 'joiningDate', 'leftOn', 'monthlySalary', 'email', 'phone'];
const STAFF_DETAILS = staffFields.filter((f) => f.name && !STAFF_CORE.includes(f.name)).map((f) => f.name);

export function Staff({ readOnly }) {
  const [list, load] = useLoad('/api/school/staff');
  const [edit, setEdit] = useState(null);
  const [salary, setSalary] = useState(null);
  const [mailTo, setMailTo] = useState(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('All');
  const all = list || [];
  const count = (t) => all.filter((x) => x.category === t).length;
  const payroll = all.reduce((a, x) => a + Number(x.monthlySalary || 0), 0);
  const needle = q.trim().toLowerCase();
  const rows = list?.filter((x) => (type === 'All' || x.category === type)
    && (!needle || [x.name, x.designation, x.email, x.phone].some((f) => String(f ?? '').toLowerCase().includes(needle))));
  return (
    <>
      <Stats items={[['Total staff', all.length, 'briefcase', 'blue'], ['Teaching', count('Teaching'), 'book', 'violet'],
        ['Non-teaching', count('Non-teaching'), 'users', 'amber'], ['Monthly basic payroll', rs(payroll), 'wallet', 'green']]} />
      <Card title="Staff and teachers" tools={!readOnly && <button onClick={() => setEdit({ joiningDate: today() })}><Icon name="plus" size={16} /> Add staff</button>}>
        <div className="filters">
          <SearchBox value={q} onChange={setQ} placeholder="Search by name or designation…" />
          <Chips value={type} onChange={setType} options={[['All', all.length], ['Teaching', count('Teaching')], ['Non-teaching', count('Non-teaching')]]} />
        </div>
        <Table rows={rows} empty={all.length ? 'No staff matches your search' : 'No staff added yet. Click “Add staff” to begin.'}
          cols={[['Name', (x) => <b>{x.name}</b>], ['Type', (x) => <Badge tone={x.category === 'Teaching' ? 'blue' : 'grey'}>{x.category}</Badge>],
            ['Designation', 'designation'], ['Joined', 'joiningDate'], ['Basic salary', (x) => rs(x.monthlySalary)], ['Phone', (x) => x.phone || '-']]}
          actions={(x) => (
            <>
              <button className="small" onClick={() => setSalary(x)}><Icon name="wallet" size={14} /> Salary</button>
              {!readOnly && <button className="small ghost" title={x.email ? 'Send an email to ' + x.email : 'No email saved'} onClick={() => (x.email ? setMailTo({ type: 'STAFF', ids: [x.id], label: x.name, email: x.email }) : toast(x.name + ' has no email address. Add it with Edit first', true))}><Icon name="mail" size={14} /> Email</button>}
              <button className="small ghost" onClick={() => setEdit({ ...x, ...x.details })}><Icon name={readOnly ? 'eye' : 'edit'} size={14} /> {readOnly ? 'Details' : 'Edit'}</button>
              {!readOnly && <button className="small danger" aria-label={'Delete ' + x.name} onClick={async () => {
                if (await confirmDelete(x.name) && await run(() => api('/api/school/staff/' + x.id, { method: 'DELETE' }), 'Staff member and all salary records deleted')) load();
              }}><Icon name="trash" size={14} /></button>}
            </>
          )} />
      </Card>
      {edit && (
        <Modal title={edit.id ? edit.name : 'Add staff member'} onClose={() => setEdit(null)} wide>
          {readOnly ? (
            <dl>{staffFields.filter((f) => f.name && edit[f.name]).map((f) => <div key={f.name}><dt>{f.label}</dt><dd>{edit[f.name]}</dd></div>)}</dl>
          ) : (
            <>
              {edit.id && <Upload label="Photo " path={`/api/school/staff/${edit.id}/photo`} onDone={load} />}
              <Form fields={staffFields} initial={edit} submit={edit.id ? 'Save changes' : 'Add staff member'} onSubmit={async (v) => {
                const body = { details: {} };
                STAFF_CORE.forEach((k) => { body[k] = v[k] === '' ? null : v[k]; });
                STAFF_DETAILS.forEach((k) => { if (v[k]) body.details[k] = String(v[k]); });
                await api('/api/school/staff' + (edit.id ? '/' + edit.id : ''), { method: edit.id ? 'PUT' : 'POST', body });
                toast(edit.id ? 'Staff details updated' : `${v.name} added to staff`); setEdit(null); load();
              }} />
            </>
          )}
        </Modal>
      )}
      {mailTo && <EmailModal to={mailTo} onClose={() => setMailTo(null)} />}
      {salary && <SalaryModal staff={salary} readOnly={readOnly} onClose={() => setSalary(null)} />}
    </>
  );
}

// ---------------- settings and account ----------------

export function SchoolSettings({ readOnly }) {
  const [s, load] = useLoad('/api/school/profile');
  if (!s) return <Skeleton rows={3} />;
  return (
    <>
      <Card title="School details (shown on every document and email)">
        <ImageManager url={s.logoUrl} uploadPath="/api/school/logo" removePath="/api/school/logo" readOnly={readOnly} onDone={load} />
        <dl>{[['Name', s.name], ['Registration no', s.registrationNo], ['Address', s.address], ['Phone', s.phone], ['Email', s.email],
          ['Principal', s.principalName], ['Website', s.website]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '-'}</dd></div>)}</dl>
        <p className="muted">To change these details, contact the superadmin.</p>
      </Card>
      <Promotion readOnly={readOnly} />
      <SessionManager readOnly={readOnly} />
      <MailKeyCard readOnly={readOnly} />
    </>
  );
}

export function Account({ onChanged, email }) {
  return (
    <Card title="Change password">
      <p className="muted" style={{ marginTop: 0 }}>The OTP is sent to your own email{email ? <> (<b>{email}</b>)</> : ''}.</p>
      <button className="ghost" onClick={() => run(() => api('/api/auth/password/otp', { method: 'POST' }))}>1. Send OTP</button>
      <Form submit="2. Change password"
        fields={[{ name: 'currentPassword', label: 'Current password', type: 'password', required: true },
          { name: 'otp', label: 'OTP', required: true, maxLength: 6 },
          { name: 'newPassword', label: 'New password', type: 'password', required: true, ...PASSWORD_RULE }]}
        onSubmit={async (v) => { const r = await api('/api/auth/password/change', { method: 'POST', body: v }); toast(r.message); onChanged(); }} />
    </Card>
  );
}
