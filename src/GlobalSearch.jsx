import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { Icon } from './ui.jsx';

const MAX = 10;   // how many students the dropdown shows
const FRESH_MS = 15000;   // the student list is loaded again when the box is used and the list is older than this

/**
 * Partial match: every typed word must be found at the start of a word in the name ("ram sh" finds "Ramesh Sharma"),
 * or anywhere inside the admission no ("102" finds adm no 2026102). Roll no is not searched. Names that start with the text come first.
 */
export function searchStudents(students, text) {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || !students) return [];
  const scored = [];
  for (const s of students) {
    const name = String(s.name ?? '').toLowerCase();
    const nameWords = name.split(/\s+/);
    const ids = [s.admissionNo].map((v) => String(v ?? '').toLowerCase());
    let score = 0;
    const ok = words.every((w) => {
      if (name.startsWith(w)) { score += 3; return true; }
      if (nameWords.some((n) => n.startsWith(w))) { score += 2; return true; }
      if (ids.some((v) => v === w)) { score += 4; return true; }
      if (ids.some((v) => v.includes(w))) { score += 1; return true; }
      return name.includes(w) && w.length > 2 && (score += 0.5, true);
    });
    if (ok) scored.push([score, s]);
  }
  return scored.sort((a, b) => b[0] - a[0] || String(a[1].name).localeCompare(String(b[1].name))).map((x) => x[1]);
}

/** Search box in the top bar: type part of a name or admission no and matching students appear. */
export function GlobalSearch({ onPick }) {
  const [text, setText] = useState('');
  const [students, setStudents] = useState(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null);
  const loadedAt = useRef(0);

  // load the student list the first time the box is used, and again when it is older than FRESH_MS
  // (so a student added a minute ago can be found without reloading the page)
  function ensureLoaded() {
    if (students !== null && Date.now() - loadedAt.current < FRESH_MS) return;
    loadedAt.current = Date.now();
    (async () => {
      try { setStudents(await api('/api/school/students', { quiet: true })); }
      catch { loadedAt.current = 0; setStudents((old) => old ?? []); }
    })();
  }

  const q = text.trim().toLowerCase();
  const matches = useMemo(() => searchStudents(students, q), [q, students]);
  const shown = matches.slice(0, MAX);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  function pick(s) { setOpen(false); setText(''); onPick(s); }
  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter' && shown[active]) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className="gsearch" ref={box}>
      <Icon name="search" size={16} />
      <input value={text} placeholder="Search student: name or adm no"
        onFocus={() => { ensureLoaded(); setOpen(true); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); ensureLoaded(); }} onKeyDown={onKey} />
      {text && <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => setText('')}><Icon name="x" size={14} /></button>}
      {open && q && (
        <div className="gsearch-list">
          {students === null && <div className="gsearch-empty">Searching…</div>}
          {students && !matches.length && <div className="gsearch-empty">No student found for “{text.trim()}”</div>}
          {shown.map((s, i) => (
            <button key={s.id} type="button" className={'gsearch-item' + (i === active ? ' on' : '')}
              onMouseEnter={() => setActive(i)} onClick={() => pick(s)}>
              <b>{s.name}</b><small>Adm {s.admissionNo}{s.rollNo ? ' · Roll ' + s.rollNo : ''}</small>
            </button>
          ))}
          {matches.length > MAX && <div className="gsearch-empty">Showing first {MAX} of {matches.length}. Type more to narrow down.</div>}
        </div>
      )}
    </div>
  );
}
