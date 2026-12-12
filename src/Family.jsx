import React, { useEffect, useState } from 'react';
import { api, confirmBox, previewPdf, toast } from './api.js';
import { Badge, Card, Modal, SearchBox, Skeleton, Table, rs, run, today, useLoad } from './ui.jsx';
import { MODES } from './Salary.jsx';
import { searchStudents } from './GlobalSearch.jsx';

const REASONS = ['Tuition fee', 'Admission fee', 'Exam fee', 'Annual fee', 'Transport fee', 'Old dues', 'Late fine', 'Other'];
const r2 = (x) => Math.round(x * 100) / 100;
const num = (x) => Number(x || 0);

/** Dues split by what they are for. other = old dues from before this system + what is left unpaid on earlier receipts. */
export function DuesItems({ items }) {
  if (!items) return null;
  const parts = [['Tuition', items.tuition, 'blue'], ['Transport', items.transport, 'violet'], ['Hostel', items.hostel, 'amber'], ['Other / old dues', items.other, 'grey']]
    .filter(([, v]) => Math.abs(num(v)) > 0.004);
  if (!parts.length) return <span className="muted">No dues</span>;
  return (
    <span className="dues-items">
      {parts.map(([k, v, tone]) => <Badge key={k} tone={tone}>{k} {rs(v)}</Badge>)}
    </span>
  );
}

/** Choose brothers / sisters to link. With anchor = this student is one of them. With familyId = add to that family. */
export function LinkSiblingsModal({ anchor, familyId, onClose, onDone }) {
  const [students] = useLoad('/api/school/students');
  const [classes] = useLoad('/api/school/classes');
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [pick, setPick] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? `${c.name} - ${c.section}` : ''; };
  const all = (students || []).filter((s) => !anchor || s.id !== anchor.id);
  const shown = (q.trim() ? searchStudents(all, q) : all).slice(0, 80);
  const need = familyId || anchor ? 1 : 2;
  const toggle = (id) => setPick((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function save() {
    setBusy(true);
    const ok = await run(() => (familyId
      ? api(`/api/school/families/${familyId}/students`, { method: 'POST', body: { studentIds: [...pick] } })
      : api('/api/school/families', { method: 'POST', body: { name: name.trim() || null, studentIds: [...(anchor ? [anchor.id] : []), ...pick] } })),
    'Brothers and sisters linked');
    setBusy(false);
    if (ok) { onDone?.(); onClose(); }
  }

  return (
    <Modal title={familyId ? 'Add a brother or sister' : anchor ? `Link brothers and sisters of ${anchor.name}` : 'Link brothers and sisters'} onClose={onClose}>
      {!familyId && (
        <label className="field"><span>Family name (optional)</span>
          <input value={name} maxLength={150} placeholder="Leave empty to use the father's name" onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      <SearchBox value={q} onChange={setQ} placeholder="Search by student name or admission no…" />
      <div className="scroll" style={{ maxHeight: 320, marginTop: 8 }}>
        <table>
          <thead><tr><th /><th>Name</th><th>Adm no</th><th>Class</th><th /></tr></thead>
          <tbody>
            {shown.map((s) => {
              const taken = s.familyId != null && s.familyId !== familyId;
              return (
                <tr key={s.id}>
                  <td><input type="checkbox" disabled={taken} checked={pick.has(s.id)} onChange={() => toggle(s.id)} aria-label={'Select ' + s.name} /></td>
                  <td><b>{s.name}</b></td><td>{s.admissionNo}</td><td>{className(s.classId)}</td>
                  <td>{taken && <Badge tone="grey">Already in a family</Badge>}</td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={5} className="muted">No student found</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row between" style={{ marginTop: 12 }}>
        <span className="muted">{pick.size} selected{anchor ? ` (plus ${anchor.name})` : ''}</span>
        <button disabled={busy || pick.size < need} onClick={save}>{familyId ? 'Add to family' : 'Link as brothers / sisters'}</button>
      </div>
    </Modal>
  );
}

/**
 * Take one payment for one, some or all children. Every child gets their own receipt (so each child's records stay correct)
 * and the receipts print together as one family receipt. Itemized dues: tuition, transport, hostel, other / old dues.
 */
export function FamilyPayModal({ familyId, preselect, onClose, onDone }) {
  const [f, , error] = useLoad(`/api/school/families/${familyId}`);
  const [sel, setSel] = useState(() => new Set(preselect || []));
  const [paid, setPaid] = useState({});          // child id -> amount typed
  const [why, setWhy] = useState({});            // child id -> own payment reason (optional)
  const [v, setV] = useState({ mode: 'Cash', paidOn: today(), reason: '', remark: '' });
  const [lump, setLump] = useState('');
  const [cover, setCover] = useState(true);
  const [busy, setBusy] = useState(false);

  // children chosen from the start get their full dues as the amount
  useEffect(() => {
    if (!f) return;
    setPaid((old) => {
      const n = { ...old };
      f.children.forEach((c) => { if (n[c.studentId] === undefined && sel.has(c.studentId) && num(c.dues) > 0) n[c.studentId] = String(c.dues); });
      return n;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);

  if (!f) return <Modal title="Family fees" onClose={onClose} wide>{error ? <p className="bad">{error}</p> : <Skeleton rows={4} />}</Modal>;

  const kids = f.children;
  const chosen = kids.filter((c) => sel.has(c.studentId));
  const now = (c) => num(paid[c.studentId]);
  const totalDues = r2(chosen.reduce((a, c) => a + num(c.dues), 0));
  const totalNow = r2(chosen.reduce((a, c) => a + now(c), 0));
  const setAmount = (c, value) => setPaid((o) => ({ ...o, [c.studentId]: value }));

  const toggle = (c) => {
    const on = sel.has(c.studentId);
    setSel((o) => { const n = new Set(o); if (on) n.delete(c.studentId); else n.add(c.studentId); return n; });
    if (!on && !paid[c.studentId] && num(c.dues) > 0) setAmount(c, String(c.dues));
  };
  const choose = (list) => {
    setSel(new Set(list.map((c) => c.studentId)));
    setPaid((o) => { const n = { ...o }; list.forEach((c) => { if (!n[c.studentId] && num(c.dues) > 0) n[c.studentId] = String(c.dues); }); return n; });
  };
  const payFull = () => setPaid((o) => { const n = { ...o }; chosen.forEach((c) => { n[c.studentId] = num(c.dues) > 0 ? String(c.dues) : ''; }); return n; });
  // one lump sum shared over the chosen children, in the order shown, each up to what they owe
  const splitLump = () => {
    let left = num(lump);
    const n = { ...paid };
    chosen.forEach((c) => {
      const take = Math.min(Math.max(num(c.dues), 0), left);
      n[c.studentId] = take > 0 ? String(r2(take)) : '';
      left = r2(left - take);
    });
    setPaid(n);
    if (left > 0.004) toast(`${rs(left)} is more than the dues of the chosen children and was not shared out`, 'warn');
  };

  async function pay() {
    const items = chosen.filter((c) => now(c) > 0).map((c) => ({
      studentId: c.studentId, coverPending: cover, paid: now(c), paymentReason: (why[c.studentId] || '').trim() || null,
    }));
    if (!items.length) return toast('Enter the amount paid for at least one child', true);
    setBusy(true);
    try {
      const r = await api(`/api/school/families/${familyId}/pay`, { method: 'POST', body: {
        items, mode: v.mode, paidOn: v.paidOn, paymentReason: v.reason.trim() || null, remark: v.remark } });
      toast(r.message);
      const first = kids.find((c) => c.studentId === items[0].studentId);
      previewPdf(`/api/school/documents/feegroup/${r.firstReceiptId}`, 'family-fee-receipt.pdf', {
        title: 'Family Fee Receipt', emailPath: first?.email ? `/api/school/documents/feegroup/${r.firstReceiptId}/email` : null });
      onDone?.();
      onClose();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  const allOn = kids.length > 0 && chosen.length === kids.length;
  return (
    <Modal title={`Pay for ${f.name || 'family'}`} onClose={onClose} wide>
      <div className="totals">
        <div><small>Children</small><b>{kids.length}</b></div>
        <div className="red"><small>Combined dues</small><b>{rs(f.dues)}</b></div>
        <div><small>Chosen children owe</small><b>{rs(totalDues)}</b></div>
        <div className="yellow"><small>Paying now</small><b>{rs(totalNow)}</b></div>
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <button type="button" className="small ghost" onClick={() => choose(kids)}>All children</button>
        <button type="button" className="small ghost" onClick={() => choose(kids.filter((c) => num(c.dues) > 0))}>Only children with dues</button>
        <button type="button" className="small ghost" onClick={() => setSel(new Set())}>None</button>
        <button type="button" className="small ghost" disabled={!chosen.length} onClick={payFull}>Pay full dues of chosen</button>
      </div>

      <Table rows={kids} cols={[
        [<input key="all" type="checkbox" aria-label="Select all children" checked={allOn} onChange={() => (allOn ? setSel(new Set()) : choose(kids))} />,
          (c) => <input type="checkbox" aria-label={'Select ' + c.name} checked={sel.has(c.studentId)} onChange={() => toggle(c)} />],
        ['Child', (c) => <><b>{c.name}</b>{c.left && <> <Badge tone="grey">Left</Badge></>}<br /><small className="muted">{c.admissionNo} · {c.className}</small></>],
        ['Tuition', (c) => rs(c.itemized.tuition)],
        ['Transport', (c) => (num(c.itemized.transport) ? rs(c.itemized.transport) : <span className="muted">-</span>)],
        ['Hostel', (c) => (num(c.itemized.hostel) ? rs(c.itemized.hostel) : <span className="muted">-</span>)],
        ['Other / old dues', (c) => (num(c.itemized.other) ? rs(c.itemized.other) : <span className="muted">-</span>)],
        ['Total dues', (c) => <b className={num(c.dues) > 0 ? 'bad' : ''}>{rs(c.dues)}</b>],
        ['Paying now', (c) => (
          <input className="amt" type="number" min="0" step="any" disabled={!sel.has(c.studentId)} value={paid[c.studentId] ?? ''}
            aria-label={'Amount for ' + c.name} onChange={(e) => setAmount(c, e.target.value)} />)],
        ['Left after', (c) => {
          if (!sel.has(c.studentId)) return <span className="muted">-</span>;
          const left = r2(num(c.dues) - now(c));
          return left < 0 ? <Badge tone="green">Advance {rs(-left)}</Badge> : rs(left);
        }],
        ['Reason (this child)', (c) => (
          <input className="why" maxLength={200} disabled={!sel.has(c.studentId)} placeholder="Same as below" value={why[c.studentId] || ''}
            aria-label={'Payment reason for ' + c.name} onChange={(e) => setWhy((o) => ({ ...o, [c.studentId]: e.target.value }))} />)],
      ]} />

      <div className="form" style={{ marginTop: 12 }}>
        <label><span>Received in total (optional)</span>
          <div className="row">
            <input type="number" min="0" step="any" value={lump} placeholder="e.g. 10000" onChange={(e) => setLump(e.target.value)} />
            <button type="button" className="small ghost" disabled={!chosen.length || !num(lump)} onClick={splitLump}>Share over chosen</button>
          </div>
          <small>Fills the “Paying now” boxes in order, each child up to what they owe.</small>
        </label>
        <label><span>Payment mode</span><select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label><span>Date</span><input type="date" value={v.paidOn} max={today()} onChange={(e) => setV({ ...v, paidOn: e.target.value })} /></label>
        <label><span>Payment reason</span>
          <input list="family-reasons" maxLength={200} placeholder="e.g. Tuition fee, Exam fee, Old dues" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
          <datalist id="family-reasons">{REASONS.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label><span>Remark</span><input maxLength={200} value={v.remark} onChange={(e) => setV({ ...v, remark: e.target.value })} /></label>
        <label className="check wide">
          <input type="checkbox" checked={cover} onChange={(e) => setCover(e.target.checked)} />
          <span>Mark each child's unbilled months as billed (recommended)</span>
        </label>
      </div>
      <div className="row between">
        <span className="muted">{chosen.filter((c) => now(c) > 0).length} receipt(s) will be made, one per child, and printed together.</span>
        <button disabled={busy || totalNow <= 0} onClick={pay}>Take {rs(totalNow)} + Show family receipt</button>
      </div>
    </Modal>
  );
}

/** Brothers and sisters of one student: combined dues, link / unlink, and pay for one child or the whole family. */
export function FamilyPanel({ student, readOnly, onChanged }) {
  const [data, load] = useLoad(`/api/school/students/${student.id}/family`);
  const linked = !!data?.family;
  const [sug, loadSug] = useLoad(data && !linked && !readOnly ? `/api/school/students/${student.id}/sibling-suggestions` : null);
  const [linking, setLinking] = useState(null);     // { familyId } | {} while the link window is open
  const [paying, setPaying] = useState(null);       // child ids to choose at first
  const [renaming, setRenaming] = useState(null);   // text while renaming
  if (!data) return <Skeleton rows={2} />;

  const refresh = () => { load(); loadSug(); onChanged?.(); };
  const f = data.family;

  if (!f) {
    return (
      <>
        <p>Not linked to a brother or sister. Link them to see all their dues together and pay for them in one go.</p>
        {!readOnly && (
          <>
            <p><button className="small" onClick={() => setLinking({})}>Link brothers / sisters</button></p>
            {sug?.length > 0 && (
              <div className="suggest">
                <small className="muted">Maybe brothers or sisters:</small>
                {sug.map((s) => (
                  <div key={s.id} className="row between">
                    <span><b>{s.name}</b> <span className="muted">{s.admissionNo} · {s.className} · {s.reason}</span></span>
                    {s.linkedElsewhere ? <Badge tone="grey">Already in a family</Badge>
                      : <button className="small ghost" onClick={async () => {
                        if (await run(() => api('/api/school/families', { method: 'POST', body: { studentIds: [student.id, s.id] } }), 'Linked')) refresh();
                      }}>Link</button>}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {linking && <LinkSiblingsModal anchor={student} onClose={() => setLinking(null)} onDone={refresh} />}
      </>
    );
  }

  const unlink = async (c) => {
    const ok = await confirmBox({ title: `Remove ${c.name} from this family?`, confirmText: 'Yes, remove', danger: false,
      message: 'Their own fee records stay exactly as they are. They just stop being shown and paid together.' });
    if (ok && await run(() => api(`/api/school/families/${f.id}/students/${c.studentId}`, { method: 'DELETE' }))) refresh();
  };
  const dissolve = async () => {
    const ok = await confirmBox({ title: 'Unlink all brothers and sisters?', confirmText: 'Yes, unlink', danger: false,
      message: 'Every child keeps their own fee records. Only the link between them is removed.' });
    if (ok && await run(() => api(`/api/school/families/${f.id}`, { method: 'DELETE' }))) refresh();
  };
  const rename = async () => {
    if (renaming?.trim() && await run(() => api(`/api/school/families/${f.id}`, { method: 'PUT', body: { name: renaming.trim() } }), 'Name saved')) { setRenaming(null); refresh(); }
  };
  const payable = f.children.filter((c) => !c.left || num(c.dues) > 0).map((c) => c.studentId);

  return (
    <>
      <div className="row between">
        {renaming == null
          ? <span><b>{f.name}</b> <span className="muted">· {f.children.length} children</span>
            {!readOnly && <> <button className="small ghost" onClick={() => setRenaming(f.name || '')}>Rename</button></>}</span>
          : <span className="row"><input value={renaming} maxLength={150} onChange={(e) => setRenaming(e.target.value)} aria-label="Family name" />
            <button className="small" onClick={rename}>Save</button><button className="small ghost" onClick={() => setRenaming(null)}>Cancel</button></span>}
        {!readOnly && (
          <span className="row">
            <button className="small" onClick={() => setPaying(payable)}>Pay for family</button>
            <button className="small ghost" onClick={() => setLinking({ familyId: f.id })}>+ Add sibling</button>
            <button className="small ghost danger-text" onClick={dissolve}>Unlink all</button>
          </span>
        )}
      </div>
      <div className="totals">
        <div><small>Combined monthly fee</small><b>{rs(f.monthlyFee)}</b></div>
        <div className="green"><small>Combined paid</small><b>{rs(f.totalPaid)}</b></div>
        <div className="red"><small>Combined dues</small><b>{rs(f.dues)}</b></div>
      </div>
      <p><DuesItems items={f.itemized} /></p>
      <Table rows={f.children} cols={[
        ['Child', (c) => <><b>{c.name}</b>{c.studentId === student.id && <> <Badge tone="blue">This student</Badge></>}{c.left && <> <Badge tone="grey">Left</Badge></>}<br /><small className="muted">{c.admissionNo} · {c.className}</small></>],
        ['Monthly', (c) => rs(c.monthlyFee)],
        ['Dues', (c) => <>{num(c.dues) > 0 ? <b className="bad">{rs(c.dues)}</b> : <span className="muted">{rs(0)}</span>}<br /><DuesItems items={c.itemized} /></>],
      ]} actions={(c) => !readOnly && (
        <>
          <button className="small" onClick={() => setPaying([c.studentId])}>Pay this child</button>
          <button className="small ghost" title="Remove from the family" onClick={() => unlink(c)}>Unlink</button>
        </>
      )} />
      {linking && <LinkSiblingsModal anchor={student} familyId={linking.familyId} onClose={() => setLinking(null)} onDone={refresh} />}
      {paying && <FamilyPayModal familyId={f.id} preselect={paying} onClose={() => setPaying(null)} onDone={refresh} />}
    </>
  );
}

/** All families on the Fees page: combined dues at a glance, and a Collect button for the whole family. */
export function FamiliesCard({ readOnly, onChanged }) {
  const [list, load] = useLoad('/api/school/families');
  const [paying, setPaying] = useState(null);       // { familyId, preselect }
  const [linking, setLinking] = useState(false);
  if (!list) return null;
  const refresh = () => { load(); onChanged?.(); };
  return (
    <Card title={`Brothers and sisters (${list.length} families)`} tools={!readOnly && <button className="ghost" onClick={() => setLinking(true)}>+ Link siblings</button>}>
      <Table rows={list}
        empty="No brothers or sisters linked yet. Link them to see their dues together and pay for them in one go."
        cols={[
          ['Family', (f) => <b>{f.name}</b>],
          ['Children', (f) => f.children.map((c) => c.name).join(', ')],
          ['Monthly', (f) => rs(f.monthlyFee)],
          ['Dues by type', (f) => <DuesItems items={f.itemized} />],
          ['Combined dues', (f) => (num(f.dues) > 0 ? <b className="bad">{rs(f.dues)}</b> : <span className="muted">{rs(0)}</span>)],
        ]}
        actions={(f) => (
          <>
            {!readOnly && <button className="small" onClick={() => setPaying({ familyId: f.id, preselect: f.children.filter((c) => num(c.dues) > 0).map((c) => c.studentId) })}>
              {num(f.dues) > 0 ? 'Collect' : 'Open'}</button>}
          </>
        )} />
      {linking && <LinkSiblingsModal onClose={() => setLinking(false)} onDone={refresh} />}
      {paying && <FamilyPayModal familyId={paying.familyId} preselect={paying.preselect} onClose={() => setPaying(null)} onDone={refresh} />}
    </Card>
  );
}
