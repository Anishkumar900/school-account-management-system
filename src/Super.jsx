import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, confirmBox, csv, imgUrl, prefs, toast } from './api.js';
import { Badge, Card, Chips, Empty, Form, Icon, Modal, PASSWORD_RULE, SearchBox, Stats, ImageManager, Table, confirmDelete, rs, run, today, useLoad, Skeleton, LoadState } from './ui.jsx';

const schoolFields = [
  { name: 'name', label: 'School name', required: true },
  { name: 'registrationNo', label: 'Registration number', required: true },
  { name: 'phone', label: 'Contact number', required: true },
  { name: 'schoolEmail', label: 'School email', type: 'email', required: true },
  { name: 'principalName', label: 'Principal name' },
  { name: 'website', label: 'Website' },
  { name: 'address', label: 'Address', required: true, wide: true },
];
const toSchool = (v) => ({
  name: v.name, registrationNo: v.registrationNo, phone: v.phone, email: v.schoolEmail,
  principalName: v.principalName, website: v.website, address: v.address,
});
const PLANS = [[1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '1 year']];
const GRACE = [['0', 'Suspend immediately'], ['1', 'Suspend after 1 day'], ['3', 'Suspend after 3 days'], ['7', 'Suspend after 7 days'], ['15', 'Suspend after 15 days'], ['30', 'Suspend after 30 days']];
const planName = (m) => PLANS.find((p) => p[0] === m)?.[1] || 'No plan';

/** Account form with "Send OTP" button, used for admins and superadmins. */
function AccountForm({ fields, otpPath, createPath, toBody, onDone, otpHint }) {
  return (
    <Form
      fields={[
        { name: 'username', label: 'Username', required: true, pattern: '[A-Za-z0-9._\\-]{4,30}', title: '4-30 letters, numbers . _ -' },
        { name: 'email', label: 'Login email', type: 'email', required: true },
        { name: 'password', label: 'Password', type: 'password', required: true, autoComplete: 'new-password', ...PASSWORD_RULE },
        { name: 'otp', label: 'OTP', required: true, maxLength: 6, hint: otpHint },
        ...fields,
      ]}
      submit="Create account"
      extra={(v) => (
        <button type="button" className="ghost" onClick={() => {
          if (!v.username || !v.email) return toast('Enter username and email first', true);
          run(() => api(otpPath, { method: 'POST', body: { username: v.username, email: v.email } }));
        }}>Send OTP</button>
      )}
      onSubmit={async (v) => {
        await api(createPath, { method: 'POST', body: toBody(v) });
        toast('Account created');
        onDone();
      }}
    />
  );
}

export function SuperDashboard() {
  const [d, , error] = useLoad('/api/super/dashboard');
  const [notes] = useLoad('/api/super/notifications');
  if (!d) return <LoadState error={error} stats />;
  return (
    <>
      <Stats items={[['Schools', d.schools], ['Active admins', d.activeAdmins], ['Suspended', d.suspendedAdmins],
        ['Students', d.students], ['Monthly revenue', rs(d.monthlyRevenue)], ['Yearly revenue', rs(d.yearlyRevenue)],
        ['Received', rs(d.received)], ['Pending', rs(d.pending)]]} />
      <Card title={`Notifications (${notes?.length ?? 0})`}>
        {notes?.length ? notes.map((n, i) => <p key={i} className={'note ' + n.level}><b>{n.school}</b>: {n.message}</p>)
          : <p className="muted">No alerts</p>}
      </Card>
    </>
  );
}

const fmtMonth = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '-');
// yyyy-mm-dd strings are read as local dates (new Date('2026-12-10') is UTC and shows the wrong day in some time zones)
const fmtDate = (d) => (d ? new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
/** 'yyyy-mm-dd' minus one day, done in UTC so the time zone can never move it by a day. */
const dayBefore = (d) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };
/** Suspend or activate a school admin. Suspending takes effect at once: the admin is signed out on their next click. */
async function toggleSuspend(x, done) {
  const stop = x.status === 'ACTIVE';
  if (stop && !(await confirmBox({ title: `Suspend ${x.school.name} now?`, message: 'The school admin is signed out immediately and cannot sign in again until you activate the account. All data is kept.', confirmText: 'Yes, suspend now' }))) return;
  if (await run(() => api(`/api/super/schools/${x.school.id}/status`, { method: 'POST', body: { suspended: stop } }), stop ? 'Admin suspended' : 'Admin activated')) done();
}
const daysUntil = (d) => (d ? Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000) : null);
const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
const hue = (name = '') => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** Overall state of one school, used for the coloured chip and the filters. */
function health(x) {
  const b = x.billing;
  if (x.status !== 'ACTIVE') {
    return x.suspendReason === 'SUBSCRIPTION'
      ? { key: 'suspended', label: 'Suspended: subscription over', tone: 'red' }
      : { key: 'suspended', label: 'Suspended', tone: 'amber' };
  }
  const stop = daysUntil(b.suspendsOn);
  if (!b.cycleMonths) return { key: 'noplan', label: stop != null && stop >= 0 ? `No plan: suspends in ${stop}d` : 'No plan', tone: 'grey' };
  if (stop != null && stop <= 7) return { key: 'expiring', label: stop <= 0 ? 'Suspends today' : `Suspends in ${stop} day${stop === 1 ? '' : 's'}`, tone: 'red' };
  if (b.balance > 0) return { key: 'dues', label: 'Payment pending', tone: 'red' };
  const d = daysUntil(b.nextDue);
  if (d != null && d <= 7) return { key: 'renewal', label: d <= 0 ? 'Renews today' : `Renews in ${d} day${d === 1 ? '' : 's'}`, tone: 'violet' };
  return { key: 'ok', label: 'Up to date', tone: 'green' };
}

function SchoolAvatar({ school, size = 46 }) {
  const style = { width: size, height: size, fontSize: size * 0.36 };
  if (school.logoUrl) return <span className="school-avatar" style={style}><img src={imgUrl(school.logoUrl)} alt="" /></span>;
  return <span className="school-avatar letters" style={{ ...style, background: `hsl(${hue(school.name)} 60% 46%)` }}>{initialsOf(school.name)}</span>;
}

/** "⋯" button with a small menu. The menu is fixed-positioned so a scrolling table cannot clip it. */
function MoreMenu({ items }) {
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const key = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
    };
  }, [pos]);
  const open = () => {
    const r = btn.current.getBoundingClientRect();
    const flip = window.innerHeight - r.bottom < items.length * 40 + 20;
    setPos({ right: Math.max(8, window.innerWidth - r.right), ...(flip ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };
  return (
    <>
      <button ref={btn} type="button" className="ghost icon-only more-btn" aria-label="More actions" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => (pos ? setPos(null) : open())}><Icon name="more" /></button>
      {pos && (
        <>
          <div className="menu-scrim" onMouseDown={() => setPos(null)} />
          <div className="menu-pop" role="menu" style={pos}>
            {items.filter(Boolean).map((it) => (
              <button key={it.label} role="menuitem" type="button" className={'menu-item' + (it.danger ? ' danger-text' : '')}
                onClick={() => { setPos(null); it.onClick(); }}>
                <Icon name={it.icon} size={16} />{it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function SchoolCard({ x, onView, menu, onPlan, onSuspend }) {
  const b = x.billing;
  const h = health(x);
  const pct = b.billed > 0 ? Math.min(100, Math.round((b.paid / b.billed) * 100)) : 0;
  const d = daysUntil(b.nextDue);
  return (
    <article className={'school-card ' + h.key}>
      <header>
        <SchoolAvatar school={x.school} />
        <div className="sc-title">
          <b title={x.school.name}>{x.school.name}</b>
          <small>Reg. {x.school.registrationNo} · {x.username || 'no admin'}</small>
        </div>
        <MoreMenu items={menu} />
      </header>
      <div className="sc-badges"><Badge tone={h.tone}>{h.label}</Badge>{b.cycleMonths && <Badge tone="blue">{planName(b.cycleMonths)}</Badge>}</div>
      <div className="sc-metrics">
        <div><Icon name="mortar" size={15} /><b>{x.students}</b><small>Students</small></div>
        <div><Icon name="briefcase" size={15} /><b>{x.staff}</b><small>Staff</small></div>
        <div><Icon name="calendar" size={15} /><b>{fmtMonth(x.createdAt)}</b><small>Joined</small></div>
      </div>
      {!b.cycleMonths ? (
        <div className="sc-bill"><small className="muted">No subscription plan yet. Set one to start billing.</small></div>
      ) : <div className="sc-bill">
        <div className="between row"><small>Subscription paid</small><small><b>{rs(b.paid)}</b> of {rs(b.billed)}</small></div>
        <div className="progress"><span style={{ width: pct + '%' }} /></div>
        <div className="between row">
          <small className={b.balance > 0 ? 'bad' : 'muted'}>{b.balance > 0 ? `${rs(b.balance)} pending` : b.balance < 0 ? `${rs(-b.balance)} paid in advance` : 'Nothing pending'}</small>
          <small className="muted">{b.nextDue ? `Next: ${fmtDate(b.nextDue)}${d != null && d >= 0 ? ` (${d}d)` : ''}` : 'No next charge'}</small>
        </div>
        {b.paidUntil && <small className={b.expired ? 'bad' : 'muted'}>{b.expired ? 'Access ended' : 'Paid access until'} {fmtDate(dayBefore(b.paidUntil))}</small>}
      </div>}
      <footer>
        <button className="small" onClick={() => onView(x.school)}><Icon name="eye" size={14} /> View data</button>
        <button className="small ghost" onClick={onPlan}><Icon name="card" size={14} /> Subscription</button>
        {x.status === 'ACTIVE' && <button className="small ghost danger-text" onClick={onSuspend}><Icon name="lock" size={14} /> Suspend now</button>}
      </footer>
    </article>
  );
}

export function Schools({ onView, owner }) {
  const [list, load, error] = useLoad('/api/super/schools');
  const [modal, setModal] = useState(null);     // { type, id }
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('All');
  const [plan, setPlan] = useState('ALL');
  const [sort, setSort] = useState('name');
  const [mode, setMode] = useState(() => { try { return prefs.get('schoolView') || 'cards'; } catch { return 'cards'; } });
  const setView = (m) => { setMode(m); try { prefs.set('schoolView', m); } catch { /* ignore */ } };
  const close = () => { setModal(null); load(); };
  const current = list?.find((x) => x.school.id === modal?.id);
  const post = (path, body) => api('/api/super/' + path, { method: 'POST', body });

  const items = useMemo(() => list?.map((x) => ({ ...x, id: x.school.id, h: health(x) })), [list]);
  const count = (k) => items?.filter((x) => x.h.key === k).length ?? 0;
  const chips = [['All', items?.length ?? 0], ['Active', items?.filter((x) => x.status === 'ACTIVE').length ?? 0],
    ['Payment pending', count('dues')], ['Expiring soon', count('expiring')], ['Renewing soon', count('renewal')], ['No plan', count('noplan')], ['Suspended', count('suspended')]];
  const matches = { All: () => true, Active: (x) => x.status === 'ACTIVE', 'Payment pending': (x) => x.h.key === 'dues', 'Expiring soon': (x) => x.h.key === 'expiring',
    'Renewing soon': (x) => x.h.key === 'renewal', 'No plan': (x) => x.h.key === 'noplan', Suspended: (x) => x.h.key === 'suspended' };
  const needle = q.trim().toLowerCase();
  const sorters = {
    name: (a, b) => a.school.name.localeCompare(b.school.name),
    pending: (a, b) => b.billing.balance - a.billing.balance,
    students: (a, b) => b.students - a.students,
    newest: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)),
    renewal: (a, b) => (a.billing.nextDue || '9999').localeCompare(b.billing.nextDue || '9999'),
  };
  const rows = items?.filter((x) => matches[status](x)
    && (plan === 'ALL' || x.billing.cycleMonths === Number(plan))
    && (!needle || [x.school.name, x.school.registrationNo, x.username, x.adminEmail, x.school.email, x.school.phone]
      .some((t) => String(t || '').toLowerCase().includes(needle)))).sort(sorters[sort]);

  const totals = items && {
    pending: items.reduce((s, x) => s + Math.max(0, x.billing.balance), 0),
    students: items.reduce((s, x) => s + x.students, 0),
  };
  const menuFor = (x) => [
    { label: 'Edit school & logo', icon: 'edit', onClick: () => setModal({ type: 'edit', id: x.id }) },
    { label: 'Subscription & payments', icon: 'card', onClick: () => setModal({ type: 'plan', id: x.id }) },
    x.billing.balance > 0 && { label: 'Email payment reminder', icon: 'mail', onClick: () => run(() => post(`schools/${x.id}/remind`)) },
    x.status !== 'ACTIVE' && x.suspendReason === 'SUBSCRIPTION' && x.billing.expired
      && { label: 'Renew subscription (opens account)', icon: 'check', onClick: () => setModal({ type: 'plan', id: x.id }) },
    !(x.status !== 'ACTIVE' && x.suspendReason === 'SUBSCRIPTION' && x.billing.expired) && {
      label: x.status === 'ACTIVE' ? 'Suspend now' : 'Activate admin', icon: x.status === 'ACTIVE' ? 'lock' : 'check',
      onClick: () => toggleSuspend(x, load),
    },
    ...(owner ? [
    {
      label: 'Delete school and ALL its data', icon: 'trash', danger: true,
      onClick: () => setModal({ type: 'purge', id: x.id }),
    },
    {
      label: 'Delete admin login only', icon: 'trash', danger: true,
      onClick: async () => {
        if (await confirmDelete(`the admin of ${x.school.name}`) && await run(() => api(`/api/super/schools/${x.id}`, { method: 'DELETE' }))) load();
      },
    },
    ] : []),
  ];

  return (
    <>
      {items && (
        <Stats items={[
          ['Schools', items.length, 'school', 'blue'],
          ['Active', items.filter((x) => x.status === 'ACTIVE').length, 'check', 'green'],
          ['Students in all schools', totals.students, 'mortar', 'violet'],
          ['Payments pending', rs(totals.pending), 'wallet', totals.pending > 0 ? 'red' : 'green'],
        ]} />
      )}
      <Card title={`All schools${rows ? ` (${rows.length}${items && rows.length !== items.length ? ' of ' + items.length : ''})` : ''}`}
        tools={<button onClick={() => setModal({ type: 'new' })}><Icon name="plus" size={16} /> Create school admin</button>}>
        <div className="school-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search school, reg. no, admin, email, phone…" />
          <select aria-label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
            <option value="ALL">All plans</option>
            {PLANS.map((p) => <option key={p[0]} value={p[0]}>{p[1]}</option>)}
          </select>
          <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="name">Sort: Name (A-Z)</option>
            <option value="pending">Sort: Most pending</option>
            <option value="renewal">Sort: Next charge soonest</option>
            <option value="students">Sort: Most students</option>
            <option value="newest">Sort: Newest first</option>
          </select>
          <div className="seg" role="group" aria-label="View">
            <button type="button" className={mode === 'cards' ? 'on' : ''} onClick={() => setView('cards')} aria-pressed={mode === 'cards'}><Icon name="grid" size={15} /> Cards</button>
            <button type="button" className={mode === 'table' ? 'on' : ''} onClick={() => setView('table')} aria-pressed={mode === 'table'}><Icon name="list" size={15} /> Table</button>
          </div>
        </div>
        <Chips options={chips} value={status} onChange={setStatus} />
        <div className="school-body">
          {error && !list && <p className="bad">{error}</p>}
          {!rows ? (error ? null : <Skeleton rows={4} stats />)
            : !rows.length ? (
              <Empty icon="school" text={items.length ? 'No school matches your search or filters.' : 'No schools yet. Click “Create school admin” to add the first one.'} />
            ) : mode === 'cards' ? (
              <div className="school-grid">
                {rows.map((x) => <SchoolCard key={x.id} x={x} onView={onView} menu={menuFor(x)} onPlan={() => setModal({ type: 'plan', id: x.id })} onSuspend={() => toggleSuspend(x, load)} />)}
              </div>
            ) : (
              <Table rows={rows} cols={[
                ['School', (x) => (
                  <div className="cell-school"><SchoolAvatar school={x.school} size={36} />
                    <div><b>{x.school.name}</b><br /><small className="muted" title={x.adminEmail}>Reg. {x.school.registrationNo} · {x.username}</small></div></div>
                )],
                ['Status', (x) => <Badge tone={x.h.tone}>{x.h.label}</Badge>],
                ['Stu. / Staff', (x) => `${x.students} / ${x.staff}`],
                ['Paid / Billed', (x) => <>{rs(x.billing.paid)} <small className="muted">/ {rs(x.billing.billed)}</small></>],
                ['Pending', (x) => <span className={x.billing.balance > 0 ? 'bad' : ''}>{rs(x.billing.balance)}</span>],
                ['Plan / next charge', (x) => <>{planName(x.billing.cycleMonths)}<br /><small className="muted">{x.billing.nextDue ? fmtDate(x.billing.nextDue) : 'no charge'}</small></>],
              ]} actions={(x) => (
                <>
                  <button className="small" onClick={() => onView(x.school)}><Icon name="eye" size={14} /> View</button>
                  <MoreMenu items={menuFor(x)} />
                </>
              )} />
            )}
        </div>
      </Card>

      {modal?.type === 'new' && (
        <Modal title="Create school admin" onClose={() => setModal(null)}>
          <AccountForm otpPath="/api/super/schools/otp" createPath="/api/super/schools" onDone={close}
            otpHint="Sent to the admin's login email"
            fields={[{ section: 'School details (logo can be added after saving)' }, ...schoolFields]}
            toBody={(v) => ({ username: v.username, email: v.email, password: v.password, otp: v.otp, school: toSchool(v) })} />
        </Modal>
      )}
      {modal?.type === 'edit' && current && (
        <Modal title={current.school.name} onClose={close}>
          <ImageManager url={current.school.logoUrl} uploadPath={`/api/super/schools/${modal.id}/logo`} removePath={`/api/super/schools/${modal.id}/logo`} onDone={load} />
          <div className="admin-line"><Icon name="mail" size={16} /><span>Admin login: <b>{current.username}</b> · {current.adminEmail}</span>
            <Badge tone={health(current).tone}>{health(current).label}</Badge></div>
          <Form fields={schoolFields} initial={{ ...current.school, schoolEmail: current.school.email }}
            onSubmit={async (v) => {
              await api(`/api/super/schools/${modal.id}`, { method: 'PUT', body: toSchool(v) });
              toast('School updated'); close();
            }} />
        </Modal>
      )}
      {modal?.type === 'plan' && current && <Billing item={current} reload={load} onClose={close} />}
      {modal?.type === 'purge' && current && <PurgeSchool item={current} onClose={close} onDone={() => { close(); load(); }} />}
    </>
  );
}

function Billing({ item, reload, onClose }) {
  const id = item.school.id;
  const b = item.billing;
  const [payments, loadPayments] = useLoad(`/api/super/schools/${id}/payments`);
  const pct = b.billed > 0 ? Math.min(100, Math.round((b.paid / b.billed) * 100)) : 0;
  const sorted = payments && [...payments].sort((a, c) => String(c.paidOn).localeCompare(String(a.paidOn)));
  return (
    <Modal wide title={'Subscription: ' + item.school.name} onClose={onClose}>
      <Stats items={[
        ['Total billed', rs(b.billed), 'file', 'blue'], ['Paid', rs(b.paid), 'check', 'green'],
        [b.balance < 0 ? 'Paid in advance' : 'Left to pay', rs(Math.abs(b.balance)), 'wallet', b.balance > 0 ? 'red' : 'green'],
        ['Next charge', fmtDate(b.nextDue), 'calendar', 'violet'],
      ]} />
      <p className={b.expired ? 'bad' : 'muted'} style={{ margin: '4px 0 12px' }}>
        {b.accessState === 'FREE' ? 'Free plan: the admin account never expires.'
          : b.accessState === 'NO_PLAN' ? `No plan yet. The admin will be suspended on ${fmtDate(b.suspendsOn)} unless a plan and payment are added.`
          : b.expired ? `Subscription is over. Admin is suspended and opens again by itself when the payment is recorded.`
          : `Paid until ${fmtDate(dayBefore(b.paidUntil))}. The admin will be suspended automatically on ${fmtDate(b.suspendsOn)} if not renewed (${b.graceDays === 0 ? 'no grace days: suspended the moment the time is over' : b.graceDays + ' grace day' + (b.graceDays === 1 ? '' : 's') + ' included'}).`}
      </p>
      <div className="suspend-bar">
        <div><b>{item.status === 'ACTIVE' ? 'Account is active' : item.suspendReason === 'SUBSCRIPTION' ? 'Suspended automatically (subscription over)' : 'Suspended by you'}</b>
          <small>{item.status === 'ACTIVE' ? 'Need to stop access before the time is over? Suspend now. The admin is signed out at once.' : (item.suspendReason === 'SUBSCRIPTION' ? 'Record a payment or add grace days and the account opens by itself.' : 'You suspended this admin by hand. Press Activate to let them sign in again.')}</small></div>
        {item.status === 'ACTIVE'
          ? <button className="danger" onClick={() => toggleSuspend(item, reload)}><Icon name="lock" size={15} /> Suspend now</button>
          : !(item.suspendReason === 'SUBSCRIPTION' && b.expired) && <button onClick={() => toggleSuspend(item, reload)}><Icon name="check" size={15} /> Activate</button>}
      </div>
      <div className="progress-card"><div className="between row"><small>{pct}% of billed amount received</small>
        <small className="muted">{b.cycleMonths ? `${planName(b.cycleMonths)} plan · ${rs(b.cycleAmount)} per period` : 'No plan set yet'}</small></div>
        <div className="progress"><span style={{ width: pct + '%' }} /></div></div>
      <div className="billing-grid">
        <section>
          <h4 className="section">Plan</h4>
          <Form
            initial={{ cycleMonths: b.cycleMonths || '', amount: b.cycleAmount || '', startDate: b.planStart || today(), keepOldCharges: true, graceDays: String(b.graceDays ?? 3) }}
            fields={[
              { name: 'cycleMonths', label: 'Plan', type: 'select', options: PLANS, required: true },
              { name: 'amount', label: 'Amount per period (₹)', type: 'number', required: true },
              { name: 'startDate', label: 'Start date', type: 'date', required: true },
              { name: 'graceDays', label: 'When the paid time is over', type: 'select', required: true, options: GRACE,
                hint: 'The admin is suspended automatically after this many days.' },
              { name: 'keepOldCharges', label: 'Keep charges of the old plan (untick only to correct a mistake)', type: 'checkbox' },
            ]}
            onSubmit={async (v) => {
              await api(`/api/super/schools/${id}/subscription`, { method: 'PUT', body: { ...v, cycleMonths: Number(v.cycleMonths), graceDays: Number(v.graceDays) } });
              toast('Plan saved'); reload();
            }} />
        </section>
        <section>
          <h4 className="section green">Record a payment</h4>
          <Form resetOnSave initial={{ paidOn: today(), mode: 'UPI' }}
            fields={[
              { name: 'amount', label: 'Amount (₹)', type: 'number', required: true },
              { name: 'paidOn', label: 'Date', type: 'date', required: true },
              { name: 'mode', label: 'Mode', type: 'select', options: ['Cash', 'UPI', 'Bank transfer', 'Cheque'], required: true },
              { name: 'note', label: 'Note' },
            ]}
            submit="Add payment"
            extra={() => b.balance > 0 && (
              <button type="button" className="ghost" onClick={() => run(() => api(`/api/super/schools/${id}/remind`, { method: 'POST' }))}>
                <Icon name="mail" size={15} /> Email reminder
              </button>
            )}
            onSubmit={async (v) => {
              await api(`/api/super/schools/${id}/payments`, { method: 'POST', body: v });
              toast('Payment added'); loadPayments(); reload();
            }} />
        </section>
      </div>
      <h4 className="section">Payment history</h4>
      <Table rows={sorted} empty="No payments recorded yet"
        cols={[['Date', (p) => fmtDate(p.paidOn)], ['Amount', (p) => <b>{rs(p.amount)}</b>], ['Mode', (p) => <Badge tone="grey">{p.mode}</Badge>], ['Note', (p) => p.note || '-']]} />
    </Modal>
  );
}

/** Permanent delete: the school and every record of it leave the database. The school name must be typed. */
export function PurgeSchool({ item, onClose, onDone }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = name.trim().toLowerCase() === item.school.name.trim().toLowerCase();
  async function go(e) {
    e.preventDefault();
    setBusy(true);
    const done = await run(() => api(`/api/super/schools/${item.id}/permanent?confirmName=${encodeURIComponent(name.trim())}`, { method: 'DELETE' }),
      `${item.school.name} and all its data were deleted`);
    setBusy(false);
    if (done) onDone();
  }
  return (
    <Modal title={'Delete ' + item.school.name + ' for ever'} onClose={onClose}>
      <div className="note danger">
        This removes the school from the database together with its admin login, {item.students != null ? `${item.students} student(s), ${item.staff} staff` : 'all students and staff'}, classes, exams, marks,
        fees, salaries, expenses, sessions, subscription payments and pictures. <b>It cannot be undone.</b>
      </div>
      <form onSubmit={go} className="form">
        <label className="wide"><span>Type the school name <b>{item.school.name}</b> to confirm</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" /></label>
        <div className="wide row">
          <button className="danger" disabled={!ok || busy}>{busy ? 'Deleting…' : 'Delete everything'}</button>
          <button type="button" data-allow className="ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

export function Superadmins() {
  const [list, load] = useLoad('/api/super/superadmins');
  return (
    <>
      <Card title={`Superadmins (${list?.length ?? 0})`}>
        <Table rows={list} cols={[['Username', 'username'], ['Email', 'email'], ['Type', (u) => (u.owner ? 'Owner (protected)' : 'Superadmin')]]}
          actions={(u) => !u.owner && (
            <button className="small danger" onClick={async () => {
              if (await confirmDelete(u.username) && await run(() => api('/api/super/superadmins/' + u.id, { method: 'DELETE' }))) load();
            }}>Delete</button>
          )} />
      </Card>
      <Card title="Create superadmin">
        <AccountForm key={list?.length} fields={[]} otpHint="Sent to the owner's email (to approve a new superadmin)"
          otpPath="/api/super/superadmins/otp" createPath="/api/super/superadmins" onDone={load}
          toBody={(v) => ({ username: v.username, email: v.email, password: v.password, otp: v.otp })} />
      </Card>
    </>
  );
}

export function AuditLog() {
  const [list] = useLoad('/api/super/audit');
  return (
    <Card title="Activity log" tools={<button className="ghost" onClick={() => csv('activity.csv', list || [])}>Export CSV</button>}>
      <Table rows={list} cols={[['When', (a) => new Date(a.createdAt).toLocaleString('en-IN')], ['Who', 'actor'], ['Action', 'action'], ['Detail', 'detail']]} />
    </Card>
  );
}
