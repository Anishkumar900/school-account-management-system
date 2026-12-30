import React, { useEffect, useState } from 'react';
import { api, getSession, getYear, setYear, onSession, ping, prefs, setSession, setViewSchool, toast } from './api.js';
import Login from './Login.jsx';
import { AuditLog, PurgeSchool, Schools, SuperDashboard, Superadmins } from './Super.jsx';
import { Classes, Dashboard, Exams, Students } from './School.jsx';
import { Account, Fees, SchoolSettings, Staff } from './Money.jsx';
import { Icon } from './ui.jsx';
import { Bell, Clock, ConfirmHost, JobTray, PreviewHost, Toasts, useNotifications } from './Overlays.jsx';
import { DocCenter } from './Docs.jsx';
import { TcStudents } from './TcStudents.jsx';
import { Expenses } from './Expenses.jsx';
import { Transport } from './Transport.jsx';
import { Reports } from './Reports.jsx';
import { Accounts } from './Accounts.jsx';
import { EmailCenter } from './Email.jsx';
import { GlobalSearch } from './GlobalSearch.jsx';
import { YearPicker } from './Sessions.jsx';
import { navigate, pagePath, useLocation } from './router.js';

const SCHOOL_PAGES = ['Dashboard', 'Documents', 'Students', 'TC', 'Classes', 'Exams', 'Fees', 'Transport', 'Staff', 'Expenses', 'Accounts', 'Reports', 'Email', 'School'];
const PAGE_ICON = {
  Dashboard: 'home', Documents: 'file', Students: 'users', TC: 'swap', Classes: 'book', Exams: 'exam', Fees: 'rupee', Transport: 'bus', Staff: 'briefcase', Expenses: 'wallet', Reports: 'trend', Accounts: 'card', Email: 'mail',
  School: 'settings', Schools: 'school', Superadmins: 'lock', Activity: 'clock', Account: 'user',
};
// one plain sentence under each page title so nobody has to guess what the page is for
const PAGE_HELP = {
  Dashboard: 'A quick look at your school today. Use the big buttons to make documents.',
  Documents: 'Make, preview, print, download or email Salary Slips, TCs, Admission Forms and Marksheets.',
  Students: 'Add students, update their details, upload photos and check fees.',
  TC: 'Students who were given a TC. Their fees and dues are kept here, and Undo TC brings a student back everywhere.',
  Classes: 'Create classes and see how many students are in each one.',
  Exams: 'Create exams, enter marks and print marksheets.',
  Fees: 'See who has paid, who has paid part, and who still owes fees. Click a student to take a payment.',
  Transport: 'Create pickup points with their own fees. A student\'s pickup point fee is added to the monthly bill, and can be removed any time.',
  Staff: 'Add teachers and staff, then use the Salary button to pay a month and print the salary slip.',
  Expenses: 'Record extra spending like bus fuel and school maintenance, and see it by day, month, session and type.',
  Accounts: 'One book for all money: what you received, what you paid, who still owes you and whom you still have to pay. By day, month, session or year.',
  Reports: 'See in which month money came in, how much each class paid, what you spent, your profit, and how many students joined or left.',
  Email: 'Write one message and send it to a student, a staff member, a whole class or everyone. Each person gets their own name in it.',
  School: 'Your school logo and details, your sessions (academic years) and your email id and key.',
  Account: 'Change your password. We send a code to your email to keep your account safe.',
  Schools: 'Create and manage school accounts.', Superadmins: 'Add or remove superadmins.', Activity: 'A record of important actions. Only the owner can see this page.',
};
const PAGE_LABEL = { TC: 'TC Students', Accounts: 'Money Book', Fees: 'Student Fees', School: 'School Settings', Documents: 'Documents (PDF)' };

export default function App() {
  const [session, set] = useState(getSession());
  const [dark, setDark] = useState(!!prefs.get('dark'));
  const notes = useNotifications();
  useEffect(() => onSession(set), []);
  // a school admin who gets suspended is signed out within seconds, even when sitting idle
  useEffect(() => {
    if (!session || session.user.role === 'SUPERADMIN') return undefined;
    const t = setInterval(ping, 20000);
    const onShow = () => { if (document.visibilityState === 'visible') ping(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [session]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; prefs.set('dark', dark); }, [dark]);
  const themeButton = (
    <button className="ghost icon-only" aria-label="Switch light / dark" title={dark ? 'Light mode' : 'Dark mode'} onClick={() => setDark(!dark)}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  );
  return (
    <>
      {session ? <Shell key={session.user.username} user={session.user} themeButton={themeButton} notes={notes} />
        : <><div className="corner">{themeButton}</div><Login /></>}
      <PreviewHost />
      <ConfirmHost />
      <Toasts toasts={notes.toasts} dismiss={notes.dismiss} />
      <JobTray />
    </>
  );
}

function Shell({ user, themeButton, notes }) {
  const isSuper = user.role === 'SUPERADMIN';
  const { pathname, search } = useLocation();
  const [viewing, setViewing] = useState(null);   // school the superadmin is looking at
  const [classId, setClassId] = useState('');
  const [menu, setMenu] = useState(false);
  const [purging, setPurging] = useState(false);   // owner: delete-school dialog
  // a superadmin looking at a school is at /schools/12/students: the school is in the address, so refresh keeps it
  const routeSchoolId = isSuper ? (pathname.match(/^\/schools\/(\d+)(?:\/|$)/)?.[1] ?? null) : null;
  const prefix = routeSchoolId ? '/schools/' + routeSchoolId : '';
  // must be set while rendering: child pages start loading before any effect of this component runs
  setViewSchool(routeSchoolId ? Number(routeSchoolId) : null);
  // the page comes from the address bar (/students, /fees ...), so refresh and Back/Forward keep working
  const go = (p, q) => { setClassId(''); navigate(pagePath(p, q, prefix)); setMenu(false); window.scrollTo(0, 0); };
  const view = (school) => { setViewing(school); navigate(school ? pagePath('Dashboard', '', '/schools/' + school.id) : '/schools'); setMenu(false); window.scrollTo(0, 0); };

  // after a refresh we only know the school id: fetch its name
  useEffect(() => {
    if (!routeSchoolId || String(viewing?.id) === routeSchoolId) return;
    let alive = true;
    (async () => {
      try {
        const list = await api('/api/super/schools');
        if (!alive) return;
        const hit = list.find((x) => String(x.school.id) === routeSchoolId);
        if (hit) setViewing(hit.school); else { toast('That school was not found', true); navigate('/schools', { replace: true }); }
      } catch { /* the page itself shows the error */ }
    })();
    return () => { alive = false; };
  }, [routeSchoolId, viewing]);

  const superMode = isSuper && !routeSchoolId;
  const pages = superMode
    ? ['Dashboard', 'Schools', ...(user.owner ? ['Superadmins', 'Activity'] : []), 'Account']   // the activity log is for the owner only
    : isSuper ? SCHOOL_PAGES.filter((p) => user.owner || p !== 'Email') : [...SCHOOL_PAGES, 'Account'];
  const readOnly = isSuper && !user.owner;   // the owner has full access; other superadmins only look
  const slug = (routeSchoolId ? pathname.slice(prefix.length) : pathname).replace(/^\/+|\/+$/g, '').toLowerCase();
  const found = pages.find((p) => p.toLowerCase() === slug);
  const page = found || 'Dashboard';
  const urlSearch = new URLSearchParams(search).get('q') || '';
  // unknown address (or "/") -> dashboard
  useEffect(() => { if (!found) navigate(pagePath('Dashboard', '', prefix), { replace: true }); }, [found, prefix]);

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST', body: { refreshToken: getSession().refreshToken } }); } catch { /* already gone */ }
    setViewSchool(null);
    navigate('/', { replace: true });   // explicit logout: next login starts at the dashboard
    setSession(null);
  }

  let content;
  if (page === 'Account') content = <Account email={user.email} onChanged={() => setSession(null)} />;
  else if (superMode) {
    content = { Dashboard: <SuperDashboard />, Schools: <Schools onView={view} owner={user.owner} />, Superadmins: <Superadmins />, Activity: <AuditLog /> }[page];
  } else {
    content = {
      Dashboard: <Dashboard go={go} readOnly={readOnly} />,
      Documents: <DocCenter readOnly={readOnly} go={go} />,
      Classes: <Classes readOnly={readOnly} openClass={(id) => { setClassId(id); navigate(pagePath('Students', '', prefix)); window.scrollTo(0, 0); }} />,
      Students: <Students key={classId + '|' + urlSearch} initialClass={classId} initialSearch={urlSearch} readOnly={readOnly} />,
      TC: <TcStudents readOnly={readOnly} />,
      Exams: <Exams readOnly={readOnly} />,
      Fees: <Fees readOnly={readOnly} />,
      Transport: <Transport readOnly={readOnly} />,
      Staff: <Staff readOnly={readOnly} />,
      Expenses: <Expenses readOnly={readOnly} />,
      Accounts: <Accounts readOnly={readOnly} go={go} />,
      Reports: <Reports />,
      Email: <EmailCenter readOnly={readOnly} />,
      School: <SchoolSettings readOnly={readOnly} />,
    }[page];
  }
  const schoolName = (routeSchoolId && viewing?.name) || user.schoolName || 'Superadmin';
  const initials = (user.username || '?').slice(0, 2).toUpperCase();

  return (
    <div className={'app' + (menu ? ' menu-open' : '')}>
      <aside>
        <div className="brand"><span className="brand-logo"><Icon name="mortar" size={22} /></span><div><b>{schoolName}</b><small>{superMode ? 'Control panel' : 'School management'}</small></div></div>
        <nav>
          {pages.map((p) => (
            <button key={p} className={p === page ? 'active' : ''} onClick={() => go(p)}>
              <Icon name={PAGE_ICON[p] || 'home'} />{PAGE_LABEL[p] || p}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className="avatar">{initials}</div>
          <div className="who"><b>{user.username}</b><small>{isSuper ? (user.owner ? 'Owner' : 'Superadmin') : 'School admin'}</small></div>
          <button className="icon-btn light" aria-label="Log out" title="Log out" onClick={logout}><Icon name="logout" /></button>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <main>
        <div className="top">
          <div className="row">
            <button className="ghost icon-only menu-btn" aria-label="Menu" onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
            <div><h2>{PAGE_LABEL[page] || page}</h2>{PAGE_HELP[page] && <p className="page-help">{PAGE_HELP[page]}</p>}</div>
          </div>
          <div className="row">
            {!superMode && <GlobalSearch onPick={(st) => go('Students', st.admissionNo)} />}
            {!superMode && <YearPicker />}
            <Clock />
            <Bell notes={notes} />
            {themeButton}
            <button className="ghost" onClick={logout}><Icon name="logout" size={16} /> Logout</button>
          </div>
        </div>
        {!superMode && getYear() && (
          <div className="viewing-bar note warning">
            <span>Showing session <b>{getYear()}</b>. Finished sessions are read only.</span>
            <span className="viewing-actions"><button className="small" onClick={() => setYear(null)}>Back to latest</button></span>
          </div>
        )}
        {routeSchoolId && (
          <div className={'viewing-bar note ' + (user.owner ? '' : 'warning')}>
            <span>Viewing <b>{viewing?.name || 'school ' + routeSchoolId}</b> {user.owner ? '(full owner access)' : '(read only)'}</span>
            <span className="viewing-actions">
              {user.owner && <button className="small danger" onClick={() => setPurging(true)}><Icon name="trash" size={14} /> Delete school</button>}
              <button className="small" onClick={() => view(null)}>Back to superadmin</button>
            </span>
          </div>
        )}
        {purging && (
          <PurgeSchool item={{ id: Number(routeSchoolId), school: { name: viewing?.name || '' } }} onClose={() => setPurging(false)}
            onDone={() => { setPurging(false); view(null); }} />
        )}
        <div key={(routeSchoolId || 'me') + page} className="page">{content}</div>
      </main>
    </div>
  );
}
