import React, { useRef } from 'react';
import { api, imgUrl, toast } from './api.js';
import { Icon } from './ui.jsx';
import { prepareImage } from './imageCompress.js';

export { prepareImage };

export const ID_TYPES = ['Aadhaar', 'Voter ID', 'PAN card', 'Passport', 'Driving licence', 'Birth certificate', 'Other'];

const SLOTS = [
  ['student', 'photoUrl', 'Student photo', 'student'],
  ['father', 'fatherPhotoUrl', 'Father photo', 'parent'],
  ['mother', 'motherPhotoUrl', 'Mother photo', 'parent'],
  ['idfront', 'idFrontUrl', 'ID card - front', 'id'],
  ['idback', 'idBackUrl', 'ID card - back', 'id'],
];

/** Sends the chosen pictures of a saved student, one by one. Returns the names of the ones that failed. */
export async function uploadPending(studentId, pending) {
  const failed = [];
  for (const [who, item] of Object.entries(pending)) {
    try { await api(`/api/school/students/${studentId}/photo/${who}`, { method: 'POST', file: item.file }); }
    catch (e) { failed.push(SLOTS.find((s) => s[0] === who)?.[2] || who); }
  }
  return failed;
}

function Slot({ who, current, label, item, onPick, onClear }) {
  const file = useRef(null);
  const camera = useRef(null);
  const src = item?.preview || (current ? imgUrl(current) : '');
  async function chosen(e) {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const ready = await prepareImage(f, (m) => toast(m, 'info')); onPick(who, { file: ready, preview: URL.createObjectURL(ready) }); }
    catch (err) { toast(err.message, true); }
  }
  return (
    <div className="slot">
      <div className="slot-box">{src ? <img src={src} alt={label} /> : <span className="muted"><Icon name="image" size={24} /></span>}</div>
      <b>{label}</b>
      {item && <small className="muted">New picture, saved when you press Save</small>}
      <div className="row">
        <button type="button" className="small ghost" onClick={() => file.current?.click()}><Icon name="upload" size={14} /> {src ? 'Change' : 'Upload'}</button>
        <button type="button" className="small ghost" title="On a phone this opens the camera" onClick={() => camera.current?.click()}><Icon name="image" size={14} /> Camera</button>
        {item && <button type="button" className="small ghost danger-text" onClick={() => onClear(who)}>Undo</button>}
      </div>
      <input ref={file} type="file" hidden accept="image/*" onChange={chosen} />
      <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={chosen} />
    </div>
  );
}

/** Student, father, mother photos and the identity card (front and back). Everything is optional. */
export function StudentMedia({ student, pending, setPending, idType, setIdType }) {
  const pick = (who, item) => setPending((p) => ({ ...p, [who]: item }));
  const clear = (who) => setPending((p) => { const n = { ...p }; delete n[who]; return n; });
  const slot = ([who, field, label]) => (
    <Slot key={who} who={who} current={student[field]} label={label} item={pending[who]} onPick={pick} onClear={clear} />
  );
  return (
    <div className="media">
      <h4 className="section">Photos (all optional)</h4>
      <div className="slots">{SLOTS.filter((s) => s[3] !== 'id').map(slot)}</div>
      <h4 className="section">Identity card (Aadhaar, or any other ID if there is no Aadhaar)</h4>
      <label className="idtype"><span>ID card type</span>
        <select value={idType} onChange={(e) => setIdType(e.target.value)}>{ID_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <div className="slots">{SLOTS.filter((s) => s[3] === 'id').map(slot)}</div>
      <small className="muted">JPG or PNG. Scanned from a printer or scanner? Save the scan as a picture, then press Upload. On a phone, Camera takes the photo straight away. Big pictures are made smaller automatically.</small>
    </div>
  );
}
