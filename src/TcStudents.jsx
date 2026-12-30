import React, { useState } from 'react';
import { Badge, Card, LoadState, Modal, SearchBox, Table, rs, useLoad } from './ui.jsx';
import { TcStep } from './Docs.jsx';
import { FeeModal } from './Money.jsx';
import { searchStudents } from './GlobalSearch.jsx';

/** Students who were given a TC. Fees and dues are kept here; "Undo TC" (inside the TC window) puts a student back everywhere. */
export function TcStudents({ readOnly }) {
  const [list, load, error] = useLoad('/api/school/tc-students');
  const [classes] = useLoad('/api/school/classes');
  const [search, setSearch] = useState('');
  const [tc, setTc] = useState(null);
  const [fee, setFee] = useState(null);
  if (!list) return <LoadState error={error} onRetry={load} rows={6} />;
  const rows = search.trim() ? searchStudents(list, search) : list;
  const className = (id) => { const c = classes?.find((x) => x.id === id); return c ? `${c.name} - ${c.section}` : '-'; };

  return (
    <Card title={`TC Students (${rows.length})`} tools={<SearchBox placeholder="Search by student name or admission no" value={search} onChange={setSearch} />}>
      <Table rows={rows} empty={list.length ? 'No student matches your search' : 'No TC has been given yet'}
        cols={[['Adm no', 'admissionNo'], ['Name', 'name'], ['Class', (r) => className(r.classId)], ['Date of leaving', 'leftOn'],
          ['Paid', (r) => rs(r.totalPaid)], ['Dues', (r) => (Number(r.dues) > 0 ? <b className="bad">{rs(r.dues)}</b> : <Badge tone="green">No dues</Badge>)]]}
        actions={(r) => (
          <>
            <button className="small" onClick={() => setTc(r)}>{readOnly ? 'TC' : 'TC / Undo'}</button>
            <button className="small ghost" onClick={() => setFee(r.studentId)}>Fees</button>
          </>
        )} />
      {tc && (
        <Modal title={tc.name} onClose={() => { setTc(null); load(); }}>
          <TcStep student={{ ...tc, id: tc.studentId }} readOnly={readOnly} onUndone={() => { setTc(null); load(); }} />
        </Modal>
      )}
      {fee && <FeeModal studentId={fee} classes={classes} readOnly={readOnly} onClose={() => { setFee(null); load(); }} />}
    </Card>
  );
}
