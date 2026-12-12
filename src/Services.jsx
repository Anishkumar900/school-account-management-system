import React, { useEffect, useState } from 'react';
import { api, toast } from './api.js';
import { Badge, Icon, Table, confirmDelete, rs, today, useLoad } from './ui.jsx';
import { studentMonthCharge } from './prorata.js';

const LABEL = { TRANSPORT: 'Transport', HOSTEL: 'Hostel' };
const r2 = (x) => Math.round(x * 100) / 100;
const niceDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }); };

/**
 * Transport and hostel of one student: add, remove and rejoin on any date.
 * Before anything is saved, the screen shows the new monthly fee and how the unbilled dues change (worked out here, instantly).
 * After saving, the server's recalculated numbers replace everything on screen. onChanged gets the new state.
 */
export function ServicesPanel({ student, readOnly, onChanged }) {
  const [st, setSt] = useState(null);
  const [points] = useLoad('/api/school/transport-points');
  const [form, setForm] = useState(null);       // { kind, mode: 'join' | 'leave', pointId, fee, date }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    setSt(null);
    api(`/api/school/students/${student.id}/services`).then((d) => on && setSt(d)).catch((e) => toast(e.message, true));
    return () => { on = false; };
  }, [student.id]);

  if (!st || !points) return <p className="muted">Loading transport and hostel…</p>;

  const kindKey = (k) => (k === 'TRANSPORT' ? 'transport' : 'hostel');
  const info = { tuitionNet: Number(st.tuitionNet), freeStudent: st.freeStudent };
  const periods = st.periods.map((p) => ({ kind: p.kind, start: p.start, end: p.end, fee: Number(p.fee) }));

  // what the bill would look like with the change in the open form
  let preview = null;
  if (form) {
    const open = periods.find((p) => p.kind === form.kind && !p.end);
    const fee = form.kind === 'TRANSPORT' ? Number(points.find((p) => String(p.id) === String(form.pointId))?.fee || 0) : Number(form.fee || 0);
    let next = null;
    if (form.mode === 'join' && form.date && (form.kind === 'HOSTEL' ? fee > 0 : form.pointId)) next = [...periods, { kind: form.kind, start: form.date, end: null, fee }];
    if (form.mode === 'leave' && form.date && open) next = periods.map((p) => (p === open ? { ...p, end: form.date } : p));
    if (next) {
      const delta = (st.pendingMonths || []).reduce((a, ym) => a + studentMonthCharge(info, next, student, ym) - studentMonthCharge(info, periods, student, ym), 0);
      const now = Number(st.monthlyFee);
      const change = st.freeStudent ? 0 : form.mode === 'join' ? fee : -(open?.fee || 0);
      preview = { monthlyBefore: now, monthlyAfter: r2(now + change), delta: r2(delta), duesBefore: Number(st.dues), duesAfter: r2(Number(st.dues) + delta) };
    }
  }

  const startForm = (kind, mode) => {
    const sum = st[kindKey(kind)];
    const last = sum.last;
    const lastPointOk = last?.pointId && points.some((p) => p.id === last.pointId && p.active);
    setForm({ kind, mode, date: today(), pointId: mode === 'join' && lastPointOk ? String(last.pointId) : '', fee: mode === 'join' && kind === 'HOSTEL' && last ? String(last.fee) : '' });
  };

  // every change answers with the recalculated state: show it at once
  const call = async (path, opts) => {
    try {
      const r = await api(path, opts);
      toast(r.message);
      setSt(r);
      onChanged?.(r);
      return true;
    } catch (e) { toast(e.message, true); return false; }
  };

  const save = async () => {
    const k = kindKey(form.kind);
    const body = form.mode === 'join'
      ? { from: form.date, ...(form.kind === 'TRANSPORT' ? { pointId: Number(form.pointId) } : { fee: Number(form.fee) }) }
      : { on: form.date };
    setBusy(true);
    if (await call(`/api/school/students/${student.id}/services/${k}/${form.mode}`, { method: 'POST', body })) setForm(null);
    setBusy(false);
  };

  const remove = async (p) => {
    if (!(await confirmDelete('this entry'))) return;
    await call(`/api/school/students/${student.id}/services/periods/${p.id}`, { method: 'DELETE' });
  };

  const row = (kind) => {
    const sum = st[kindKey(kind)];
    const cur = sum.current, last = sum.last;
    return (
      <div className={'svc ' + (sum.active ? 'on' : '')} key={kind}>
        <div className="svc-main">
          <b>{LABEL[kind]}</b>{' '}
          {sum.active ? <Badge tone="green">On</Badge> : last ? <Badge tone="grey">Left</Badge> : <Badge tone="grey">Not enrolled</Badge>}
          <small>
            {sum.active
              ? <>{kind === 'TRANSPORT' ? `${cur.pointName || 'Pickup point'} · ` : ''}{rs(cur.fee)}/month · since {niceDate(cur.start)}</>
              : last ? <>Last: {kind === 'TRANSPORT' && last.pointName ? `${last.pointName} · ` : ''}{rs(last.fee)}/month, {niceDate(last.start)} to {niceDate(last.end)}</> : 'Not using it'}
          </small>
        </div>
        {!readOnly && (
          <div className="row">
            {sum.active
              ? <button className="small ghost" onClick={() => startForm(kind, 'leave')}><Icon name="x" size={14} /> Remove</button>
              : <button className="small" onClick={() => startForm(kind, 'join')}><Icon name="plus" size={14} /> {last ? 'Rejoin' : 'Add'}</button>}
          </div>
        )}
      </div>
    );
  };

  const join = form?.mode === 'join';
  const ready = form && form.date && (!join || (form.kind === 'TRANSPORT' ? form.pointId : Number(form.fee) > 0));

  return (
    <>
      <p className="lead small-text">Monthly fee now <b>{rs(st.monthlyFee)}</b> · dues <b>{rs(st.dues)}</b>. Months already billed keep their receipts; unbilled months follow the dates below.</p>
      <div className="svc-list">{['TRANSPORT', 'HOSTEL'].map(row)}</div>

      {form && (
        <div className="svc-form">
          <h4>{form.mode === 'join' ? (st[kindKey(form.kind)].last ? 'Rejoin' : 'Add') : 'Remove'} {LABEL[form.kind].toLowerCase()}</h4>
          <div className="form">
            {join && form.kind === 'TRANSPORT' && (
              <label><span>Pickup point</span>
                <select value={form.pointId} onChange={(e) => setForm({ ...form, pointId: e.target.value })}>
                  <option value="">Choose…</option>
                  {points.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} - {rs(p.fee)}/month</option>)}
                </select>
              </label>
            )}
            {join && form.kind === 'HOSTEL' && (
              <label><span>Monthly hostel fee</span>
                <input type="number" min="0" step="any" placeholder="e.g. 3000" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
              </label>
            )}
            <label><span>{join ? 'Starts on' : 'Last day of service'}</span>
              <input type="date" value={form.date} min={student.admissionDate || undefined} max={today()} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              <small>{join ? 'The day the service begins. It can be a past day.' : 'The student is charged up to and including this day.'}</small>
            </label>
          </div>
          {preview && (
            <div className="svc-preview">
              <div><span>Monthly fee</span><b>{rs(preview.monthlyBefore)} → {rs(preview.monthlyAfter)}</b></div>
              <div><span>Unbilled dues</span><b>{rs(preview.duesBefore)} → {rs(preview.duesAfter)}</b>
                {preview.delta !== 0 && <em className={preview.delta > 0 ? 'up' : 'down'}>{preview.delta > 0 ? '+' : '-'}{rs(Math.abs(preview.delta))}</em>}</div>
              {(st.pendingMonths || []).length > 0 && <small className="muted">Worked out for {st.pendingMonths.length} unbilled month(s) from {monthLabel(st.pendingMonths[0])}.</small>}
            </div>
          )}
          <div className="row">
            <button disabled={!ready || busy} onClick={save}><Icon name="check" size={14} /> Confirm</button>
            <button className="ghost" data-allow onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      {st.periods.length > 0 && (
        <>
          <h4 className="section">History</h4>
          <Table rows={[...st.periods].sort((a, b) => b.start.localeCompare(a.start))} empty="" cols={[
            ['Service', (p) => LABEL[p.kind]],
            ['Detail', (p) => (p.kind === 'TRANSPORT' ? p.pointName || '-' : 'Hostel')],
            ['Fee / month', (p) => rs(p.fee)],
            ['From', (p) => niceDate(p.start)],
            ['To', (p) => (p.end ? niceDate(p.end) : <Badge tone="green">Still on</Badge>)],
            ...(readOnly ? [] : [['', (p) => <button className="small ghost" onClick={() => remove(p)} aria-label="Delete entry"><Icon name="trash" size={14} /></button>]]),
          ]} />
        </>
      )}
    </>
  );
}
