import React, { useState } from 'react';
import { api, toast } from './api.js';
import { TransportImport } from './TransportImport.jsx';
import { Badge, Card, Form, Icon, Modal, Stats, Table, confirmDelete, rs, run, useLoad, LoadState } from './ui.jsx';

/** Pickup points: the admin makes as many as needed, each with its own monthly fee. */
export function Transport({ readOnly }) {
  const [list, load, error] = useLoad('/api/school/transport-points');
  const [edit, setEdit] = useState(null);
  const [manage, setManage] = useState(null);
  const [importing, setImporting] = useState(false);
  if (!list) return <LoadState error={error} stats />;
  const riders = list.reduce((a, p) => a + Number(p.students), 0);
  const monthly = list.reduce((a, p) => a + Number(p.students) * Number(p.fee), 0);

  const fields = [
    { name: 'name', label: 'Pickup point name', required: true, placeholder: 'e.g. Gandhi Chowk', maxLength: 100 },
    { name: 'fee', label: 'Monthly fee (₹)', type: 'number', required: true, hint: 'Added to the monthly bill of every student who picks this point' },
    { name: 'active', label: 'Active (can be chosen for students)', type: 'checkbox' },
  ];

  return (
    <>
      <Stats items={[['Pickup points', list.length, 'bus', 'blue'], ['Students using transport', riders, 'users', 'violet'],
        ['Transport billed every month', rs(monthly), 'wallet', 'green']]} />
      <Card title="Pickup points" tools={!readOnly && (
        <>
          <button className="ghost" onClick={() => setImporting(true)}><Icon name="upload" size={14} /> Import CSV</button>
          <button onClick={() => setEdit({ active: true, fee: '' })}><Icon name="plus" size={16} /> Add pickup point</button>
        </>
      )}>
        <p className="muted">There is no limit on the number of pickup points. When a student is given a pickup point, its fee is added to that student&apos;s monthly bill. It can be removed at any time.
          Receipts already made are never changed.</p>
        <Table rows={list} empty="No pickup points yet. Click “Add pickup point” to create the first one."
          cols={[['Pickup point', (p) => <b>{p.name}</b>], ['Monthly fee', (p) => rs(p.fee)], ['Students', 'students'],
            ['Status', (p) => (p.active ? <Badge tone="green">Active</Badge> : <Badge tone="grey">Switched off</Badge>)]]}
          actions={(p) => (
            <>
              <button className="small" onClick={() => setManage(p)}><Icon name="users" size={14} /> Students</button>
              {!readOnly && <button className="small ghost" onClick={() => setEdit(p)}><Icon name="edit" size={14} /> Edit</button>}
              {!readOnly && <button className="small danger" aria-label={'Delete ' + p.name} onClick={async () => {
                if (await confirmDelete(p.name) && await run(() => api('/api/school/transport-points/' + p.id, { method: 'DELETE' }))) load();
              }}><Icon name="trash" size={14} /></button>}
            </>
          )} />
      </Card>
      {edit && (
        <Modal title={edit.id ? 'Edit ' + edit.name : 'Add pickup point'} onClose={() => setEdit(null)}>
          <Form fields={fields} initial={edit} submit={edit.id ? 'Save changes' : 'Add pickup point'} onSubmit={async (v) => {
            await api('/api/school/transport-points' + (edit.id ? '/' + edit.id : ''), { method: edit.id ? 'PUT' : 'POST',
              body: { name: v.name, fee: Number(v.fee), active: v.active !== false } });
            setEdit(null); load();
          }} />
          {edit.id && Number(edit.students) > 0 && <p className="muted">A new fee applies to all {edit.students} student(s) on this point, for months not yet billed.</p>}
        </Modal>
      )}
      {importing && <TransportImport onClose={() => setImporting(false)} onDone={load} />}
      {manage && <PointStudents point={manage} readOnly={readOnly} onClose={() => { setManage(null); load(); }} />}
    </>
  );
}

function PointStudents({ point, readOnly, onClose }) {
  const [on, loadOn] = useLoad(`/api/school/transport-points/${point.id}/students`);
  const [all] = useLoad('/api/school/students');
  const [pick, setPick] = useState('');
  const change = async (studentId, pointId) => {
    if (await run(() => api(`/api/school/students/${studentId}/transport`, { method: 'PUT', body: { pointId } }))) { setPick(''); loadOn(); }
  };
  const free = (all || []).filter((s) => !s.transportPointId);
  return (
    <Modal title={`${point.name} · ${rs(point.fee)} per month`} onClose={onClose}>
      {!readOnly && point.active && (
        <div className="row">
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add a student without transport…</option>
            {free.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.admissionNo})</option>)}
          </select>
          <button disabled={!pick} onClick={() => change(pick, point.id)}><Icon name="plus" size={14} /> Add</button>
        </div>
      )}
      <Table rows={on} empty="No student uses this pickup point yet"
        cols={[['Name', (s) => <b>{s.name}</b>], ['Admission no', 'admissionNo']]}
        actions={(s) => !readOnly && <button className="small ghost danger-text" onClick={() => change(s.id, null)}>Remove transport</button>} />
    </Modal>
  );
}

/**
 * Pickup point of one student: choose, change or remove it. Used in the student's profile.
 * onChanged gets the new point id (or null) so the caller can refresh what it shows.
 */
export function StudentTransport({ student, readOnly, onChanged }) {
  const [points] = useLoad('/api/school/transport-points');
  const [pointId, setPointId] = useState(student.transportPointId ?? null);
  const [fee, setFee] = useState(null);   // monthly fee after the last change
  if (!points) return null;
  const current = points.find((p) => p.id === pointId);
  const choose = async (value) => {
    const next = value === '' ? null : Number(value);
    try {
      const r = await api(`/api/school/students/${student.id}/transport`, { method: 'PUT', body: { pointId: next } });
      toast(r.message);
      setPointId(next); setFee(r.monthlyFee); onChanged?.(next, r);
    } catch (e) { toast(e.message, true); }
  };
  return (
    <>
      <p>{current ? <>On <b>{current.name}</b> at {rs(current.fee)} per month.</> : 'This student does not use transport.'}
        {fee != null && <span className="muted"> Total monthly fee is now {rs(fee)}.</span>}</p>
      {!readOnly && (
        <label className="field">
          <span>Pickup point</span>
          <select value={pointId ?? ''} onChange={(e) => choose(e.target.value)}>
            <option value="">No transport</option>
            {points.filter((p) => p.active || p.id === pointId).map((p) => <option key={p.id} value={p.id}>{p.name} - {rs(p.fee)}/month{p.active ? '' : ' (switched off)'}</option>)}
          </select>
          <small>Its fee is added to the monthly bill. Choose “No transport” to remove it. Receipts already made do not change.</small>
        </label>
      )}
    </>
  );
}
