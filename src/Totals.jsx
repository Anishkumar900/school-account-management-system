import { getYear } from './api.js';
import { sessionOfDate } from './Sessions.jsx';
import React, { useState } from 'react';
import { toast } from './api.js';
import { Badge, Card, SearchBox, Stats, Table, rs, today, useLoad, LoadState } from './ui.jsx';
import { FeeModal } from './Money.jsx';
import { SalaryModal, monthName } from './Salary.jsx';

/**
 * Admin dashboard: everything the system calculated for one month, each row opens the same screen
 * that is used to enter fees / salaries, where the amount can be changed (overridden) or put back to automatic.
 */
export function Totals({ readOnly }) {
  const [month, setMonth] = useState(getYear() && getYear() < sessionOfDate() ? `${getYear().slice(5)}-03` : today().slice(0, 7));
  const [t, load, error] = useLoad('/api/school/dashboard/totals?month=' + month);
  const [classes] = useLoad('/api/school/classes');
  const [staff] = useLoad('/api/school/staff');
  const [q, setQ] = useState('');
  const [studentId, setStudentId] = useState(null);
  const [member, setMember] = useState(null);

  const picker = <input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />;
  if (!t) return <Card title="Auto-calculated totals" tools={picker}><LoadState error={error} stats /></Card>;

  const needle = q.trim().toLowerCase();
  const students = t.students.filter((r) => !needle || [r.name, r.admissionNo].some((x) => String(x ?? '').toLowerCase().includes(needle)));
  const shown = students.slice(0, 50);
  const days = (r) => (r.activeDays < r.daysInMonth
    ? <><b>{r.activeDays}</b> of {r.daysInMonth} <Badge tone="blue">Part month</Badge></> : <span>{r.activeDays} of {r.daysInMonth}</span>);
  const openStaff = (row) => {
    const full = (staff || []).find((x) => x.id === row.staffId);
    if (full) setMember(full); else toast('Staff details are still loading. Try again', true);
  };

  return (
    <>
      <Card title={`Auto-calculated totals for ${monthName(month)}`} tools={picker}>
        <p className="muted">Part months are counted by exact days (a student who joined on the 21st of a 30-day month pays 10/30; a teacher who worked 10 days of a ₹30,000 month gets ₹10,000).
          Open any row below to change the amount.</p>
        <Stats items={[
          ['Fees for the month', rs(t.feesExpected), 'rupee', 'blue'], ['Transport (included)', rs(t.transportExpected), 'bus', 'violet'],
          ['Fees collected', rs(t.feesCollected), 'wallet', 'green'], ['Total dues', rs(t.duesTotal), 'clock', 'red'],
          ['Salaries (automatic)', rs(t.payrollAuto), 'briefcase', 'amber'],
          ['Salaries (after your changes)', rs(t.payrollFinal), 'trend', Number(t.payrollFinal) === Number(t.payrollAuto) ? 'blue' : 'amber'],
        ]} />
      </Card>

      <Card title={`Student fees for ${monthName(month)} (${students.length})`} tools={<SearchBox value={q} onChange={setQ} placeholder="Search name or adm no" />}>
        <Table rows={shown} empty="No students in this month"
          cols={[['Name', (r) => <b>{r.name}</b>], ['Days enrolled', days], ['Monthly fee', (r) => rs(r.monthlyFee)],
            ['Fee for this month', (r) => <b>{rs(r.monthFee)}</b>], ['Transport', (r) => (Number(r.transport) > 0 ? rs(r.transport) : <span className="muted">-</span>)],
            ['Dues', (r) => (Number(r.dues) > 0 ? <b className="bad">{rs(r.dues)}</b> : <span className="muted">-</span>)]]}
          actions={(r) => <button className="small" onClick={() => setStudentId(r.studentId)}>{readOnly ? 'View' : 'Edit / override'}</button>} />
        {students.length > shown.length && <p className="muted">Showing the first {shown.length}. Use the search to find the others.</p>}
      </Card>

      <Card title={`Staff salaries for ${monthName(month)} (${t.staff.length})`}>
        <Table rows={t.staff} empty="No staff working in this month"
          cols={[['Name', (r) => <><b>{r.name}</b><br /><small className="muted">{r.designation}</small></>], ['Days worked', days],
            ['Monthly salary', (r) => rs(r.monthlySalary)], ['Automatic salary', (r) => rs(r.autoSalary)],
            ['Salary for month', (r) => <><b>{rs(r.salary)}</b>{r.overridden && <> <Badge tone="amber">Overridden</Badge></>}</>],
            ['Status', (r) => (r.slipId ? <Badge tone="green">Entered</Badge> : <Badge tone="grey">Not entered yet</Badge>)]]}
          actions={(r) => <button className="small" onClick={() => openStaff(r)}>{readOnly ? 'View' : r.slipId ? 'Edit / override' : 'Pay / override'}</button>} />
      </Card>

      {studentId && <FeeModal studentId={studentId} classes={classes} readOnly={readOnly} onClose={() => { setStudentId(null); load(); }} />}
      {member && <SalaryModal staff={member} readOnly={readOnly} onClose={() => { setMember(null); load(); }} />}
    </>
  );
}
