import React, { useRef, useState } from 'react';
import { api, toast } from './api.js';
import { Icon, Modal } from './ui.jsx';
import { parseCsv } from './StudentImport.jsx';

/**
 * Header of a CSV (any spelling) -> field. Spaces, dots and capitals do not matter, so a school's own sheet works as it is:
 * "Adm No.", "Name" and "Transport" (a cell like "REWASI - 1100") are understood. Other columns (Class, Mobile, Amount ...) are ignored.
 */
const ALIASES = {
  admissionNo: ['admno', 'admissionno', 'admissionnumber'],
  name: ['studentname', 'name', 'student'],
  pickupPoint: ['pickuppoint', 'transport', 'transportroute', 'route', 'routename', 'point', 'pickup'],
  fee: ['fee', 'transportfee', 'monthlyfee', 'monthlytransportfee', 'pickupfee'],
};
const LOOKUP = {};
Object.entries(ALIASES).forEach(([key, list]) => list.forEach((a) => { LOOKUP[a] = key; }));
const fieldOf = (header) => LOOKUP[String(header).toLowerCase().replace(/[^a-z0-9]/g, '')] || null;

const TEMPLATE = [
  ['Adm No', 'Student Name', 'Class', 'Pickup Point', 'Monthly Fee'],
  ['1001', 'Aarav Kumar', '4', 'Gandhi Chowk', '600'],
  ['1002', 'Diya Singh', '2', 'Rewasi - 1100', ''],
  ['1003', 'Kabir Ansari', '5', 'None', ''],
  ['1004', 'Meera Devi', '3', '', ''],
];

function downloadTemplate() {
  const cell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const text = TEMPLATE.map((r) => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
  a.download = 'transport-import-template.csv'; a.click();
}

/**
 * Give many students a pickup point from a CSV.
 * Students are found by admission no. The pickup point is written as "Name - fee" in one column, or as a name with a Fee column.
 */
export function TransportImport({ onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);   // { rows, ignored }
  const [create, setCreate] = useState(true);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function pick(f) {
    setResult(null); setParsed(null); setFile(f);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast('File is too big (5 MB limit)', true);
    const grid = parseCsv(await f.text()).filter((r) => r.some((c) => c.trim() !== ''));
    // a title line above the header (like the school name in the sheet) is skipped
    let h = grid.findIndex((r) => r.some((c) => fieldOf(c) === 'admissionNo') && r.some((c) => fieldOf(c) === 'pickupPoint'));
    if (h < 0) return toast('The file needs the columns "Adm No" and "Pickup Point" (or "Transport"). Download the template to see the format', true);
    const cols = grid[h].map((c) => ({ header: c.trim(), key: fieldOf(c) }));
    const rows = grid.slice(h + 1).map((r) => {
      const o = { _line: String(grid.indexOf(r) + 1) };
      cols.forEach((c, n) => { if (c.key && r[n] != null && !(c.key in o)) o[c.key] = r[n].trim(); });
      return o;
    }).filter((o) => o.admissionNo || o.pickupPoint);
    if (!rows.length) return toast('The file has no rows. Use the template to see the format', true);
    if (rows.length > 2000) return toast('A file can have up to 2000 rows. Split it and import in parts', true);
    setParsed({ rows, ignored: cols.filter((c) => !c.key && c.header).map((c) => c.header) });
  }

  async function send(dryRun) {
    setBusy(true);
    try {
      const r = await api('/api/school/transport-points/import', {
        method: 'POST', timeout: 180000, body: { dryRun, createPoints: create, rows: parsed.rows },
      });
      setResult(r);
      if (!dryRun) { toast(r.message, r.assigned || r.removed ? false : true); if (r.assigned || r.removed || r.newPoints) onDone?.(); }
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  const problems = (list, tone) => list.length > 0 && (
    <div className="scroll" style={{ maxHeight: 220, marginTop: 8 }}>
      <table>
        <thead><tr><th>Row</th><th>Adm no</th><th>Name</th><th>{tone === 'bad' ? 'Problem' : 'Note'}</th></tr></thead>
        <tbody>{list.map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.admissionNo === 'null' ? '' : e.admissionNo}</td><td>{e.name === 'null' ? '' : e.name}</td><td className={tone === 'bad' ? 'bad' : 'muted'}>{e.message}</td></tr>)}</tbody>
      </table>
    </div>
  );

  return (
    <Modal title="Import transport from CSV" onClose={onClose} wide>
      <p className="muted">Gives students their pickup point in one go. Save your Excel sheet as <b>CSV</b> and upload it.{' '}
        <button type="button" className="small ghost" onClick={downloadTemplate}><Icon name="download" size={14} /> Download template</button></p>
      <ul className="muted">
        <li>Students are found by <b>Adm No</b>. They must already be added.</li>
        <li><b>Pickup Point</b> can be <code>Rewasi - 1100</code> (name and monthly fee together), or a name with a <b>Monthly Fee</b> column.</li>
        <li>Leave it empty to leave the student as is. Write <code>None</code> to take transport off.</li>
        <li>A pickup point that already exists keeps its fee in the system. Other columns in your file are ignored.</li>
      </ul>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={create} onChange={(e) => { setCreate(e.target.checked); setResult(null); }} />
        <span>Create pickup points that do not exist yet</span>
      </label>

      <div className="row" style={{ margin: '12px 0' }}>
        <button type="button" onClick={() => input.current?.click()}><Icon name="upload" size={14} /> {file ? 'Choose another file' : 'Choose CSV file'}</button>
        <input ref={input} type="file" hidden accept=".csv,text/csv" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
        {file && <span className="muted">{file.name}</span>}
      </div>

      {parsed && (
        <>
          <p><b>{parsed.rows.length}</b> rows found in the file.</p>
          {parsed.ignored.length > 0 && <p className="muted">Not used: {parsed.ignored.join(', ')}</p>}
          <div className="row">
            <button type="button" className="ghost" disabled={busy} onClick={() => send(true)}>Check the file first</button>
            <button type="button" disabled={busy} onClick={() => send(false)}>{busy ? 'Please wait…' : `Import ${parsed.rows.length} rows`}</button>
          </div>
        </>
      )}

      {result && (
        <div style={{ marginTop: 12 }}>
          <p><b>{result.message}</b></p>
          {problems(result.errors, 'bad')}
          {result.warnings.length > 0 && <p className="muted" style={{ marginTop: 8 }}>{result.warnings.length} note(s), these rows are still imported:</p>}
          {problems(result.warnings, 'warn')}
          {result.dryRun && result.failed > 0 && <p className="muted">Fix these rows in your file and check again. When you import, rows with a problem are skipped and the others are saved.</p>}
        </div>
      )}
    </Modal>
  );
}
