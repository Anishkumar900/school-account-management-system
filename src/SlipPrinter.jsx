import React, { useState } from 'react';
import { openPdf, previewPdf } from './api.js';
import { Icon } from './ui.jsx';

/** Remembered in this browser only, so the counter keeps its last choice. */
const pref = (k, d) => { try { const v = localStorage.getItem('slip.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('slip.' + k, JSON.stringify(v)); } catch { /* private window: just not remembered */ } };

/** Small picture of the A4 sheet, laid out exactly like the PDF: rows of students, School Copy | Student Copy side by side. */
function SheetPreview({ per, copies }) {
  const rows = per === 1 ? 2 : per;            // one student alone is shown half-page height, never stretched
  const cols = copies && per > 1 ? 2 : 1;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let label = null;
      if (per === 1) {
        if (r === 0) label = copies ? 'School' : 'Slip';
        else if (copies) label = 'Student';
        if (r === 0 || copies) label = `1 · ${label}`;
      } else {
        label = copies ? `${r + 1} · ${c === 0 ? 'School' : 'Student'}` : `${r + 1}`;
      }
      cells.push(<div key={r + '-' + c} className={'sheet-slip' + (label ? '' : ' empty')}>{label}</div>);
    }
  }
  return (
    <div className="sheet" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>{cells}</div>
  );
}

/**
 * Print chosen receipts as slips on A4: 1 to 4 students per page (default 2), optionally a School Copy and a Student Copy
 * for each student (2 students x 2 copies = 4 slips on the page). ids = receipt ids; the layout picture follows every choice.
 */
export function SlipPrinter({ ids, total, onAll, onNone, hint = 'Tick the receipts you want to print in the table below.' }) {
  const [per, setPer] = useState(() => { const n = Number(pref('per', 2)); return n >= 1 && n <= 4 ? n : 2; });
  const [copies, setCopies] = useState(() => pref('copies', false) === true);
  const choosePer = (n) => { setPer(n); save('per', n); };
  const chooseCopies = (on) => { setCopies(on); save('copies', on); };
  const none = ids.length === 0;
  const perPage = per * (copies ? 2 : 1);
  const pages = Math.ceil(ids.length / per);
  const path = `/api/school/documents/fee-sheet?ids=${ids.join(',')}&perPage=${per}&copies=${copies}`;

  return (
    <section className="slip-printer" aria-label="Print receipt slips">
      <header>
        <b><Icon name="print" size={16} /> Print receipt slips (A4)</b>
        {(onAll || onNone) && (
          <span className="row">
            {onAll && <button type="button" className="chip small" onClick={onAll}>Select all {total}</button>}
            {onNone && <button type="button" className="chip small" onClick={onNone} disabled={none}>Clear</button>}
          </span>
        )}
      </header>
      <div className="slip-body">
        <div className="slip-controls">
          <div className="slip-field" role="group" aria-label="Students per page">
            <span>Students per page</span>
            <div className="seg">
              {[1, 2, 3, 4].map((n) => (
                <button type="button" key={n} className={per === n ? '' : 'ghost'} aria-pressed={per === n} onClick={() => choosePer(n)}>{n}</button>
              ))}
            </div>
          </div>
          <label className="slip-switch">
            <input type="checkbox" role="switch" checked={copies} onChange={(e) => chooseCopies(e.target.checked)} />
            <i aria-hidden="true" />
            <span>2 copies per student<small>School Copy + Student Copy</small></span>
          </label>
          <p className="slip-sum">
            {none ? hint : <><b>{ids.length}</b> receipt(s) · <b>{perPage}</b> slip(s) per page · <b>{pages}</b> page(s)</>}
          </p>
          <div className="row">
            <button type="button" disabled={none} onClick={() => previewPdf(path, 'fee-slips.pdf', { title: 'Fee receipt slips' })}><Icon name="eye" size={15} /> Preview</button>
            <button type="button" className="ghost" disabled={none} onClick={() => openPdf(path, 'fee-slips.pdf', true)}><Icon name="print" size={15} /> Print</button>
            <button type="button" className="ghost" disabled={none} onClick={() => openPdf(path, 'fee-slips.pdf')}><Icon name="download" size={15} /> Download</button>
          </div>
        </div>
        <figure className="slip-figure">
          <SheetPreview per={per} copies={copies} />
          <figcaption>Layout of one A4 page</figcaption>
        </figure>
      </div>
    </section>
  );
}
