import React, { useState } from 'react';
import { api, csv, imgUrl, toast } from './api.js';
import { Badge, Card, DocButtons, Form, Icon, Modal, SearchBox, Stats, Table, Upload, confirmDelete, rs, run, today, useLoad, Skeleton, LoadState } from './ui.jsx';
import { DocGenerator, QuickDocs, TcStep } from './Docs.jsx';
import { searchStudents } from './GlobalSearch.jsx';
import { AdmitCardsTab } from './AdmitCards.jsx';
import { sessionOfDate, useSessions } from './Sessions.jsx';
import { EmailModal } from './Email.jsx';
import { StudentImport } from './StudentImport.jsx';
import { ServicesPanel } from './Services.jsx';
import { FamilyPanel } from './Family.jsx';
import { StudentMedia, uploadPending } from './StudentMedia.jsx';
import { Totals } from './Totals.jsx';

const classLabel = (c) => `${c.name} - ${c.section}`;

export function ClassPicker({ classes, value, onChange, all }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all ? 'All classes' : 'Select class'}</option>
      {classes?.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
    </select>
  );
}

export function Dashboard({ go, readOnly }) {
  const [d, , error] = useLoad('/api/school/dashboard');
  const [fees] = useLoad('/api/school/fees/overview');
  const [kind, setKind] = useState(null);
  if (!d) return <LoadState error={error} stats />;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const owing = fees?.rows.filter((r) => r.status !== 'Paid').sort((a, b) => Number(b.dues) - Number(a.dues)).slice(0, 5);
  return (
    <>
      <div className="hero">
        <div><h3>{hello}! 👋</h3><p>Here is what is happening in your school today.</p></div>
        {!readOnly && (
          <div className="row">
            <button onClick={() => go('Students')}><Icon name="plus" size={16} /> Add student</button>
            <button className="ghost on-dark" onClick={() => go('Fees')}><Icon name="rupee" size={16} /> Collect fee</button>
          </div>
        )}
      </div>
      <Stats items={[
        ['Students', d.students, 'users', 'blue'], ['Classes', d.classes, 'book', 'violet'], ['Staff', d.staff, 'briefcase', 'amber'],
        ['Fees collected this month', rs(d.feesThisMonth), 'wallet', 'green'], ['Salary paid this month', rs(d.salaryThisMonth), 'trend', 'red'],
      ]} />

      <Totals readOnly={readOnly} />

      <h3 className="block-title">Create a PDF document</h3>
      <QuickDocs onPick={setKind} />

      <div className="two-col">
        <Card title="Fees at a glance" tools={<button className="ghost small" onClick={() => go('Fees')}>Open fees</button>}>
          {!fees ? <Skeleton rows={4} /> : (
            <>
              <div className="totals">
                <div className="green"><small>Total collected</small><b>{rs(fees.collected)}</b></div>
                <div className="red"><small>Total pending</small><b>{rs(fees.pending)}</b></div>
              </div>
              <h4>Highest pending</h4>
              {owing.length === 0 ? <p className="muted">Everyone is paid up. 🎉</p> : owing.map((r) => (
                <div key={r.studentId} className="line"><span>{r.name}</span><span><b className="bad">{rs(r.dues)}</b> <Badge>{r.status}</Badge></span></div>
              ))}
            </>
          )}
        </Card>
        <Card title="Quick links">
          <div className="links">
            {[['Students', 'users', 'Admissions and student records'], ['Exams', 'exam', 'Marks, results and report cards'],
              ['Staff', 'briefcase', 'Teachers, staff and salary'], ['Classes', 'book', 'Classes and monthly fees']].map(([p, icon, text]) => (
              <button key={p} className="link-row" onClick={() => go(p)}><Icon name={icon} /><span><b>{p}</b><small>{text}</small></span></button>
            ))}
          </div>
        </Card>
      </div>
      {kind && <DocGenerator kind={kind} readOnly={readOnly} onClose={() => setKind(null)} />}
    </>
  );
}

/** Add / edit / delete list used for classes, subjects and exams. */
function Crud({ title, listPath, addPath, itemPath, fields, cols, readOnly, extraActions, defaults = {}, toForm = (r) => r, toBody = (v) => v }) {
  const [list, load] = useLoad(listPath);
  const [edit, setEdit] = useState(null);
  return (
    <Card title={title} tools={!readOnly && <button onClick={() => setEdit(defaults)}>+ Add</button>}>
      <Table rows={list} cols={cols} actions={(r) => (
        <>
          {extraActions?.(r)}
          {!readOnly && <button className="small ghost" onClick={() => setEdit(toForm(r))}>Edit</button>}
          {!readOnly && (
            <button className="small danger" onClick={async () => {
              if (await confirmDelete(r.name) && await run(() => api(itemPath(r.id), { method: 'DELETE' }))) load();
            }}>Delete</button>
          )}
        </>
      )} />
      {edit && (
        <Modal title={(edit.id ? 'Edit ' : 'Add ') + title} onClose={() => setEdit(null)}>
          <Form fields={fields} initial={edit} onSubmit={async (v) => {
            await api(edit.id ? itemPath(edit.id) : addPath, { method: edit.id ? 'PUT' : 'POST', body: toBody(v) });
            toast('Saved'); setEdit(null); load();
          }} />
        </Modal>
      )}
    </Card>
  );
}

export function Classes({ readOnly, openClass }) {
  return (
    <Crud title="Classes" readOnly={readOnly} listPath="/api/school/classes" addPath="/api/school/classes"
      itemPath={(id) => '/api/school/classes/' + id}
      fields={[{ name: 'name', label: 'Class (e.g. UKG, 5)', required: true }, { name: 'section', label: 'Section', required: true },
        { name: 'monthlyFee', label: 'Monthly tuition fee (₹)', type: 'number', required: true }]}
      cols={[['Class', 'name'], ['Section', 'section'], ['Monthly fee', (c) => rs(c.monthlyFee)], ['Students', 'students']]}
      extraActions={(c) => <button className="small" onClick={() => openClass(String(c.id))}>Students</button>} />
  );
}

// ---------------- students ----------------

const OCC = ['Business', 'Government job', 'Private job', 'Farmer', 'Teacher', 'Doctor', 'Engineer', 'Homemaker', 'Labourer', 'Other'];
const sel = (name, label, options, more) => ({ name, label, type: 'select', options, ...more });
const parent = (p, title) => [
  { name: p + 'Name', label: title + "'s name" }, { name: p + 'Qualification', label: 'Highest qualification' },
  sel(p + 'Occupation', 'Occupation', OCC), { name: p + 'Income', label: 'Income per year', type: 'number' },
  { name: p + 'Mobile', label: 'Mobile', pattern: '\\d{10}', title: '10 digits' },
  { name: p + 'Whatsapp', label: 'WhatsApp', pattern: '\\d{10}', title: '10 digits' },
];
const address = (p, title) => [
  { name: p + 'Address', label: title + ' address' }, { name: p + 'Landmark', label: 'Landmark' },
  { name: p + 'District', label: 'District' }, { name: p + 'City', label: 'City' },
  { name: p + 'State', label: 'State' }, { name: p + 'Pincode', label: 'Pincode', pattern: '\\d{6}', title: '6 digits' },
];
// these are saved as their own columns; every other field goes into encrypted "details"
const CORE = ['classId', 'admissionNo', 'rollNo', 'name', 'email', 'dob', 'admissionDate', 'session', 'tuitionFee',
  'transportPointId', 'transportFee', 'hostelFee', 'discountPercent', 'freeStudent', 'openingDues'];

const studentFields = (classes, sessions = [], points = []) => [
  { name: 'admissionNo', label: 'Admission no', required: true }, { name: 'rollNo', label: 'Roll no' },
  { name: 'name', label: 'Student name', required: true }, { name: 'dob', label: 'Date of birth', type: 'date', required: true, max: today() },
  { name: 'age', label: 'Age', readOnly: true }, sel('gender', 'Gender', ['Male', 'Female', 'Other'], { required: true }),
  sel('bloodGroup', 'Blood group', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  sel('category', 'Category', ['General', 'OBC', 'SC', 'ST', 'EWS']),
  sel('religion', 'Religion', ['Hindu', 'Muslim', 'Christian', 'Sikh', 'Buddhist', 'Jain', 'Other']),
  { name: 'aadhaarNo', label: 'Aadhaar no', pattern: '\\d{12}', title: '12 digits' }, { name: 'idNumber', label: 'Other ID card no' },
  { name: 'country', label: 'Country' }, { name: 'email', label: 'Email', type: 'email' },
  { section: "Parents' details" }, ...parent('father', 'Father'), ...parent('mother', 'Mother'),
  { section: 'Present and permanent address' }, ...address('present', 'Present'),
  { name: 'sameAddress', label: 'Permanent address same as present', type: 'checkbox' }, ...address('permanent', 'Permanent'),
  { section: 'Previous school' },
  { name: 'previousSchool', label: 'Name of school attended' }, { name: 'previousClass', label: 'Class' },
  { name: 'passingYear', label: 'Year of passing' }, { name: 'tcNo', label: 'TC no' }, { name: 'udiseCode', label: 'UDISE code' },
  { section: 'Academic and fee details' },
  sel('session', 'Session', sessions),
  sel('classId', 'Class and section', classes.map((c) => [c.id, classLabel(c)]), { required: true }),
  { name: 'admissionDate', label: 'Admission date', type: 'date', required: true, hint: 'Monthly fee is counted from this month' },
  { name: 'tuitionFee', label: 'Monthly tuition fee', type: 'number', hint: 'Empty = class fee' },
  sel('transportPointId', 'Transport pickup point', points.map((p) => [p.id, `${p.name} - ₹${p.fee}/month`]),
    { hint: 'Changes here start from today. To pick a date, or to remove / rejoin, use Transport & hostel on the student profile.' }),
  { name: 'transportFee', label: 'Monthly transport fee', type: 'number', hint: 'Follows the pickup point. Type a fee only when there is no pickup point. Changes start from today' },
  { name: 'transportRoute', label: 'Transport route' },
  { name: 'hostelFee', label: 'Monthly hostel fee', type: 'number', hint: 'Changes start from today. Use Transport & hostel on the profile for dates' },
  { name: 'discountPercent', label: 'Tuition discount (%)', type: 'number', max: 100 },
  { name: 'openingDues', label: 'Old dues before joining this system', type: 'number' },
  { name: 'freeStudent', label: 'Free student (no monthly fee)', type: 'checkbox' },
  { section: 'Other details' },
  sel('classCategory', 'Class category', ['Pre-primary', 'Primary', 'Middle', 'Secondary', 'Senior secondary']),
  sel('studentType', 'Student type', ['New', 'Old']), sel('rte', 'RTE', ['No', 'Yes']),
  { name: 'medicalHistory', label: 'Medical history' }, { name: 'pen', label: 'Permanent education no' },
  sel('minority', 'Minority', ['No', 'Yes']), { name: 'apaarId', label: 'APAAR ID' },
  { name: 'height', label: 'Height' }, { name: 'weight', label: 'Weight' }, { name: 'remark', label: 'Remark' },
];

function derive(v, changed) {
  const next = { ...v };
  if (v.dob) next.age = Math.max(0, Math.floor((Date.now() - new Date(v.dob)) / 31557600000));
  if (v.sameAddress && (changed === 'sameAddress' || changed.startsWith('present'))) {
    ['Address', 'Landmark', 'District', 'City', 'State', 'Pincode'].forEach((k) => { next['permanent' + k] = v['present' + k]; });
  }
  return next;
}

function toStudent(v) {
  const body = { details: {} };
  Object.entries(v).forEach(([k, value]) => {
    if (CORE.includes(k)) body[k] = value === '' ? null : value;
    else if (!['id', 'schoolId', 'createdAt', 'details', 'active', 'leftOn', 'leaveReason', 'photoUrl', 'fatherPhotoUrl', 'motherPhotoUrl', 'idFrontUrl', 'idBackUrl'].includes(k)
      && value != null && value !== '') body.details[k] = String(value);
  });
  return body;
}

/** The add / edit window: photos and ID card on top, admission form below. Pictures are sent right after the student is saved. */
function StudentEditor({ edit, classes, sessionNames, onSaved }) {
  const [pending, setPending] = useState({});
  const [idType, setIdType] = useState(edit.idType || 'Aadhaar');
  const [points] = useLoad('/api/school/transport-points');
  const [lastNos] = useLoad(edit.id ? null : '/api/school/students/last-admission-nos');
  // active points, plus the one this student already has even if it was switched off later
  const usable = (points || []).filter((p) => p.active || String(p.id) === String(edit.transportPointId));
  // choosing (or removing) a pickup point puts its fee in the transport fee box straight away
  const onChange = (v, changed) => {
    const next = derive(v, changed);
    if (changed === 'transportPointId') {
      const p = usable.find((x) => String(x.id) === String(v.transportPointId));
      next.transportFee = p ? p.fee : '';
    }
    return next;
  };
  return (
    <>
      {lastNos?.length > 0 && (
        <div className="note">
          <b>Last admission no of every session</b> (give the new student the next one):
          {lastNos.map((x) => <div key={x.session}>{x.session}: <b>{x.admissionNo}</b></div>)}
        </div>
      )}
      <StudentMedia student={edit} pending={pending} setPending={setPending} idType={idType} setIdType={setIdType} />
      <Form fields={studentFields(classes, [...new Set([...sessionNames, edit.session].filter(Boolean))], usable)} initial={derive(edit, '')} onChange={onChange} onSubmit={async (v) => {
        const body = toStudent(v);
        body.details.idType = idType;
        const saved = await api('/api/school/students' + (edit.id ? '/' + edit.id : ''), { method: edit.id ? 'PUT' : 'POST', body });
        const failed = await uploadPending(saved.id, pending);
        if (failed.length) toast(`Student saved, but these pictures were not uploaded: ${failed.join(', ')}. Use Edit to try again`, 'warn');
        else toast(edit.id ? 'Student updated' : 'Student added');
        onSaved();
      }} />
    </>
  );
}

export function Students({ readOnly, initialClass = '', initialSearch = '' }) {
  const [classId, setClassId] = useState(initialClass);
  const [classes] = useLoad('/api/school/classes');
  const { names: sessionNames } = useSessions();
  const [mailTo, setMailTo] = useState(null);
  const [list, load] = useLoad('/api/school/students' + (classId ? '?classId=' + classId : ''));
  const [edit, setEdit] = useState(null);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState(null);
  const [search, setSearch] = useState(initialSearch);
  const rows = search.trim() ? searchStudents(list, search) : list;
  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? classLabel(c) : '-'; };

  async function exportAll() {
    try {
      const r = await api('/api/school/students/export' + (classId ? '?classId=' + classId : ''));
      const shown = new Set((rows || []).map((x) => String(x.id)));
      const out = r.rows.filter((x) => shown.has(x._id)).map(({ _id, ...rest }) => rest);
      csv('students.csv', out);
    } catch (e) { toast(e.message, true); }
  }

  async function open(id, setter) {
    try {
      const s = await api('/api/school/students/' + id);
      setter({ ...s, ...s.details, sameAddress: s.details.sameAddress === 'true' });
    } catch (e) { toast(e.message, true); }
  }

  return (
    <Card title={`Students (${rows?.length ?? 0})`} tools={(
      <>
        <SearchBox placeholder="Search by student name or admission no" value={search} onChange={setSearch} />
        <ClassPicker classes={classes} value={classId} onChange={setClassId} all />
        <button className="ghost" title="Download every detail of these students (date of birth, parents, address, fees...). The file can be imported into another school." onClick={exportAll}><Icon name="download" size={14} /> Export CSV</button>
        {!readOnly && <button className="ghost" onClick={() => (classes?.length ? setImporting(true) : toast('Create a class first', true))}><Icon name="upload" size={14} /> Import CSV</button>}
        {!readOnly && <button onClick={() => {
          if (!classes?.length) return toast('Create a class first', true);
          setEdit({ classId, admissionDate: today(), country: 'India', session: sessionOfDate() });
        }}>+ Add student</button>}
      </>
    )}>
      <Table rows={rows} cols={[['Adm no', 'admissionNo'], ['Roll', 'rollNo'], ['Name', 'name'], ['Class', (s) => className(s.classId)], ['Email', 'email']]}
        actions={(s) => (
          <>
            <button className="small" onClick={() => open(s.id, setView)}>Details / documents</button>
            {!readOnly && <button className="small ghost" title={s.email ? 'Send an email to ' + s.email : 'No email saved for this student'} onClick={() => (s.email ? setMailTo({ type: 'STUDENTS', ids: [s.id], label: s.name, email: s.email }) : toast(s.name + ' has no email address. Add it with Edit first', true))}><Icon name="mail" size={14} /> Email</button>}
            {!readOnly && <button className="small ghost" onClick={() => open(s.id, setEdit)}>Edit</button>}
            {!readOnly && <button className="small danger" onClick={async () => {
              if (await confirmDelete(s.name) && await run(() => api('/api/school/students/' + s.id, { method: 'DELETE' }))) load();
            }}>Delete</button>}
          </>
        )} />

      {importing && classes && <StudentImport classes={classes} classLabel={classLabel} initialClass={classId} session={sessionOfDate()} onClose={() => setImporting(false)} onDone={load} />}
      {mailTo && <EmailModal to={mailTo} onClose={() => setMailTo(null)} />}
      {edit && classes && (
        <Modal title={edit.id ? 'Edit student' : 'New admission'} onClose={() => { setEdit(null); load(); }}>
          <StudentEditor edit={edit} classes={classes} sessionNames={sessionNames} onSaved={() => { setEdit(null); load(); }} />
        </Modal>
      )}

      {view && (
        <Modal title={view.name} onClose={() => { setView(null); load(); }}>
          <div className="row">
            {[[view.photoUrl, 'Student'], [view.fatherPhotoUrl, 'Father'], [view.motherPhotoUrl, 'Mother'], [view.idFrontUrl, (view.idType || 'ID') + ' front'], [view.idBackUrl, (view.idType || 'ID') + ' back']]
              .filter((x) => x[0]).map(([u, cap]) => <figure key={u} className="fig"><img src={imgUrl(u)} alt={cap} className="photo" /><figcaption>{cap}</figcaption></figure>)}
          </div>
          <dl>
            {studentFields(classes || [], sessionNames).filter((f) => f.name && f.name !== 'age' && f.name !== 'transportPointId' && view[f.name] != null && view[f.name] !== '').map((f) => (
              <div key={f.name}><dt>{f.label}</dt><dd>{f.name === 'classId' ? className(view.classId) : String(view[f.name])}</dd></div>
            ))}
          </dl>
          <h4 className="section">Transport &amp; hostel</h4>
          <ServicesPanel student={view} readOnly={readOnly} onChanged={(r) => setView((v) => ({ ...v,
            transportPointId: r.transport.current?.pointId ?? null, transportFee: r.transport.current?.fee ?? 0, hostelFee: r.hostel.current?.fee ?? 0 }))} />
          <h4 className="section">Brothers &amp; sisters</h4>
          <FamilyPanel student={view} readOnly={readOnly} />
          <h4 className="section">Documents</h4>
          <p className="row">Admission form <DocButtons kind="admission" id={view.id} readOnly={readOnly} hasEmail={view.email} /></p>
          <p className="row">Admit card (next or latest exam) <DocButtons kind="admit" id={view.id} readOnly={readOnly} hasEmail={view.email} title={`Admit Card - ${view.name}`} /></p>
          <p className="row">Marksheet (all exams) <DocButtons kind="marksheet" id={view.id} readOnly={readOnly} hasEmail={view.email} /></p>
          <h4 className="section">Transfer certificate</h4>
          <TcStep student={view} readOnly={readOnly} />
        </Modal>
      )}
    </Card>
  );
}

// ---------------- exams ----------------

const EXAM_TYPES = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY', 'UNIT_TEST'];

export function Exams({ readOnly }) {
  const [classes] = useLoad('/api/school/classes');
  const [classId, setClassId] = useState('');
  const [tab, setTab] = useState('Exams');
  return (
    <>
      <div className="row bar">
        <ClassPicker classes={classes} value={classId} onChange={setClassId} />
        {['Exams', 'Subjects', 'Marks', 'Results', 'Report card', 'Admit cards'].map((t) => (
          <button key={t} className={tab === t ? '' : 'ghost'} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {!classId ? <p className="muted">Select a class</p> : <ExamTab key={classId + tab} tab={tab} classId={classId} readOnly={readOnly} />}
    </>
  );
}

function ExamTab({ tab, classId, readOnly }) {
  const base = '/api/school/classes/' + classId;
  const { names: sessionNames } = useSessions();
  const [exams] = useLoad(base + '/exams');
  const [examId, setExamId] = useState('');
  const [subjects] = useLoad(base + '/subjects');
  // one date box per subject; they travel to the server as { subjectId: date }
  const examForm = (e) => {
    const dates = e.subjectDates ? JSON.parse(e.subjectDates) : {};
    return { ...e, ...Object.fromEntries(Object.entries(dates).map(([id, d]) => ['paper' + id, d])) };
  };
  const examBody = (v) => {
    if (!subjects) throw new Error('Subjects are still loading. Press Save again');
    return { ...v, examDate: v.examDate || null,
      subjectDates: Object.fromEntries(subjects.filter((s) => v['paper' + s.id]).map((s) => [s.id, v['paper' + s.id]])) };
  };
  if (tab === 'Subjects') {
    return <Crud title="Subjects" readOnly={readOnly} listPath={base + '/subjects'} addPath={base + '/subjects'}
      itemPath={(id) => '/api/school/subjects/' + id}
      fields={[{ name: 'name', label: 'Subject', required: true }, { name: 'maxMarks', label: 'Out of', type: 'number', required: true, min: 1 },
        { name: 'passMarks', label: 'Pass marks', type: 'number', required: true }]}
      cols={[['Subject', 'name'], ['Out of', 'maxMarks'], ['Pass marks', 'passMarks']]} />;
  }
  if (tab === 'Exams') {
    return <Crud title="Exams" readOnly={readOnly} listPath={base + '/exams'} addPath={base + '/exams'}
      itemPath={(id) => '/api/school/exams/' + id} defaults={{ examDate: today(), session: sessionOfDate() }}
      toForm={examForm} toBody={examBody}
      fields={[{ name: 'name', label: 'Exam name', required: true }, sel('type', 'Type', EXAM_TYPES, { required: true }),
        sel('session', 'Session', sessionNames, { required: true }), { name: 'examDate', label: 'Date', type: 'date', hint: 'If you give subject dates below, the first paper date is used' },
        ...(subjects?.length ? [{ section: 'Date of each subject’s paper' }] : []),
        ...(subjects || []).map((s) => ({ name: 'paper' + s.id, label: s.name, type: 'date' }))]}
      cols={[['Exam', 'name'], ['Type', 'type'], ['Session', 'session'], ['Date', 'examDate'],
        ['Subject dates', (e) => {
          const dates = e.subjectDates ? JSON.parse(e.subjectDates) : {};
          const list = (subjects || []).filter((s) => dates[s.id]).sort((a, b) => dates[a.id].localeCompare(dates[b.id]));
          return list.length ? list.map((s) => <div key={s.id}>{s.name}: {dates[s.id]}</div>) : '-';
        }]]} />;
  }
  if (tab === 'Admit cards') return <AdmitCardsTab classId={classId} readOnly={readOnly} />;
  if (tab === 'Report card') return <ReportCard classId={classId} exams={exams} readOnly={readOnly} />;
  return (
    <>
      <div className="row bar">
        <select value={examId} onChange={(e) => setExamId(e.target.value)}>
          <option value="">Select exam</option>
          {exams?.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      {examId && (tab === 'Marks'
        ? <MarksEntry key={examId} classId={classId} examId={examId} readOnly={readOnly} />
        : <Results key={examId} examId={examId} />)}
    </>
  );
}

function MarksEntry({ classId, examId, readOnly }) {
  const [subjects] = useLoad(`/api/school/classes/${classId}/subjects`);
  const [students] = useLoad('/api/school/students?classId=' + classId);
  const [saved] = useLoad(`/api/school/exams/${examId}/marks`);
  const [changed, setChanged] = useState({});
  if (!subjects || !students || !saved) return <Skeleton rows={3} />;
  if (!subjects.length) return <p className="muted">Add subjects for this class first</p>;
  const value = (st, sub) => {
    const k = st + ':' + sub;
    if (k in changed) return changed[k];
    const m = saved.find((x) => x.studentId === st && x.subjectId === sub);
    return m ? (m.absent ? 'AB' : String(m.obtained)) : '';
  };
  async function save() {
    const body = Object.entries(changed).map(([k, v]) => {
      const [studentId, subjectId] = k.split(':').map(Number);
      const absent = v.trim().toUpperCase() === 'AB';
      return { studentId, subjectId, absent, obtained: absent || v.trim() === '' ? null : Number(v) };
    });
    if (body.some((r) => Number.isNaN(r.obtained))) return toast('Enter a number or AB', true);
    await run(() => api(`/api/school/exams/${examId}/marks`, { method: 'PUT', body }));
  }
  return (
    <Card title="Enter marks (type AB for absent)" tools={!readOnly && <button onClick={save}>Save marks</button>}>
      <Table rows={students} cols={[['Roll', 'rollNo'], ['Student', 'name'],
        ...subjects.map((sub) => [`${sub.name} (/${sub.maxMarks})`, (s) => (
          <input className="mark" disabled={readOnly} value={value(s.id, sub.id)}
            onChange={(e) => setChanged({ ...changed, [s.id + ':' + sub.id]: e.target.value })} />
        )])]} />
    </Card>
  );
}

function Results({ examId }) {
  const [r] = useLoad(`/api/school/exams/${examId}/results`);
  if (!r) return <Skeleton rows={3} />;
  return (
    <>
      <Stats items={[['Topper', r.toppers.join(', ') || '-'], ['Class average', r.average + '%'], ['Passed', r.passed], ['Failed', r.failed]]} />
      <Card title="Rank list" tools={<><button className="ghost" onClick={() => window.print()}>Print</button>
        <button className="ghost" onClick={() => csv('results.csv', r.rows)}>CSV</button></>}>
        <Table rows={r.rows} cols={[['Rank', 'rank'], ['Roll', 'rollNo'], ['Name', 'name'], ['Total', (x) => `${x.total} / ${x.max}`],
          ['%', 'percent'], ['Grade', 'grade'], ['Result', 'result']]} empty="No marks entered" />
      </Card>
    </>
  );
}

function ReportCard({ classId, exams, readOnly }) {
  const [students] = useLoad('/api/school/students?classId=' + classId);
  const [sid, setSid] = useState('');
  const [pick, setPick] = useState('');   // '' = all, 'type=YEARLY', 'examId=3'
  const query = pick ? '?' + pick : '';
  const [report] = useLoad(sid ? `/api/school/students/${sid}/report${query}` : null);
  const student = students?.find((s) => String(s.id) === sid);
  return (
    <Card title="Student report">
      <div className="row">
        <select value={sid} onChange={(e) => setSid(e.target.value)}>
          <option value="">Select student</option>
          {students?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">All exams</option>
          {EXAM_TYPES.map((t) => <option key={t} value={'type=' + t}>All {t}</option>)}
          {exams?.map((e) => <option key={e.id} value={'examId=' + e.id}>{e.name}</option>)}
        </select>
        {student && report?.length > 0 && <DocButtons kind="marksheet" id={student.id} query={query} readOnly={readOnly} hasEmail={student.email} />}
      </div>
      {sid && report?.length === 0 && <p className="muted">No marks for this selection</p>}
      {report?.map((e) => (
        <div key={e.examId}>
          <h4 className="section">{e.exam}: {e.percent}% , grade {e.grade}, {e.passed ? 'PASS' : 'FAIL'}</h4>
          <Table rows={e.lines} cols={[['Subject', 'subject'], ['Marks', 'obtained'], ['Out of', 'max'], ['Status', (l) => (l.passed ? 'Pass' : 'Fail')]]} />
        </div>
      ))}
    </Card>
  );
}
