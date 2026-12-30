import React, { useState } from 'react';
import { openPdf, previewPdf } from './api.js';
import { Badge, DocButtons, Icon, SearchBox, Skeleton, Table, today, useLoad } from './ui.jsx';

const dayCount = (date) => Math.round((new Date(date + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
const niceDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const whenText = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 0 ? `In ${n} days` : `${-n} day${n === -1 ? '' : 's'} ago`);

/** The day the last paper is held: the latest of the exam date and the subject dates. */
const endOf = (e) => [e.examDate, ...Object.values(e.subjectDates ? JSON.parse(e.subjectDates) : {})].sort().pop();
/** Admit cards stay available for 2 months after the exam ends (the server checks this too). */
const isOpen = (e) => {
  const [y, m, d] = endOf(e).split('-').map(Number);
  const lastDayOfMonth = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  return today() <= new Date(Date.UTC(y, m + 1, Math.min(d, lastDayOfMonth))).toISOString().slice(0, 10);
};

/** Running and upcoming exams first (nearest on top), then those finished in the last 2 months. */
function splitExams(exams) {
  const dated = (exams || []).filter((e) => e.examDate);
  return {
    upcoming: dated.filter((e) => endOf(e) >= today()).sort((a, b) => a.examDate.localeCompare(b.examDate)),
    earlier: dated.filter((e) => endOf(e) < today() && isOpen(e)).sort((a, b) => endOf(b).localeCompare(endOf(a))),
  };
}

const rollOf = (s) => (s.rollNo && /^\d+$/.test(String(s.rollNo).trim()) ? Number(s.rollNo) : Number.MAX_SAFE_INTEGER);

/** Exams page tab: pick an exam of the class, then print or download the admit cards of every student at once, or one by one. */
export function AdmitCardsTab({ classId, readOnly }) {
  const [exams] = useLoad(`/api/school/classes/${classId}/exams`);
  const [students] = useLoad(`/api/school/students?classId=${classId}`);
  const [examId, setExamId] = useState('');
  const [perPage, setPerPage] = useState(2);
  const [q, setQ] = useState('');
  if (!exams || !students) return <Skeleton rows={4} />;

  const { upcoming, earlier } = splitExams(exams);
  const chosen = [...upcoming, ...earlier].find((e) => String(e.id) === String(examId)) || upcoming[0] || earlier[0] || null;
  if (!chosen) {
    return (
      <div className="note warning">
        {exams.length
          ? 'No exam of this class has an admit card now. Give an exam a date in the Exams tab. Admit cards close 2 months after an exam ends.'
          : 'This class has no exam yet. Create an exam (with its date) in the Exams tab and the admit cards appear here.'}
      </div>
    );
  }
  const days = dayCount(chosen.examDate);
  const needle = q.trim().toLowerCase();
  const list = [...students].sort((a, b) => rollOf(a) - rollOf(b) || a.name.localeCompare(b.name))
    .filter((s) => !needle || [s.name, s.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle)));
  const batch = `/api/school/documents/admit-cards?examId=${chosen.id}&perPage=${perPage}`;
  const title = `Admit cards - ${chosen.name}`;

  return (
    <>
      <div className="admit-hero">
        <div>
          <small>{days >= 0 ? 'Upcoming exam' : endOf(chosen) >= today() ? 'Exam going on' : 'Earlier exam'}</small>
          <h3>{chosen.name}</h3>
          <p>{chosen.type?.replace('_', ' ').toLowerCase()} · session {chosen.session}</p>
        </div>
        <div className="admit-date">
          <b>{chosen.examDate ? niceDate(chosen.examDate) : 'No date'}</b>
          <Badge tone={days < 0 ? 'grey' : days <= 3 ? 'amber' : 'green'}>{whenText(days)}</Badge>
        </div>
      </div>

      <div className="row bar">
        <label className="inline-field"><span>Exam</span>
          <select value={chosen.id} onChange={(e) => setExamId(e.target.value)}>
            {upcoming.length > 0 && <optgroup label="Upcoming">{upcoming.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.examDate}</option>)}</optgroup>}
            {earlier.length > 0 && <optgroup label="Earlier">{earlier.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.examDate}</option>)}</optgroup>}
          </select>
        </label>
        <div className="seg" role="group" aria-label="Cards per page">
          <button type="button" className={perPage === 2 ? '' : 'ghost'} onClick={() => setPerPage(2)}>2 cards per page</button>
          <button type="button" className={perPage === 1 ? '' : 'ghost'} onClick={() => setPerPage(1)}>1 card per page</button>
        </div>
      </div>

      <div className="row bar">
        <button onClick={() => previewPdf(batch, 'admit-cards.pdf', { title })}><Icon name="eye" size={16} /> Preview all {students.length} cards</button>
        <button className="ghost" onClick={() => openPdf(batch, 'admit-cards.pdf', true)}><Icon name="print" size={16} /> Print all</button>
        <button className="ghost" onClick={() => openPdf(batch, 'admit-cards.pdf')}><Icon name="download" size={16} /> Download all</button>
      </div>
      <p className="muted small-text">Every card has the school header, student photo and details, the exam date, the class subjects with their paper dates and a column for the invigilator’s sign, instructions and signature lines. Use “1 card per page” for classes with many subjects.</p>

      <div className="row bar"><SearchBox value={q} onChange={setQ} placeholder="Search by student name or admission no…" /></div>
      <Table rows={list} empty={students.length ? 'No student matches your search.' : 'There are no students in this class yet.'} cols={[
        ['Roll', (s) => s.rollNo || '-'], ['Student', (s) => <b>{s.name}</b>], ['Admission no', 'admissionNo'],
        ['Admit card', (s) => <span className="row"><DocButtons kind="admit" id={s.id} query={`?examId=${chosen.id}`} readOnly={readOnly} hasEmail={s.email} title={`Admit Card - ${s.name}`} /></span>],
      ]} />
    </>
  );
}

/** Documents page step: choose the exam for one student, then preview / print / email. */
export function AdmitStep({ student, readOnly }) {
  const [exams] = useLoad(`/api/school/classes/${student.classId}/exams`);
  const [pick, setPick] = useState('');
  if (!exams) return <Skeleton rows={3} />;
  const { upcoming, earlier } = splitExams(exams);
  const chosen = [...upcoming, ...earlier].find((e) => String(e.id) === String(pick)) || upcoming[0] || earlier[0] || null;
  if (!chosen) return <div className="note warning">No admit card now: create a dated exam in the Exams page. Admit cards close 2 months after an exam ends.</div>;
  const path = `/api/school/documents/admit/${student.id}`;
  const query = `?examId=${chosen.id}`;
  const days = dayCount(chosen.examDate);
  return (
    <div className="ready">
      <label className="field"><span>Which exam?</span>
        <select value={chosen.id} onChange={(e) => setPick(e.target.value)}>
          {upcoming.length > 0 && <optgroup label="Upcoming">{upcoming.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.examDate}</option>)}</optgroup>}
          {earlier.length > 0 && <optgroup label="Earlier">{earlier.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.examDate}</option>)}</optgroup>}
        </select>
      </label>
      <div className="note"><b>{chosen.name}</b> on {niceDate(chosen.examDate)} <Badge tone={days < 0 ? 'grey' : days <= 3 ? 'amber' : 'green'}>{whenText(days)}</Badge></div>
      <div className="row">
        <DocButtons kind="admit" id={student.id} query={query} readOnly={readOnly} hasEmail={student.email} title={`Admit Card - ${student.name}`} />
      </div>
      <p className="muted small-text">Preview opens full size. Print, Download and Email buttons are inside it.</p>
    </div>
  );
}
