import React, { useState } from 'react';
import { api, confirmBox, previewPdf, toast } from './api.js';
import { Form, Icon, LoadState, Modal, SearchBox, useLoad, Skeleton } from './ui.jsx';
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

const YES_NO = ['Yes', 'No'];
const TC_FIELDS = [
  { name: 'admissionNo', label: 'Admission No.' },
  { name: 'tcNo', label: 'Transfer Certificate No.' },
  { name: 'date', label: 'Date', type: 'date' },
  { name: 'studentName', label: '1. Name of the student' },
  { name: 'fatherName', label: "2. Father's name" },
  { name: 'motherName', label: "3. Mother's name" },
  { name: 'dob', label: '4. Date of birth', type: 'date' },
  { name: 'nationality', label: '5. Nationality' },
  { name: 'category', label: '6. Category', optional: true },
  { name: 'admissionDate', label: '7. Date of admission', type: 'date' },
  { name: 'lastClass', label: '8. Class last studied' },
  { name: 'lastExam', label: '9. Last examination passed', placeholder: 'e.g. Annual Examination 2025-26' },
  { name: 'qualified', label: '10. Qualified for promotion?', type: 'select', options: YES_NO },
  { name: 'promotedTo', label: '11. Class promoted to', optional: true },
  { name: 'subjects', label: '12. Subjects studied', wide: true },
  { name: 'workingDays', label: '13. Total working days', type: 'number' },
  { name: 'attendance', label: '14. Total attendance', type: 'number' },
  { name: 'duesPaid', label: '15. All dues paid?', type: 'select', options: YES_NO },
  { name: 'conduct', label: '16. Conduct and character' },
  { name: 'reason', label: '17. Reason for leaving', wide: true },
  { name: 'issueDate', label: '18. Date of issue', type: 'date' },
  { name: 'remarks', label: '19. Any other remarks', optional: true, wide: true },
  { name: 'leftOn', label: 'Date of leaving', type: 'date', hint: 'Not printed. Fee billing stops from this date.' },
];
const blank = (x) => !String(x ?? '').trim();

/** Transfer Certificate: edit any field, fill the missing ones in a popup, save, then preview / print / download. */
export function TcStep({ student, readOnly, onUndone }) {
  const [tc, load, error] = useLoad(`/api/school/students/${student.id}/tc`);
  const [popup, setPopup] = useState(null); // null, 'all' or 'missing'
  if (!tc) return <LoadState error={error} onRetry={load} rows={6} />;
  const { saved, values } = tc;
  const missing = TC_FIELDS.filter((f) => !f.optional && blank(values[f.name]));
  const path = `/api/school/documents/tc/${student.id}`;
  const preview = () => previewPdf(path, 'tc.pdf', { title: `Transfer Certificate - ${student.name}`, emailPath: !readOnly && student.email ? path + '/email' : null });
  const save = async (next) => {
    await api(`/api/school/students/${student.id}/tc`, { method: 'PUT', body: next });
    toast('TC saved. The student is now under TC Students'); await load();
  };
  const generate = async () => {
    if (missing.length) return setPopup('missing');
    if (!saved) {
      try { await save(values); } catch (e) { return toast(e.message, true); }
    }
    preview();
  };
  const shown = popup === 'missing' ? missing : TC_FIELDS;
  const undo = async () => {
    const ok = await confirmBox({ title: `Undo TC for ${student.name}?`, confirmText: 'Yes, undo TC',
      message: 'The student will show everywhere again and the saved TC details will be removed. Monthly fees continue, including any months since the leaving date (a passed-out student stays passed out).' });
    if (!ok) return;
    try {
      await api(`/api/school/students/${student.id}/tc`, { method: 'DELETE' });
      toast('TC undone'); if (onUndone) onUndone(); else await load();
    } catch (e) { toast(e.message, true); }
  };

  return (
    <div className="ready">
      <div className={'note' + (missing.length ? ' warning' : '')}>
        {missing.length ? <>Still to fill: <b>{missing.map((f) => f.label.replace(/^\d+\. /, '')).join(', ')}</b></>
          : saved ? 'Saved. You can still edit any field.' : 'All required fields are filled. Check them before you save.'}
      </div>
      <div className="row">
        {!readOnly && <button className="ghost" onClick={() => setPopup('all')}><Icon name="edit" size={16} /> Edit fields</button>}
        {readOnly
          ? saved && !missing.length && <button onClick={preview}><Icon name="eye" size={16} /> Preview TC</button>
          : <button onClick={generate}><Icon name="eye" size={16} /> {saved && !missing.length ? 'Preview TC' : 'Generate TC'}</button>}
        {!readOnly && saved && <button className="ghost" onClick={undo}>Undo TC</button>}
      </div>
      <p className="muted small-text">Print and Download are inside the preview. The TC is one A4 page. Saving a TC moves the student to TC Students.</p>
      {popup && (
        <Modal title={popup === 'missing' ? 'Fill the missing details' : 'Edit Transfer Certificate'} onClose={() => setPopup(null)}>
          <Form initial={values} submit={popup === 'missing' ? 'Save and preview' : 'Save'}
            fields={shown.map(({ optional, ...f }) => ({ ...f, maxLength: 250, required: popup === 'missing' }))}
            onSubmit={async (v) => {
              await save(v);
              const done = popup === 'missing';
              setPopup(null);
              if (done) preview();
            }} />
        </Modal>
      )}
    </div>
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
