import React, { useRef, useState } from 'react';
import { api, toast } from './api.js';
import { Icon, Modal } from './ui.jsx';

/** Header of a CSV (any spelling) -> field the server knows. Spaces, dots, apostrophes and capitals do not matter. */
const ALIASES = {
  admissionNo: ['admno', 'admissionno', 'admissionnumber', 'admno.'],
  rollNo: ['rollno', 'roll', 'rollnumber'],
  name: ['studentname', 'name', 'student'],
  dob: ['dateofbirth', 'dob', 'birthdate'],
  gender: ['gender', 'sex'], bloodGroup: ['bloodgroup'], category: ['category', 'caste'], religion: ['religion'],
  aadhaarNo: ['aadharno', 'aadhaarno', 'aadhaar', 'aadhar', 'aadhaarnumber', 'aadharnumber'],
  country: ['country'], email: ['email', 'emailid'],
  idType: ['idtype', 'idcardtype'], idNumber: ['idnumber', 'idcardno', 'otheridno'],
  fatherName: ['fathersname', 'fathername', 'father'], fatherQualification: ['fatherqualification', 'fatherhighestqualification'],
  fatherOccupation: ['fatheroccupation'], fatherIncome: ['fatherincome', 'fatherincomeperyear'],
  fatherMobile: ['fathermobile', 'fatherphone'], fatherWhatsapp: ['fatherwhatsapp'],
  motherName: ['mothersname', 'mothername', 'mother'], motherQualification: ['motherqualification', 'motherhighestqualification'],
  motherOccupation: ['motheroccupation'], motherIncome: ['motherincome', 'motherincomeperyear'],
  motherMobile: ['mothermobile', 'motherphone'], motherWhatsapp: ['motherwhatsapp'],
  presentAddress: ['presentaddress', 'address'], presentLandmark: ['presentlandmark', 'landmark'],
  presentDistrict: ['presentdistrict', 'district'], presentCity: ['presentcity', 'city'],
  presentState: ['presentstate', 'state'], presentPincode: ['presentpincode', 'pincode', 'pin'],
  permanentAddress: ['permanentaddress'], permanentLandmark: ['permanentlandmark'], permanentDistrict: ['permanentdistrict'],
  permanentCity: ['permanentcity'], permanentState: ['permanentstate'], permanentPincode: ['permanentpincode'],
  previousSchool: ['previousschool', 'nameofschoolattended', 'schoolattended'], previousClass: ['previousclass'],
  passingYear: ['passingyear', 'yearofpassing'], tcNo: ['tcno'], udiseCode: ['udisecode', 'udise'],
  session: ['session'], class: ['class', 'classname', 'std', 'standard'], section: ['section', 'sec'],
  admissionDate: ['admissiondate', 'dateofadmission'],
  tuitionFee: ['tuitionfee', 'monthlytuitionfee', 'monthlyfee', 'fee'], transportFee: ['transportfee', 'monthlytransportfee'],
  transportRoute: ['transportroute'], hostelFee: ['hostelfee', 'monthlyhostelfee'],
  discountPercent: ['discount', 'discountpercent', 'feediscount', 'tuitiondiscount'], openingDues: ['openingdues', 'olddues', 'previousdues'],
  freeStudent: ['freestudent', 'free'],
  classCategory: ['classcategory'], studentType: ['studenttype'], rte: ['rte'], medicalHistory: ['medicalhistory'],
  pen: ['pen', 'permanenteducationno', 'permanenteducationnumber'], minority: ['minority', 'minoritysection'],
  apaarId: ['apaarid', 'apaar'], height: ['height'], weight: ['weight'], remark: ['remark', 'remarks'],
};
const LOOKUP = {};
Object.entries(ALIASES).forEach(([key, list]) => { LOOKUP[key.toLowerCase()] = key; list.forEach((a) => { LOOKUP[a.replace(/[^a-z0-9]/g, '')] = key; }); });
const fieldOf = (header) => LOOKUP[String(header).toLowerCase().replace(/[^a-z0-9]/g, '')] || null;

/** Small CSV reader: quotes, commas inside quotes, new lines inside quotes, BOM, and , ; or tab as the separator. */
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const sep = [',', ';', '\t'].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const TEMPLATE_HEAD = ['Adm No', 'Roll No', 'Student Name', 'Date Of Birth', 'Gender', 'Class', 'Section', 'Blood Group', 'Category', 'Religion',
  'Aadhar No', 'Email', "Father's Name", 'Father Mobile', 'Father Whatsapp', "Mother's Name", 'Mother Mobile', 'Present Address', 'City',
  'District', 'State', 'Pincode', 'Previous School', 'Admission Date', 'Transport Fee', 'Discount'];
const TEMPLATE_ROW = ['1001', '1', 'Aarav Kumar', '15/04/2015', 'Male', '4', 'A', 'B+', 'General', 'Hindu', '123456789012', 'aarav@example.com',
  'Rakesh Kumar', '9876543210', '9876543210', 'Sunita Kumar', '9876500000', 'Main Road', 'Patna', 'Patna', 'Bihar', '800001', '', '01/04/2026', '', '0'];

function downloadTemplate() {
  const cell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const text = [TEMPLATE_HEAD, TEMPLATE_ROW].map((r) => r.map(cell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' }));
  a.download = 'student-import-template.csv'; a.click();
}

/**
 * Import many students from a CSV file.
 *  - a class chosen in the list: every student of the file goes to that class
 *  - "Find the class from the file": each row's Class (and Section) column decides, so one file can fill the whole school
 */
export function StudentImport({ classes, classLabel, initialClass = '', session, onClose, onDone }) {
  const [classId, setClassId] = useState(initialClass);
  const [file, setFile] = useState(null);
  const [parsed, setParsed] = useState(null);      // { rows, ignored, hasClass }
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function pick(f) {
    setResult(null); setParsed(null); setFile(f);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast('File is too big (5 MB limit)', true);
    const grid = parseCsv(await f.text()).filter((r) => r.some((c) => c.trim() !== ''));
    if (grid.length < 2) return toast('The file has no student rows. Use the template to see the format', true);
    const cols = grid[0].map((h) => ({ header: h.trim(), key: fieldOf(h) }));
    const rows = grid.slice(1).map((r, i) => {
      const o = { _line: String(i + 2) };
      cols.forEach((c, n) => { if (c.key && r[n] != null && !(c.key in o)) o[c.key] = r[n].trim(); });
      return o;
    });
    if (rows.length > 1000) return toast('A file can have up to 1000 students. Split it and import in parts', true);
    if (!cols.some((c) => c.key === 'admissionNo') || !cols.some((c) => c.key === 'name')) {
      return toast('The file needs at least the columns "Adm No" and "Student Name". Download the template to see all columns', true);
    }
    setParsed({ rows, ignored: cols.filter((c) => !c.key && c.header).map((c) => c.header), hasClass: cols.some((c) => c.key === 'class') });
  }

  async function send(dryRun) {
    setBusy(true);
    try {
      const r = await api('/api/school/students/import', {
        method: 'POST', timeout: 180000,
        body: { classId: classId ? Number(classId) : null, session, dryRun, rows: parsed.rows },
      });
      setResult(r);
      if (!dryRun) { toast(r.message, r.added ? false : true); if (r.added) onDone?.(); }
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  }

  const needsClassColumn = !classId && parsed && !parsed.hasClass;
  const chosen = classes.find((c) => String(c.id) === String(classId));

  return (
    <Modal title="Import students from CSV" onClose={onClose} wide>
      <p className="muted">Save your Excel sheet as <b>CSV</b> and upload it. <button type="button" className="small ghost" onClick={downloadTemplate}><Icon name="download" size={14} /> Download template</button></p>

      <label>
        <span>Which class are these students for?</span>
        <select value={classId} onChange={(e) => { setClassId(e.target.value); setResult(null); }}>
          <option value="">Find the class from the file (whole school)</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)} - all students of the file</option>)}
        </select>
        <small>{chosen ? `Every student in the file will be added to ${classLabel(chosen)}.` : 'The file must have a Class column (and a Section column if a class has sections). Each student goes to the class written in the file.'}</small>
      </label>

      <div className="row" style={{ margin: '12px 0' }}>
        <button type="button" onClick={() => input.current?.click()}><Icon name="upload" size={14} /> {file ? 'Choose another file' : 'Choose CSV file'}</button>
        <input ref={input} type="file" hidden accept=".csv,text/csv" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
        {file && <span className="muted">{file.name}</span>}
      </div>

      {parsed && (
        <>
          <p><b>{parsed.rows.length}</b> students found in the file.</p>
          {parsed.ignored.length > 0 && <p className="muted">Not used (unknown column names): {parsed.ignored.join(', ')}</p>}
          {needsClassColumn && <p className="bad">This file has no Class column. Choose a class above, or add a Class column.</p>}
          <div className="row">
            <button type="button" className="ghost" disabled={busy || needsClassColumn} onClick={() => send(true)}>Check the file first</button>
            <button type="button" disabled={busy || needsClassColumn} onClick={() => send(false)}>{busy ? 'Please wait…' : `Import ${parsed.rows.length} students`}</button>
          </div>
        </>
      )}

      {result && (
        <div style={{ marginTop: 12 }}>
          <p><b>{result.message}</b></p>
          {result.errors.length > 0 && (
            <div className="scroll" style={{ maxHeight: 260 }}>
              <table>
                <thead><tr><th>Row</th><th>Adm no</th><th>Name</th><th>Problem</th></tr></thead>
                <tbody>{result.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.admissionNo === 'null' ? '' : e.admissionNo}</td><td>{e.name === 'null' ? '' : e.name}</td><td className="bad">{e.message}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {result.dryRun && result.failed > 0 && <p className="muted">Fix these rows in your file and check again. When you import, rows with a problem are skipped and the others are added.</p>}
        </div>
      )}
    </Modal>
  );
}
