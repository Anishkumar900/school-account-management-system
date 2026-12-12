import React, { useState } from 'react';
import { api, previewPdf, toast } from './api.js';
import { Form, Icon, Modal, SearchBox, today, useLoad, Skeleton } from './ui.jsx';
import { SalaryModal } from './Salary.jsx';
import { AdmitStep } from './AdmitCards.jsx';

export const DOCS = [
  { key: 'salary', title: 'Salary Slip', icon: 'wallet', tone: 'green', text: 'Monthly pay slip for a teacher or staff member' },
  { key: 'tc', title: 'Transfer Certificate', icon: 'swap', tone: 'amber', text: 'TC for a student who is leaving the school' },
  { key: 'admission', title: 'Admission Form', icon: 'file', tone: 'blue', text: 'Full admission form of a student' },
  { key: 'admit', title: 'Admit Card', icon: 'exam', tone: 'blue', text: 'Hall ticket for an upcoming exam, ready to print' },
  { key: 'marksheet', title: 'Marksheet', icon: 'award', tone: 'violet', text: 'Exam marks, grade and result of a student' },
];

/** Four big buttons. Used on the dashboard and on the Documents page. */
export function QuickDocs({ onPick }) {
  return (
    <div className="tiles">
      {DOCS.map((d) => (
        <button key={d.key} className={'tile ' + d.tone} onClick={() => onPick(d.key)}>
          <span className="tile-icon"><Icon name={d.icon} size={24} /></span>
          <b>{d.title}</b>
          <small>{d.text}</small>
          <em>Create PDF <Icon name="eye" size={14} /></em>
        </button>
      ))}
    </div>
  );
}

export function DocCenter({ readOnly }) {
  const [kind, setKind] = useState(null);
  return (
    <>
      <p className="lead">Pick a document. You will see a preview first, then you can print, download or email it.</p>
      <QuickDocs onPick={setKind} />
      {kind && <DocGenerator kind={kind} readOnly={readOnly} onClose={() => setKind(null)} />}
    </>
  );
}

/** Search box + short result list. */
function Picker({ items, label, sub, onPick, placeholder, match }) {
  const [q, setQ] = useState('');
  if (!items) return <Skeleton rows={4} />;
  const shown = items.filter((i) => (match ? match(i) : label(i)).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30);
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder={placeholder} />
      <div className="pick-list">
        {shown.map((i) => (
          <button key={i.id} type="button" className="pick" onClick={() => onPick(i)}>
            <span className="avatar sm">{label(i).slice(0, 1).toUpperCase()}</span>
            <span><b>{label(i)}</b><small>{sub(i)}</small></span>
          </button>
        ))}
        {!shown.length && <p className="muted pad">No match. Try a different name or number.</p>}
      </div>
    </>
  );
}

export function DocGenerator({ kind, readOnly, onClose }) {
  const doc = DOCS.find((d) => d.key === kind);
  const [students] = useLoad(kind === 'salary' ? null : '/api/school/students');
  const [classes] = useLoad(kind === 'salary' ? null : '/api/school/classes');
  const [staff] = useLoad(kind === 'salary' ? '/api/school/staff' : null);
  const [who, setWho] = useState(null);
  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? `${c.name} - ${c.section}` : ''; };

  return (
    <Modal title={doc.title} onClose={onClose} wide>
      {!who ? (
        <>
          <p className="muted">Step 1. Find the {kind === 'salary' ? 'staff member' : 'student'}.</p>
          {kind === 'salary'
            ? <Picker items={staff} label={(s) => s.name} sub={(s) => `${s.designation} · ${s.category}`} onPick={setWho} placeholder="Search staff by name…" match={(s) => `${s.name} ${s.designation} ${s.category}`} />
            : <Picker items={students} label={(s) => s.name} sub={(s) => `Adm ${s.admissionNo}${s.rollNo ? ' · Roll ' + s.rollNo : ''} · ${className(s.classId)}`}
              onPick={setWho} placeholder="Search by student name or admission no…" match={(s) => `${s.name} ${s.admissionNo ?? ''}`} />}
        </>
      ) : (
        <>
          <div className="picked">
            <span className="avatar">{who.name.slice(0, 1).toUpperCase()}</span>
            <div><b>{who.name}</b><small>{kind === 'salary' ? who.designation : className(who.classId)}</small></div>
            <button className="ghost small" onClick={() => setWho(null)}>Change</button>
          </div>
          {kind === 'salary' && <SalaryStep staff={who} readOnly={readOnly} />}
          {kind === 'admission' && <Ready path={`/api/school/documents/admission/${who.id}`} name="admission.pdf" title={`Admission Form - ${who.name}`} student={who} readOnly={readOnly} />}
          {kind === 'admit' && <AdmitStep student={who} readOnly={readOnly} />}
          {kind === 'marksheet' && <MarksheetStep student={who} readOnly={readOnly} />}
          {kind === 'tc' && <TcStep student={who} readOnly={readOnly} />}
        </>
      )}
    </Modal>
  );
}

function Ready({ path, name, title, student, readOnly, children }) {
  return (
    <div className="ready">
      {children}
      <div className="row">
        <button onClick={() => previewPdf(path, name, { title, emailPath: !readOnly && student?.email ? path + '/email' : null })}>
          <Icon name="eye" size={16} /> Preview document
        </button>
      </div>
      <p className="muted small-text">The preview opens full size. Print, Download and Email buttons are inside it.</p>
    </div>
  );
}

function MarksheetStep({ student, readOnly }) {
  const [exams] = useLoad(`/api/school/classes/${student.classId}/exams`);
  const [pick, setPick] = useState('');
  const query = pick ? '?' + pick : '';
  return (
    <Ready path={`/api/school/documents/marksheet/${student.id}${query}`} name="marksheet.pdf" title={`Marksheet - ${student.name}`} student={student} readOnly={readOnly}>
      <label className="field"><span>Which exam?</span>
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">All exams (full marksheet)</option>
          {['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'UNIT_TEST'].map((t) => <option key={t} value={'type=' + t}>All {t.replace('_', ' ').toLowerCase()} exams</option>)}
          {exams?.map((e) => <option key={e.id} value={'examId=' + e.id}>{e.name}</option>)}
        </select>
      </label>
    </Ready>
  );
}

function TcStep({ student, readOnly }) {
  const [s, load] = useLoad(`/api/school/students/${student.id}`);
  const [editing, setEditing] = useState(false);
  if (!s) return <Skeleton rows={4} />;
  const needsDetails = !s.leftOn || editing;
  if (needsDetails && !readOnly) {
    return (
      <>
        <p className="muted">{s.leftOn ? 'Update the leaving details.' : 'A Transfer Certificate needs the leaving date and reason first.'}</p>
        <Form initial={{ leftOn: s.leftOn || today(), reason: s.leaveReason || '' }} submit="Save and continue"
          fields={[{ name: 'leftOn', label: 'Date of leaving', type: 'date', required: true }, { name: 'reason', label: 'Reason for leaving', required: true, placeholder: 'e.g. Parents shifting to another city' }]}
          onSubmit={async (v) => {
            await api(`/api/school/students/${student.id}/leave`, { method: 'POST', body: v });
            toast('Leaving details saved'); setEditing(false); load();
          }} />
      </>
    );
  }
  if (!s.leftOn) return <div className="note warning">No leaving date has been entered for this student yet.</div>;
  return (
    <Ready path={`/api/school/documents/tc/${student.id}`} name="tc.pdf" title={`Transfer Certificate - ${student.name}`} student={student} readOnly={readOnly}>
      <div className="note">Leaving on <b>{s.leftOn}</b>. Reason: {s.leaveReason}
        {!readOnly && <button className="link inline" onClick={() => setEditing(true)}>Edit</button>}</div>
    </Ready>
  );
}

function SalaryStep({ staff, readOnly }) {
  const [list, load] = useLoad(`/api/school/staff/${staff.id}/salaries`);
  const [calc, setCalc] = useState(false);
  return (
    <>
      <div className="row between">
        <h4>Saved salary slips</h4>
        {!readOnly && <button onClick={() => setCalc(true)}><Icon name="plus" size={16} /> New salary slip</button>}
      </div>
      {!list ? <Skeleton rows={4} />
        : !list.length ? <p className="muted pad">No salary slip yet. Use “New salary slip” to calculate one.</p>
          : (
            <div className="pick-list">
              {list.map((p) => (
                <div key={p.id} className="pick static">
                  <span><b>{p.salaryMonth}</b><small>Net pay ₹{Number(p.netPay).toLocaleString('en-IN')}</small></span>
                  <button className="small" onClick={() => previewPdf(`/api/school/documents/salary/${p.id}`, 'salary-slip.pdf',
                    { title: `Salary Slip ${p.salaryMonth} - ${staff.name}`, emailPath: !readOnly && staff.email ? `/api/school/documents/salary/${p.id}/email` : null })}>
                    <Icon name="eye" size={14} /> Preview
                  </button>
                </div>
              ))}
            </div>
          )}
      {calc && <SalaryModal staff={staff} readOnly={readOnly} onClose={() => { setCalc(false); load(); }} />}
    </>
  );
}
