import React, { useEffect, useState } from 'react';
import { api, toast } from './api.js';
import { Badge, DocButtons, Icon, Modal, Table, confirmDelete, rs, run, today, useLoad } from './ui.jsx';

export const MODES = ['Cash', 'UPI', 'Bank transfer', 'Card', 'Cheque'];
const thisMonth = () => today().slice(0, 7);
const n = (x) => Number(x || 0);
/** '2026-12' -> 'December 2026' (so nobody has to read yyyy-mm) */
export const monthName = (ym) => {
  if (!/^\d{4}-\d{2}$/.test(ym || '')) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
const shortMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }); };
/** last 6 months (newest first), never before the joining month */
function recentMonths(joined) {
  const [y, m] = thisMonth().split('-').map(Number);
  const out = [];
  for (let i = 0; i < 6; i += 1) {
    const d = new Date(y, m - 1 - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!joined || ym >= joined.slice(0, 7)) out.push(ym);
  }
  return out;
}
const r2 = (x) => Math.round(x * 100) / 100;   // same rounding as the server
/** Money really paid on a slip. Old slips have no paid amount: they were paid in full. */
const paidOf = (p) => (p.paidAmount == null ? n(p.netPay) : n(p.paidAmount));
/** What is still unpaid from the months before `month` (same rule as the server). Negative = paid in advance. */
export function dueBefore(slips, month) {
  return r2([...(slips || [])].filter((p) => p.salaryMonth < month).sort((a, b) => (a.salaryMonth < b.salaryMonth ? -1 : 1))
    .reduce((run, p) => run + n(p.netPay) - paidOf(p), 0));
}
const stamp = (t) => (t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');

/** The same arithmetic the server uses. The server recalculates when saving, so these always match. */
export function calcSalary(v) {
  const basic = n(v.basic);
  const allowances = n(v.hra) + n(v.da) + n(v.bonus);
  const fixedCuts = n(v.pf) + n(v.tax) + n(v.otherDeduction);
  const perDay = n(v.workingDays) > 0 ? basic / n(v.workingDays) : 0;
  const leaveCut = r2(perDay * n(v.absentDays));
  const gross = basic + allowances;
  const cuts = fixedCuts + leaveCut;
  return { allowances, fixedCuts, perDay: r2(perDay), leaveCut, gross, cuts, net: r2(gross - cuts) };
}

function Money({ label, name, v, set, hint, quick }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="with-prefix"><i>₹</i>
        <input type="number" min="0" step="any" inputMode="decimal" value={v[name]} onChange={(e) => set(name, e.target.value)} placeholder="0" />
      </div>
      {quick && <div className="quick">{quick.map(([text, pct]) => (
        <button type="button" key={text} className="chip small" onClick={() => set(name, String(r2((n(v.basic) * pct) / 100)))}>{text}</button>
      ))}</div>}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function SalaryModal({ staff, readOnly, onClose }) {
  const [list, load] = useLoad(`/api/school/staff/${staff.id}/salaries`);
  const blank = { salaryMonth: thisMonth(), basic: staff.monthlySalary ?? '', hra: '', da: '', bonus: '', pf: '', tax: '', otherDeduction: '',
    workingDays: 30, absentDays: 0, mode: 'Bank transfer', paidOn: today(), remark: '', paidAmount: '', netOverride: '' };
  const [v, setV] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [editSlip, setEditSlip] = useState(null);
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  // exact days worked in the chosen month: days before joining / after the last working day are not paid.
  // 10 days worked in a 30-day month on 30000 = 30000 x 10 / 30 = 10000
  const [preview] = useLoad(v.salaryMonth ? `/api/school/staff/${staff.id}/salary-preview?month=${v.salaryMonth}` : null);
  const fillFrom = (pv) => (pv ? { basic: pv.monthlySalary, workingDays: pv.daysInMonth, absentDays: pv.inactiveDays } : {});
  useEffect(() => {
    if (preview) setV((o) => ({ ...o, ...fillFrom(preview) }));
  }, [preview?.month, preview?.daysInMonth, preview?.inactiveDays, preview?.monthlySalary]);   // eslint-disable-line react-hooks/exhaustive-deps
  const c = calcSalary(v);
  const net = v.netOverride !== '' ? n(v.netOverride) : c.net;
  const netChanged = v.netOverride !== '' && r2(n(v.netOverride)) !== c.net;
  // everything below is worked out live: due from earlier months, what is payable, what is paid now and what stays due
  const carried = dueBefore(list, v.salaryMonth || '9999-99');
  const payable = r2(net + carried);
  const paidNow = v.paidAmount === '' ? payable : n(v.paidAmount);
  const dueLeft = r2(payable - paidNow);
  const paidMonths = new Set((list || []).map((p) => p.salaryMonth));
  const already = paidMonths.has(v.salaryMonth);
  const beforeJoin = staff.joiningDate && v.salaryMonth && v.salaryMonth < staff.joiningDate.slice(0, 7);
  const problem = !v.salaryMonth ? 'Choose the salary month first'
    : already ? `Salary for ${monthName(v.salaryMonth)} is already saved. Delete that entry below if you need to enter it again`
    : beforeJoin ? `${staff.name} joined in ${monthName(staff.joiningDate.slice(0, 7))}, so ${monthName(v.salaryMonth)} is too early`
    : n(v.absentDays) > n(v.workingDays) ? 'Unpaid leave days are more than working days'
    : c.net < 0 ? 'Deductions are more than the salary'
    : n(v.paidAmount) < 0 ? 'Paid amount cannot be negative' : '';

  async function save(e) {
    e.preventDefault();
    if (problem) return toast(problem, true);
    setBusy(true);
    try {
      await api(`/api/school/staff/${staff.id}/salaries`, { method: 'POST', body: {
        salaryMonth: v.salaryMonth, basic: n(v.basic), hra: n(v.hra), da: n(v.da), bonus: n(v.bonus), pf: n(v.pf), tax: n(v.tax),
        otherDeduction: n(v.otherDeduction), workingDays: n(v.workingDays), absentDays: n(v.absentDays), mode: v.mode, paidOn: v.paidOn, remark: v.remark,
        paidAmount: paidNow, netPayOverride: v.netOverride === '' ? null : n(v.netOverride),
      } });
      toast(`${staff.name}: salary for ${monthName(v.salaryMonth)} saved. Paid ${rs(paidNow)}` + (dueLeft > 0 ? `, ${rs(dueLeft)} stays as due for next month` : dueLeft < 0 ? `, ${rs(-dueLeft)} paid in advance` : ''));
      setV({ ...blank, ...fillFrom(preview), salaryMonth: v.salaryMonth }); load();
    } catch (err) { toast(err.message, true); }
    setBusy(false);
  }

  return (
    <Modal title={'Salary: ' + staff.name} onClose={onClose} wide>
      {!readOnly && (
        <form onSubmit={save} className="salary-grid">
          <div className="salary-inputs">
            <div className={'month-banner' + (already ? ' warn' : '')}>
              <Icon name="calendar" size={26} />
              <div>
                <small>You are entering salary for</small>
                <b>{v.salaryMonth ? monthName(v.salaryMonth) : 'Choose a month below'}</b>
              </div>
              {v.salaryMonth && (already ? <Badge tone="amber">Already saved</Badge> : <Badge tone="blue">New entry</Badge>)}
              {carried > 0 && <Badge tone="red">{rs(carried)} due from before</Badge>}
            </div>
            <h4 className="section">1. Which month is this salary for?</h4>
            <div className="month-pick">
              {recentMonths(staff.joiningDate).map((ym) => (
                <button type="button" key={ym} className={'month-chip' + (v.salaryMonth === ym ? ' on' : '') + (paidMonths.has(ym) ? ' paid' : '')}
                  onClick={() => set('salaryMonth', ym)}>
                  <b>{shortMonth(ym)}</b>
                  <small>{!list ? '…' : paidMonths.has(ym) ? '✓ Paid' : 'Not paid yet'}</small>
                </button>
              ))}
            </div>
            <div className="form">
              <label className="field"><span>Or pick another month <em>*</em></span><input type="month" required value={v.salaryMonth} onChange={(e) => set('salaryMonth', e.target.value)} />
                <small>This is the month the work was done, not the day you pay.</small></label>
              <label className="field"><span>Working days <em>*</em></span><input type="number" min="1" max="31" required value={v.workingDays} onChange={(e) => set('workingDays', e.target.value)} /></label>
              <label className="field"><span>Days not paid</span><input type="number" min="0" max="31" step="1" value={v.absentDays} onChange={(e) => set('absentDays', e.target.value)} />
                <small>{preview ? `${preview.activeDays} of ${preview.daysInMonth} days worked in ${monthName(v.salaryMonth)}` + (preview.inactiveDays ? ` (${preview.inactiveDays} days before joining or after the last working day are already counted here). Add unpaid leave on top if any.` : '. Add unpaid leave days here if any.') : 'Unpaid leave days'}</small></label>
            </div>
            <h4 className="section green">2. Earnings</h4>
            <div className="form">
              <Money label="Basic pay" name="basic" v={v} set={set} />
              <Money label="HRA (house rent)" name="hra" v={v} set={set} quick={[['20%', 20], ['40%', 40]]} />
              <Money label="DA (dearness)" name="da" v={v} set={set} quick={[['10%', 10], ['20%', 20]]} />
              <Money label="Bonus" name="bonus" v={v} set={set} />
            </div>
            <h4 className="section red">3. Deductions</h4>
            <div className="form">
              <Money label="PF (provident fund)" name="pf" v={v} set={set} quick={[['12% of basic', 12]]} />
              <Money label="Income tax" name="tax" v={v} set={set} />
              <Money label="Other deduction" name="otherDeduction" v={v} set={set} />
            </div>
            <h4 className="section">4. Payment details</h4>
            <div className="form">
              <Money label="Amount you are paying now" name="paidAmount" v={v} set={set}
                hint={`Leave empty to pay everything (${rs(payable)}). Pay less and the rest stays as due; it is added to next month by itself.`} />
              <div className="quick wide" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <small>Quick:</small>
                <button type="button" className="chip small" onClick={() => set('paidAmount', '')}>Pay everything ({rs(payable)})</button>
                <button type="button" className="chip small" onClick={() => set('paidAmount', String(Math.max(0, net)))}>Only this month ({rs(net)})</button>
                <button type="button" className="chip small" onClick={() => set('paidAmount', String(r2(payable / 2)))}>Half</button>
                <button type="button" className="chip small" onClick={() => set('paidAmount', '0')}>Nothing now</button>
              </div>
              <Money label="Override net salary (optional)" name="netOverride" v={v} set={set}
                hint={netChanged ? `Automatic net is ${rs(c.net)}. This amount is used instead.` : 'Leave empty to use the automatic net salary'} />
              <label className="field"><span>Mode</span><select value={v.mode} onChange={(e) => set('mode', e.target.value)}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label className="field"><span>Date paid</span><input type="date" required value={v.paidOn} onChange={(e) => set('paidOn', e.target.value)} /></label>
              <label className="field"><span>Remark</span><input value={v.remark} onChange={(e) => set('remark', e.target.value)} /></label>
            </div>
          </div>

          <aside className="salary-sum" aria-live="polite">
            <h4>Salary summary</h4>
            <p className="sum-month"><Icon name="calendar" size={14} /> {v.salaryMonth ? monthName(v.salaryMonth) : 'No month chosen'}</p>
            <dl className="sum">
              <div><dt>Basic pay</dt><dd>{rs(n(v.basic))}</dd></div>
              <div><dt>HRA + DA + Bonus</dt><dd>{rs(c.allowances)}</dd></div>
              <div className="strong"><dt>Gross earnings</dt><dd>{rs(c.gross)}</dd></div>
              <div><dt>PF + Tax + Other</dt><dd className="bad">− {rs(c.fixedCuts)}</dd></div>
              <div><dt>Days not paid ({n(v.absentDays)} of {n(v.workingDays)} d × {rs(c.perDay)})</dt><dd className="bad">− {rs(c.leaveCut)}</dd></div>
              <div className="strong"><dt>Total deductions</dt><dd className="bad">− {rs(c.cuts)}</dd></div>
            </dl>
            <div className={'net' + (problem ? ' net-bad' : '')}><small>Net salary for the month{netChanged ? ' (overridden)' : ''}</small><b>{rs(net)}</b></div>
            <dl className="sum">
              <div><dt>Due from earlier months</dt><dd className={carried > 0 ? 'bad' : ''}>{carried < 0 ? '− ' + rs(-carried) + ' (advance)' : rs(carried)}</dd></div>
              <div className="strong"><dt>Total payable now</dt><dd>{rs(payable)}</dd></div>
              <div><dt>You are paying</dt><dd>{rs(paidNow)}</dd></div>
              <div className="strong"><dt>{dueLeft < 0 ? 'Paid in advance' : 'Due left (next month)'}</dt><dd className={dueLeft > 0 ? 'bad' : ''}>{rs(Math.abs(dueLeft))}</dd></div>
            </dl>
            {problem && <p className="err">{problem}</p>}
            <button disabled={busy || !!problem}>{busy ? 'Saving…' : v.salaryMonth ? `Save salary for ${monthName(v.salaryMonth)}` : 'Save salary slip'}</button>
          </aside>
        </form>
      )}
      <h4 className="section">Salary history (month by month)</h4>
      <Table rows={list} empty="No salary entered yet" cols={[['Salary month', (p) => <b>{monthName(p.salaryMonth)}</b>],
        ['Net pay', (p) => <>{rs(p.netPay)}{p.netOverridden && <> <Badge tone="amber">Overridden</Badge></>}</>], ['Due before', (p) => rs(p.carriedDue)], ['Paid', (p) => <b>{rs(paidOf(p))}</b>],
        ['Due after', (p) => (n(p.dueAfter) > 0 ? <b className="bad">{rs(p.dueAfter)}</b> : n(p.dueAfter) < 0 ? <span>{rs(-p.dueAfter)} advance</span> : '-')],
        ['Status', (p) => (n(p.dueAfter) > 0 ? <Badge tone="amber">Part paid</Badge> : <Badge tone="green">Paid</Badge>)],
        ['Date paid', 'paidOn'], ['Saved at', (p) => <small>{stamp(p.createdAt)}</small>]]}
        actions={(p) => (
          <>
            <DocButtons kind="salary" id={p.id} readOnly={readOnly} hasEmail={staff.email} title={`Salary Slip ${monthName(p.salaryMonth)} - ${staff.name}`} />
            {!readOnly && <button className="small ghost" onClick={() => setEditSlip(p)}><Icon name="edit" size={14} /> Edit</button>}
            {!readOnly && <button className="small danger" onClick={async () => {
              if (await confirmDelete(`the ${monthName(p.salaryMonth)} salary entry`) && await run(() => api('/api/school/salaries/' + p.id, { method: 'DELETE' }))) load();
            }}><Icon name="trash" size={14} /></button>}
          </>
        )} />
      {editSlip && <SlipEdit slip={editSlip} onClose={() => setEditSlip(null)} onSaved={() => { setEditSlip(null); load(); }} />}
    </Modal>
  );
}

/** Admin override of a saved salary slip. Later months' dues are worked out again by the server. */
function SlipEdit({ slip, onClose, onSaved }) {
  const [v, setV] = useState({ netPay: String(slip.netPay ?? ''), paid: String(paidOf(slip)), remark: slip.remark || '' });
  const [busy, setBusy] = useState(false);
  async function save(auto) {
    setBusy(true);
    try {
      await api('/api/school/salaries/' + slip.id, { method: 'PUT', body: { netPay: auto || v.netPay === '' ? null : n(v.netPay), paidAmount: n(v.paid), remark: v.remark } });
      toast('Salary entry updated'); onSaved();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }
  const field = (name, label, type = 'number') => (
    <label className="field"><span>{label}</span><input type={type} min="0" step="any" value={v[name]} onChange={(e) => setV({ ...v, [name]: e.target.value })} /></label>
  );
  return (
    <Modal title={`Edit salary: ${monthName(slip.salaryMonth)}`} onClose={onClose}>
      <div className="form">
        {field('netPay', `Net pay${slip.autoNetPay != null ? ` (automatic ${rs(slip.autoNetPay)})` : ''}`)}
        {field('paid', 'Amount paid')}
        {field('remark', 'Remark', 'text')}
        <div className="wide row">
          <button disabled={busy} onClick={() => save(false)}>Save changes</button>
          {slip.autoNetPay != null && <button type="button" className="ghost" disabled={busy} onClick={() => save(true)}>Back to automatic net pay</button>}
        </div>
      </div>
    </Modal>
  );
}
