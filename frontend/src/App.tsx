import { KitchenNotes } from './KitchenNotes';
import { PublicSubstitutions, PublicSubstitutionVisibility } from './PublicSubstitutions';
import { substitutionName, enabledSubstitutionCodes } from './substitutionLabels';
import { SubstitutionLegendEditor } from './SubstitutionLegendEditor';
import { WeeklyRoster } from './WeeklyRoster';
import { schoolToday, pastStudent, inRoster } from './studentLifecycle';
import { scheduledStudentsForDate, type RosterVersion } from './datedRoster';
import { CollapsiblePanel } from './CollapsiblePanel';
import { AuditLog } from './AuditLog';
import { rosterRows, rosterCsv, rosterHtml, rosterExcel } from './rosterExport';
import { PageTitle } from './PageTitle';
import { DateField } from './DateFields';
import { invoiceDate, invoiceDatesInText } from './invoicePdf';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { pb } from './api';
import { InvoicesPage, NotesRequests, DatedKitchenCounts } from './Billing';
import { menuPdf } from './menuPdf';
import { menuOverviewHtml, menuExportHtml, menuExportDocx, menuFilename, printMenuHtml } from './menuExport';
import { weekdays, weekdayForDate as dayName, weekDates, monthCalendarWeekdays as monthDates, menuMonthOptions, suggestedMenuForDate, shortStudentName, publishedMenuMonths } from './operations';

type Row = Record<string, any>;
type Daycare = Row & { public_substitutions_enabled?: boolean; sub_enabled_codes?: string[] | null; sub_option_names?: Record<string, string>; id: string; name: string; public_slug: string; allow_substitutions: boolean; sizes_enabled: boolean; operations_enabled: boolean; count_mode: 'roster' | 'manual'; clc_managed_counts?: Partial<Record<(typeof weekdays)[number], number>>; baseline_pizza_counts?: Partial<Record<(typeof weekdays)[number], number>>; baseline_counts?: Partial<Record<(typeof weekdays)[number], number>> };
type Student = Row & { id: string; name: string; classroom: string; daycare: string; size: string; service_days: string[]; active: boolean };
type User = Row & { id: string; role: 'clc_admin' | 'daycare_admin'; daycare: string; display_name: string };
type MenuDay = Row & { id: string; daycare: string; public_slug: string; service_date: string; menu: string; note: string; closed: boolean; published: boolean; pizza_count: number };
type MenuItem = Row & { id: string; name: string; active: boolean };
type Tab = 'kitchen-notes' | 'audit' | 'overview' | 'summary' | 'students' | 'menu' | 'items' | 'users' | 'locations' | 'invoices';

const slugify = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dateOnly = (value: string) => String(value || '').slice(0, 10);
const localMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const schoolSlugBySubdomain: Record<string, string> = {
  'lba-bf': 'lightbridge-bergenfield', bergenfield: 'lightbridge-bergenfield', 'lightbridge-bergenfield': 'lightbridge-bergenfield',
  'lba-fl': 'lightbridge-fort-lee', fortlee: 'lightbridge-fort-lee', 'fort-lee': 'lightbridge-fort-lee', 'lightbridge-fort-lee': 'lightbridge-fort-lee',
  'tle-ec': 'tle-englewood-cliffs', tle: 'tle-englewood-cliffs', 'tle-englewood-cliffs': 'tle-englewood-cliffs',
};
const schoolNameBySlug: Record<string, string> = {
  'lightbridge-bergenfield': 'Lightbridge Bergenfield',
  'lightbridge-fort-lee': 'Lightbridge Fort Lee',
  'tle-englewood-cliffs': 'TLE Englewood Cliffs',
};
const schoolSubdomainBySlug: Record<string, string> = {
  'lightbridge-bergenfield': 'lba-bf',
  'lightbridge-fort-lee': 'lba-fl',
  'tle-englewood-cliffs': 'tle-ec',
};
const isLocalHost = () => ['localhost', '127.0.0.1'].includes(window.location.hostname);
function schoolMenuUrl(slug: string) {
  const query = `/?menu=${encodeURIComponent(slug)}`;
  return isLocalHost() ? query : `https://${schoolSubdomainBySlug[slug] || 'www'}.cliffslunchclub.com${query}`;
}

function schoolSlugForPage(params: URLSearchParams) {
  const hostedSchool = schoolSlugBySubdomain[window.location.hostname.toLowerCase().split('.')[0]];
  if (hostedSchool) return hostedSchool;
  const requested = isLocalHost() ? params.get('school') : null;
  if (requested && schoolNameBySlug[requested]) return requested;
  return schoolSlugBySubdomain[window.location.hostname.toLowerCase().split('.')[0]] || '';
}

function App() {
  const params = new URLSearchParams(window.location.search);
  const schoolSlug = schoolSlugForPage(params);
  const isSuperAdminDomain = window.location.hostname.toLowerCase().split('.')[0] === 'preschool';
  const publicSlug = params.get('menu');
  if (schoolSlug) {
    if (params.get('admin') === '1') return <AdminApp schoolSlug={schoolSlug} />;
    if (params.get('parents') === '1' || params.has('menu')) return <PublicMenu slug={schoolSlug} />;
    return <LandingPage schoolSlug={schoolSlug} />;
  }
  if (isSuperAdminDomain) return <AdminApp superAdminOnly />;
  if (publicSlug) return <PublicMenu slug={publicSlug} />;
  if (params.get('parents') === '1') return <SchoolSelection />;
  if (params.get('admin') === '1' || isSuperAdminDomain) return <AdminApp superAdminOnly={isSuperAdminDomain} />;
  return <LandingPage schoolSlug={schoolSlug} />;
}

function LandingPage({ schoolSlug }: { schoolSlug: string }) {
  const schoolName = schoolNameBySlug[schoolSlug];
  const superAdminUrl = isLocalHost() ? '/?admin=1' : 'https://preschool.cliffslunchclub.com/';
  return <main className="landing-page">
    <header className="landing-brand"><div><b>Cliffs Lunch Club</b><span>{schoolName || 'School meals, made simple.'}</span></div>{!schoolSlug && <a className="super-admin-link" href={superAdminUrl}>CLC LOGIN</a>}</header>
    <section className="landing-content">
      <h1><strong>Welcome to Cliffs Lunch Club</strong></h1>
      <p>Choose how you’d like to continue.</p>
      <div className="landing-choices">
        <a className="landing-choice" href="/?parents=1"><span className="choice-kicker">FOR PARENTS</span><h2>View Lunch Menu</h2><p>{schoolName ? `Open the latest menu for ${schoolName}.` : 'Choose your school to see its latest lunch menu.'}</p><b>{schoolName ? 'View lunch menu' : 'Find your school'} <span aria-hidden="true">→</span></b></a>
        <a className="landing-choice admin-choice" href="/?admin=1"><span className="choice-kicker">FOR SCHOOL STAFF</span><h2>School Admin Sign In</h2><p>{schoolName ? `Sign in to manage lunch operations for ${schoolName}.` : 'Sign in to manage your school’s lunch operations.'}</p><b>Admin sign in <span aria-hidden="true">→</span></b></a>
      </div>
    </section>
    <footer>Cliffs Lunch Club</footer>
  </main>;
}

function SchoolSelection() {
  const [selectedSchool, setSelectedSchool] = useState('');
  const [schools, setSchools] = useState<{ name: string; public_slug: string }[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let mounted = true;
    pb.send<{ name: string; public_slug: string }[]>('/api/public-schools', { method: 'GET', requestKey: null })
      .then((records) => { if (mounted) { setSchools(records); setError(''); } })
      .catch(() => { if (mounted) setError('School menus are unavailable right now. Please try again.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);
  return <main className="school-select-page parent-school-selection">
    <a className="back-link" href="/">← Back to home</a>
    <div className="eyebrow">FOR PARENTS</div><h1>Choose your school</h1><p className="muted">Select a school to view its lunch menu.</p>
    {error && <div className="notice error">{error}</div>}
    {loading && <p className="muted">Loading schools…</p>}
    {!loading && !error && <><label>School<select value={selectedSchool} onChange={(event) => setSelectedSchool(event.target.value)}><option value="">Select your school</option>{schools.map((school) => <option key={school.public_slug} value={school.public_slug}>{school.name}</option>)}</select></label>{!schools.length && <div className="panel empty-state"><p>No school menus are available yet.</p></div>}{selectedSchool && <div className="parent-selected-menu"><PublicMenu key={selectedSchool} slug={selectedSchool} embedded /></div>}</>}

  </main>;
}

function AdminApp({ superAdminOnly = false, schoolSlug = '' }: { superAdminOnly?: boolean; schoolSlug?: string }) {
  const [user, setUser] = useState<User | null>((pb.authStore.model as User | null) || null);
  const [schoolAccess, setSchoolAccess] = useState<{account: string; allowed: boolean; message: string; url?: string} | null>(null);
  const [authReady, setAuthReady] = useState(!pb.authStore.isValid);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>((pb.authStore.model as User | null)?.role === 'daycare_admin' && !superAdminOnly ? 'students' : 'summary');
  const [daycares, setDaycares] = useState<Daycare[]>([]);
  const [selected, setSelected] = useState((pb.authStore.model as User | null)?.role === 'clc_admin' ? 'all' : '');
  const [classrooms, setClassrooms] = useState<Row[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [scheduleHistory, setScheduleHistory] = useState<RosterVersion[]>([]);
  const [subs, setSubs] = useState<Row[]>([]);
  const [menuDays, setMenuDays] = useState<MenuDay[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [weekAnchor] = useState(new Date());
  const [month, setMonth] = useState(localMonth());
  const [busy, setBusy] = useState(false);
  const loadVersion = useRef(0);
  const [subStudent, setSubStudent] = useState('');
  const [subSearch, setSubSearch] = useState('');
  const [subClassroom, setSubClassroom] = useState('');
  const [subEditing, setSubEditing] = useState<Row | null>(null);
  const [subEditDay, setSubEditDay] = useState('Monday');
  const [subEditCode, setSubEditCode] = useState('A');
  const [subSaving, setSubSaving] = useState(false);
  useEffect(() => { setSubSearch(''); setSubClassroom(''); setSubStudent(''); setSubEditing(null); }, [selected]);
  const [subDate, setSubDate] = useState('');
  const [subCode, setSubCode] = useState('A');

  useEffect(() => {
    let active = true;
    const unsubscribe = pb.authStore.onChange((_token, model) => setUser((model as User | null) || null));
    if (pb.authStore.isValid) {
      void pb.collection('users').authRefresh<User>({ requestKey: null })
        .then((result) => { if (active) { setUser(result.record); setTab(result.record.role === 'clc_admin' ? 'summary' : 'students'); } })
        .catch(() => { if (active) { pb.authStore.clear(); setUser(null); } })
        .finally(() => { if (active) setAuthReady(true); });
    } else {
      setUser(null);
      setAuthReady(true);
    }
    return () => { active = false; unsubscribe(); };
  }, []);
  const isClc = user?.role === 'clc_admin';
  const current = daycares.find((d) => d.id === selected) || null;
  const availableSubCodes = enabledSubstitutionCodes(current);
  useEffect(() => { setSubCode(previous => availableSubCodes.includes(previous) ? previous : availableSubCodes[0] || ''); }, [current?.id, availableSubCodes.join('|')]);
  const dates = useMemo(() => weekDates(weekAnchor), [weekAnchor]);

  async function load() {
    if (!user) return;
    const version = ++loadVersion.current;
    const accountId = user.id;
    setBusy(true); setError('');
    try {
      await pb.send('/api/student-lifecycle', { method: 'GET', requestKey: null });
      const [locations, rooms, kids, versions, replacements, menus, items] = await Promise.all([
        pb.collection('daycares').getFullList<Daycare>({ sort: 'name', requestKey: null }),
        pb.collection('classrooms').getFullList({ sort: 'name', requestKey: null }),
        pb.collection('students').getFullList<Student>({ sort: 'name', requestKey: null }),
        pb.collection('schedule_history').getFullList<RosterVersion>({ sort: 'effective_date', requestKey: null }),
        pb.collection('substitutions').getFullList({ sort: 'service_date', requestKey: null }),
        pb.collection('menu_days').getFullList<MenuDay>({ sort: 'service_date', requestKey: null }),
        ...(isClc ? [pb.collection('menu_items').getFullList<MenuItem>({ sort: 'name', requestKey: null })] : [Promise.resolve([])]),
      ]);
      if (version !== loadVersion.current || pb.authStore.model?.id !== accountId) return;
      setDaycares(locations);
      setClassrooms(rooms);
      setStudents(kids.map((k) => ({ ...k, service_days: Array.isArray(k.service_days) ? k.service_days : [] })));
      setScheduleHistory(versions);
      setSubs(replacements); setMenuDays(menus); setMenuItems(items);
      setSelected((previous) => {
        if (user.role !== 'clc_admin') return locations.some((school) => school.id === user.daycare) ? user.daycare : '';
        return previous === 'all' || locations.some((school) => school.id === previous) ? previous : 'all';
      });
    } catch (e) { if (version === loadVersion.current && pb.authStore.model?.id === accountId) setError(message(e)); }
    finally { if (version === loadVersion.current) setBusy(false); }
  }
  async function refreshMenus() {
    setMenuDays(await pb.collection('menu_days').getFullList<MenuDay>({ sort: 'service_date', requestKey: null }));
  }
  function mergeMenus(records: MenuDay[]) {
    setMenuDays(previous => {
      const byId = new Map(previous.map(row => [row.id, row]));
      records.forEach(record => byId.set(record.id, record));
      return [...byId.values()];
    });
  }
  useEffect(() => {
    let active = true;
    setSchoolAccess(null);
    if (!authReady || !user || (superAdminOnly && user.role !== 'clc_admin')) return;
    if (!schoolSlug) { void load(); return; }
    if (user.role !== 'daycare_admin' || !user.daycare) {
      setSchoolAccess({account: user.id, allowed: false, message: 'This sign-in is for this school’s assigned admin account.'});
      return;
    }
    void pb.collection('daycares').getOne<Daycare>(user.daycare, {requestKey: null}).then(school => {
      if (!active) return;
      const allowed = school.public_slug === schoolSlug;
      setSchoolAccess({account: user.id, allowed, message: allowed ? '' : `Your account belongs to ${school.name}. Please use your school’s admin sign-in.`, url: schoolSubdomainBySlug[school.public_slug] ? `https://${schoolSubdomainBySlug[school.public_slug]}.cliffslunchclub.com/?admin=1` : undefined});
      if (allowed) void load();
    }).catch(() => { if (active) setSchoolAccess({account: user.id, allowed: false, message: 'Unable to verify your school access. Please sign out and try again.'}); });
    return () => { active = false; loadVersion.current++; };
  }, [authReady, user?.id, user?.role, user?.daycare, schoolSlug]);
  useEffect(() => () => { loadVersion.current++; }, []);

  async function signIn(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const result = await pb.collection('users').authWithPassword<User>(email.trim().toLowerCase(), password);
      setSelected(result.record.role === 'clc_admin' ? 'all' : result.record.daycare);
      setTab(result.record.role === 'clc_admin' ? 'summary' : 'students');
      if (superAdminOnly && result.record.role !== 'clc_admin') {
        pb.authStore.clear();
        setError('This sign-in is for CLC super admins. Use your school admin sign-in on your school’s subdomain.');
      }
    }
    catch (e) { setError(message(e)); }
  }
  function signOut() { loadVersion.current++; pb.authStore.clear(); setSelected(''); setDaycares([]); setClassrooms([]); setStudents([]); setScheduleHistory([]); setSubs([]); setMenuDays([]); setMenuItems([]); setBusy(false); setError(''); }

  const operationsAvailable = isClc || Boolean(current?.operations_enabled);
  const substitutionsAvailable = Boolean(current?.allow_substitutions);
  const showStudentTab = operationsAvailable || substitutionsAvailable;
  useEffect(() => { if (!isClc && current && tab === 'students' && !showStudentTab) setTab('menu'); }, [isClc, current?.id, showStudentTab, tab]);

  if (authReady && user && schoolSlug && (schoolAccess?.account !== user.id || !schoolAccess.allowed)) return <main className="login-page"><div className="login-card"><h1>{schoolAccess?.account === user.id ? 'School access restricted' : 'Checking school access…'}</h1>{schoolAccess?.account === user.id && <><p>{schoolAccess.message}</p>{schoolAccess.url && <a className="back-link" href={schoolAccess.url}>Open your school’s admin sign-in →</a>}<button className="outline" onClick={signOut}>Sign out</button><a className="back-link" href="/">View this school’s menu</a></>}</div></main>;
  if (superAdminOnly && user && !isClc) return <main className="login-page"><div className="login-card"><div className="eyebrow">CLC SUPER ADMIN</div><h1>CLC admin access only</h1><p>This domain is reserved for CLC super admins.</p><button className="outline" onClick={signOut}>Sign out</button></div></main>;
  if (!authReady) return <main className="login-page"><div className="loading">Checking sign-in…</div></main>;

  async function createDaycare() {
    const name = window.prompt('School name');
    if (!name?.trim()) return;
    const base = slugify(name);
    try {
      const existing = new Set(daycares.map((d) => d.public_slug));
      let slug = base || 'daycare'; let n = 2;
      while (existing.has(slug)) slug = `${base}-${n++}`;
      const record = await pb.collection('daycares').create({ name: name.trim(), public_slug: slug, active: true, operations_enabled: true, baseline_counts: {}, baseline_pizza_counts: {}, count_mode: 'roster', allow_substitutions: false, sizes_enabled: false, sub_a_label: 'Option A', sub_b_label: 'Option B', sub_c_label: 'Option C', sub_v_label: 'Vegetarian' });
      setSelected(record.id); await load();
    } catch (e) { setError(message(e)); }
  }
  async function addAdmin(daycare: Daycare) {
    if (!daycare.operations_enabled) { setError('Enable daycare operations before creating a daycare admin.'); return; }
    const name = window.prompt(`School admin name for ${daycare.name}`); if (!name?.trim()) return;
    const accountEmail = window.prompt('Admin email'); if (!accountEmail?.trim()) return;
    const accountPassword = window.prompt('Temporary password (at least 12 characters)'); if (!accountPassword) return;
    try { await pb.send('/api/daycare-admins', { method: 'POST', body: { display_name: name.trim(), email: accountEmail.trim(), password: accountPassword, daycare: daycare.id } }); window.alert(`School admin account created for ${daycare.name}.`); }
    catch (e) { setError(message(e)); }
  }
  async function saveDaycare(values: Partial<Daycare>) {
    const target = daycares.find((d) => d.id === (values.id || current?.id));
    if (!target || !isClc) return;
    const { id: _id, ...patch } = values;
    try {
      await pb.collection('daycares').update(target.id, patch);
      await load();
    }
    catch (e) { setError(message(e)); }
  }

  const locStudents = students.filter((s) => selected === 'all' ? true : s.daycare === selected);
  const selectableDaycare = selected === 'all' ? null : current;
  const nav: [Tab, string][] = showStudentTab ? [['students', 'Students & Classrooms']] : [];
  if (!isClc) nav.push(['menu', 'Menu']);
  nav.push(['invoices', 'Invoices']);
  if (isClc) { nav.unshift(['summary', 'Weekly Summary'], ['kitchen-notes', 'Kitchen Notes']); nav.push(['menu', 'Monthly Menus'], ['overview', 'Menu Overview'], ['items', 'Menu Items'], ['audit', 'Audit Log'], ['users', 'School Admins'], ['locations', 'School Settings']); }
  else nav.push(['audit', 'Audit Log']);

  if (!user) return <main className="login-page"><form className="login-card" onSubmit={signIn}>
    <a className="back-link" href="/">← Back to home</a><div className="eyebrow">{superAdminOnly ? 'CLC SUPER ADMIN' : 'SCHOOL STAFF'}</div><h1>{superAdminOnly ? 'CLC super admin sign in' : 'Admin sign in'}</h1><p>{superAdminOnly ? 'Sign in to manage menus and school settings across all locations.' : 'Sign in to manage schedules, substitutions, and counts.'}</p>
    {error && <div className="notice error">{error}</div>}
    <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
    <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
    <button className="primary full">Sign in</button>
  </form></main>;

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div><b>Cliffs Lunch Club</b><small>School workspace</small></div></div>
      <div className="top-actions">{isClc && <select aria-label="Choose daycare" value={selected} onChange={(e) => setSelected(e.target.value)}><option value="all">All daycares</option>{daycares.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        {!isClc && <span className="location-chip">{current?.name || 'Your daycare'}</span>}<span className="user-chip">{user.display_name || user.email}</span><button className="signout-button" onClick={signOut}>Sign out</button></div>
    </header>
    <nav className="tabs">{nav.map(([id, label]) => <button key={id} className={tab === id ? 'tab active' : 'tab'} onClick={() => setTab(id)}>{label}</button>)}</nav>
    <main className="content">
      {error && <div className="notice error">{error}<button className="quiet" onClick={() => setError('')}>Dismiss</button></div>}
      {busy && <div className="loading workspace-loading" role="status">Refreshing…</div>}
      {tab === 'audit' && <AuditLog schools={daycares} selected={selected} isClc={isClc} onUndo={load} />}
      {tab === 'students' && showStudentTab && <section className="page-stack">{(operationsAvailable || substitutionsAvailable) && <SchoolStudentsPage subs={subs} current={selectableDaycare} isClc={isClc} students={students} classrooms={classrooms} onRefresh={load} error={setError} />}{current?.allow_substitutions && <CollapsiblePanel key={current.id} className="panel sub-panel " heading={<><h3>Substitutions</h3></>} defaultExpanded={false}><div className="collapsible-content"><p className="muted">Choose a student, day, and option.</p>
          <div className="student-filter-bar"><select aria-label="Filter substitutions by classroom" value={subClassroom} onChange={event => { setSubClassroom(event.target.value); setSubStudent(''); }}><option value="">All Classrooms</option>{[...classrooms].filter(room => room.daycare === current.id).sort((a,b) => Number(a.age_order || 0) - Number(b.age_order || 0) || a.name.localeCompare(b.name)).map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select><input type="search" aria-label="Search substitutions by student name" placeholder="Search students by name…" value={subSearch} onChange={event => { setSubSearch(event.target.value); setSubStudent(''); }} /></div>
          {current.allow_substitutions && <form className="inline-form" onSubmit={async (e) => { e.preventDefault(); try { await pb.send('/api/substitutions', { method: 'POST', body: { student: subStudent, daycare: current.id, service_date: subDate, code: subCode, pizza_substitution: false } }); setSubStudent(''); await load(); } catch (err) { setError(message(err)); } }}>
            <select value={subStudent} required onChange={(e) => setSubStudent(e.target.value)}><option value="">Student</option>{locStudents.filter((s) => !pastStudent(s) && s.daycare === current.id && (!subClassroom || s.classroom === subClassroom) && s.name.toLowerCase().includes(subSearch.trim().toLowerCase())).map((s) => <option key={s.id} value={s.id}>{shortStudentName(s.name)}</option>)}</select>
            <select value={subDate} required onChange={(e) => setSubDate(e.target.value)}><option value="">Weekday</option>{dates.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}</select>
            <select required disabled={!availableSubCodes.length} value={subCode} onChange={(e) => setSubCode(e.target.value)}>{availableSubCodes.map((code) => <option key={code} value={code}>{substitutionName(current, code)} — {current[`sub_${code.toLowerCase()}_label`] || `Option ${code}`}</option>)}</select>
            <button className="primary" disabled={!availableSubCodes.length || !subCode}>Add recurring</button>{!availableSubCodes.length && <p className="muted small">No substitution options are enabled for this school.</p>}
          </form>}
          <div className="saved-subs">{subs.filter((s) => { const student = locStudents.find(kid => kid.id === s.student); return s.daycare === current.id && s.recurring && (!subClassroom || student?.classroom === subClassroom) && (student?.name || '').toLowerCase().includes(subSearch.trim().toLowerCase()); }).map((s) => <div className="list-row" key={s.id}><span>{s.weekday} · {shortStudentName(locStudents.find((kid) => kid.id === s.student)?.name || 'Student')}: <strong className="substitution-code">{substitutionName(current, s.code)}</strong></span>{subEditing?.id === s.id ? <form className="substitution-edit-form" onSubmit={async event => { event.preventDefault(); if (subSaving) return; setSubSaving(true); try { const date = s.weekday === subEditDay ? dateOnly(s.service_date) : dates.find(date => dayName(date) === subEditDay); await pb.send(`/api/substitutions/${s.id}/edit`, { method:'POST', body:{ service_date:date, code:subEditCode } }); setSubEditing(null); await load(); } catch(err) { setError(message(err)); } finally { setSubSaving(false); } }}><label>Weekday<select aria-label="Edit substitution weekday" value={subEditDay} disabled={subSaving} onChange={event => setSubEditDay(event.target.value)}>{weekdays.map(day => <option key={day}>{day}</option>)}</select></label><label>Option<select aria-label="Edit substitution option" value={subEditCode} disabled={subSaving} onChange={event => setSubEditCode(event.target.value)}>{enabledSubstitutionCodes(current).map(code => <option key={code} value={code}>{substitutionName(current, code)} — {current[`sub_${code.toLowerCase()}_label`] || `Option ${code}`}</option>)}</select></label><button className="primary" disabled={subSaving}>{subSaving ? 'Saving…' : 'Save Changes'}</button><button type="button" className="quiet" disabled={subSaving} onClick={() => setSubEditing(null)}>Cancel</button></form> : <div className="button-row"><button className="quiet" disabled={subSaving} onClick={() => { setSubEditing(s); setSubEditDay(s.weekday); setSubEditCode(s.code); }}>Edit</button><button className="quiet danger-text" disabled={subSaving} onClick={async () => { if (window.confirm('Remove this substitution?')) { try { await pb.collection('substitutions').delete(s.id); await load(); } catch (err) { setError(message(err)); } } }}>Remove</button></div>}</div>)}</div>
          {!subs.some(s => { const student = locStudents.find(kid => kid.id === s.student); return s.daycare === current.id && s.recurring && (!subClassroom || student?.classroom === subClassroom) && (student?.name || "").toLowerCase().includes(subSearch.trim().toLowerCase()); }) && <p className="muted small" role="status">{subSearch.trim() || subClassroom ? "No substitutions match your search or classroom filter." : "No recurring substitutions recorded."}</p>}
        </div></CollapsiblePanel>}
</section>}
      {tab === 'invoices' && <InvoicesPage key={selected} schools={daycares} isClc={isClc} currentId={selected === 'all' ? '' : selected} />}
      {tab === 'kitchen-notes' && isClc && <KitchenNotes />}
      {tab === 'summary' && isClc && <section className="page-stack weekly-summary-page"><PageTitle title="Weekly Summary" subtitle="Recurring weekday counts in a kitchen sheet. Use the monthly menu printout alongside it." /><div className="toolbar"><button className="primary" onClick={() => window.print()}>Print Landscape Summary</button></div><WeeklySummary locations={daycares.filter((d) => selected === 'all' || d.id === selected)} students={students} history={scheduleHistory} subs={subs} /><DatedKitchenCounts schools={daycares.filter((d) => selected === 'all' || d.id === selected)} /></section>}
      {tab === 'menu' && !isClc && current && <PublicMenu slug={current.public_slug} embedded />}
      {tab === 'overview' && isClc && <MenuOverview daycares={daycares} menuDays={menuDays} month={month} setMonth={setMonth} />}
      {tab === 'menu' && isClc && <MenuPage menuItems={menuItems} current={selectableDaycare} daycares={daycares} month={month} setMonth={setMonth} menuDays={menuDays} onRefreshMenus={refreshMenus} onMenusSaved={mergeMenus} error={setError} />}
      {tab === 'items' && isClc && <MenuItemsPage items={menuItems} onRefresh={load} error={setError} />}
      {tab === 'users' && isClc && <SchoolAdminsPage daycares={daycares} error={setError} />}
      {tab === 'locations' && isClc && <LocationsPage daycares={daycares} onCreate={createDaycare} onAddAdmin={addAdmin} onSave={saveDaycare} onRefresh={load} />}
    </main>
    <footer>Cliffs Lunch Club</footer>
  </div>;
}


function SchoolStudentsPage({ subs, current, isClc, students, classrooms, onRefresh, error }: { subs: Row[]; current: Daycare | null; isClc: boolean; students: Student[]; classrooms: Row[]; onRefresh: () => Promise<void>; error: (s: string) => void }) {
  const school = current;
  const [rosterRevision,setRosterRevision]=useState(0);
  return <section className="page-stack"><PageTitle title="Students & Classrooms" subtitle={school ? `Manage ${school.name}’s roster and recurring weekly service days.` : 'Select a school in the top-right selector to manage its roster, lunch requests, and substitutions.'} />
    {!school && <Empty collapsible title="Select a School" text="Use the school selector at the top right to choose a school." />}
    {school && <WeeklyRoster key={`weekly:${school.id}`} school={school} revision={rosterRevision} students={students} substitutions={subs} classrooms={classrooms}/> }
    {school && <NotesRequests key={`notes:${school.id}`} onChange={()=>setRosterRevision(value=>value+1)} school={school} isClc={isClc} students={students} classrooms={classrooms} />}
    {school && isClc && <CountSettings key={`${school.id}:${school.count_mode}:${JSON.stringify(school.baseline_counts)}:${JSON.stringify(school.baseline_pizza_counts)}:${JSON.stringify(school.clc_managed_counts)}`} school={school} onRefresh={onRefresh} error={error} />}
    {school && (isClc || school.operations_enabled) && (school.count_mode === 'manual' ? <CollapsiblePanel as="div" title="Section" defaultExpanded={false} className="panel empty-state"><h2>{school.name}</h2><p>Counts use the saved weekday totals. CLC can switch this school to students and classrooms above.</p></CollapsiblePanel> : <StudentsPage isClc={isClc} subs={subs} key={`roster:${school.id}`} current={school || null} students={students.filter((s) => s.daycare === school?.id)} classrooms={classrooms.filter((c) => c.daycare === school?.id)} onRefresh={onRefresh} error={error} />)}
  </section>;
}

function CountSettings({ school, onRefresh, error }: { school: Daycare; onRefresh: () => Promise<void>; error: (s: string) => void }) {
  const [mode, setMode] = useState(school.count_mode || 'roster');
  const [effective, setEffective] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()));
  const [rate, setRate] = useState(Number(school.invoice_rate ?? 4));
  const [counts, setCounts] = useState(school.baseline_counts || {});
  const [managed, setManaged] = useState(school.clc_managed_counts || {});
  const [saving, setSaving] = useState(false);
  return <CollapsiblePanel as="form" title="Section" defaultExpanded={false} className="panel count-settings" onSubmit={async (e) => { e.preventDefault(); setSaving(true); try { await pb.collection('daycares').update(school.id, { count_mode: mode, baseline_counts: counts, clc_managed_counts: managed, invoice_rate: rate, billing_effective_date: effective }); await onRefresh(); } catch (err) { error(message(err)); } finally { setSaving(false); } }}>
    <h2>{school.name} Count Settings</h2><label>Effective Date<DateField required value={effective} onChange={setEffective} label="Effective Date" /></label><label>Meal Rate<input type="number" required min="0" max="1000" step=".01" value={rate} onChange={e => setRate(Number(e.target.value))} /></label><p className="muted">Changes apply to invoices and dated kitchen counts from the effective date. Rates are the same for all sizes and pizza Fridays.</p><label>Count method<select value={mode} onChange={(e) => setMode(e.target.value as 'roster' | 'manual')}><option value="roster">Students and Classrooms</option><option value="manual">Manual weekday totals</option></select></label>
    <p className="muted small">Weekday totals repeat each week. Allergy students are handled directly by CLC and shown separately from school-managed students; both are included in lunch totals. Switching methods keeps the existing roster and manual totals.</p>
    <div className="weekday-counts">{weekdays.map((day) => <div key={day}><b>{day}</b>{mode === 'manual' && <label>School students<input type="number" required min="0" max="10000" step="1" value={counts[day] || 0} onChange={(e) => setCounts({ ...counts, [day]: Number(e.target.value) })} /></label>}{mode === 'manual' && <label>Allergies<input type="number" required min="0" max="10000" step="1" value={managed[day] || 0} onChange={(e) => setManaged({ ...managed, [day]: Number(e.target.value) })} /></label>}</div>)}</div><button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save Count Settings'}</button>
  </CollapsiblePanel>;
}

function SubstitutionNames({ rows, students, school }: { rows: Row[]; students: Student[]; school: Daycare }) {
  return <>{rows.map((r, i) => <span className="summary-substitution" key={r.id}>{i > 0 && '  -  '}{shortStudentName(students.find((student) => student.id === r.student)?.name || 'Student')}: <strong className="substitution-code">{substitutionName(school, r.code)}</strong></span>)}</>;
}

function WeeklySummary({ locations, students, history, subs }: { locations: Daycare[]; students: Student[]; history: RosterVersion[]; subs: Row[] }) {
  const data = locations.map((school) => ({ school, days: weekdays.map((day) => {
    const roster = school.count_mode === 'manual' ? [] : scheduledStudentsForDate(students, history, school.id, day, weekDates(new Date())[weekdays.indexOf(day)]);
    const replacements = subs.filter((sub) => sub.daycare === school.id && sub.recurring && sub.weekday === day && roster.some((s) => s.id === sub.student));
    const managed = school.count_mode === 'manual' ? Number(school.clc_managed_counts?.[day] || 0) : 0;
    const total = school.count_mode === 'manual' ? Number(school.baseline_counts?.[day] || 0) + managed : roster.length;
    return { day, roster, replacements, total, managed, pizza: day === 'Friday' && school.public_slug !== 'tle-englewood-cliffs' ? Math.ceil(Math.max(0, total - replacements.length) / 3) : 0 };
  }) }));
  return <CollapsiblePanel as="div" title="Section" className="weekly-summary"><h2>Cliffs Lunch Club — Weekly Kitchen Summary</h2>
    <table className="summary-overview"><thead><tr>{weekdays.map((day) => <th key={day}>{day}</th>)}</tr></thead><tbody><tr>{weekdays.map((day, i) => <td key={day}><strong>{day === 'Friday' ? `${data.reduce((n, s) => n + s.days[i].pizza, 0)} Pizzas${data.filter(s => s.school.public_slug === 'tle-englewood-cliffs').reduce((n, s) => n + s.days[i].total, 0) ? ' + ' + data.filter(s => s.school.public_slug === 'tle-englewood-cliffs').reduce((n, s) => n + s.days[i].total, 0) + ' Meals' : ''}` : data.reduce((n, s) => n + s.days[i].total, 0)}</strong></td>)}</tr>{data.map(({ school, days }) => <tr key={school.id}>{days.map((d) => <td key={d.day}><b>{school.name.replace('Lightbridge ', '').replace('Englewood Cliffs', 'EC')}</b>{(d.day !== 'Friday' || school.public_slug === 'tle-englewood-cliffs') && <div className="summary-meal-total">{d.total}</div>}<div>{d.day === 'Friday' && school.public_slug !== 'tle-englewood-cliffs' ? `${d.pizza} Pizzas` : school.sizes_enabled && school.count_mode === 'roster' ? `${d.roster.filter((s) => s.size === 'large' && !d.replacements.some((r) => r.student === s.id)).length} Large + ${d.roster.filter((s) => s.size === 'small' && !d.replacements.some((r) => r.student === s.id)).length} Small + ${d.replacements.length} Subs` : <>{d.total - d.managed - d.replacements.length} Standard{d.replacements.length + d.managed > 0 && ` + ${d.replacements.length + d.managed} Subs`}</>}</div></td>)}</tr>)}</tbody></table>
    <div className="summary-school-grid">{data.map(({ school, days }) => <div className="summary-school" key={school.id}><h3>{school.name.toUpperCase()} TOTALS</h3><table className={school.public_slug === 'lightbridge-bergenfield' ? 'bergenfield-totals' : ''}>{school.public_slug === 'lightbridge-bergenfield' && <colgroup><col style={{ width: '8%' }} /><col style={{ width: '14%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: '58%' }} /></colgroup>}<thead><tr>{school.public_slug === 'lightbridge-bergenfield' ? <><th>Total</th><th>Day / Size</th></> : <><th>Day / Size</th><th>Total</th></>}<th>Standard</th><th>Subs</th><th>Substitutions / Allergies</th></tr></thead><tbody>{days.flatMap((d) => {
      const sizes = school.count_mode !== 'manual' && school.sizes_enabled && d.day !== 'Friday' ? ['small', 'large'] : ['all'];
      return sizes.map((size, index) => { const kids = size === 'all' ? d.roster : d.roster.filter((s) => s.size === size); const replacements = size === 'all' ? d.replacements.filter((r) => d.day !== 'Friday' || !r.pizza_substitution) : d.replacements.filter((r) => kids.some((s) => s.id === r.student)); const total = size === 'all' ? d.total : kids.length;
        return <tr key={`${d.day}:${size}`}>{school.public_slug === 'lightbridge-bergenfield' && index === 0 && <td rowSpan={sizes.length}>{d.total}</td>}<th>{d.day.slice(0, 3)}{size !== 'all' ? ` ${titleCase(size)}` : ''}</th>{school.public_slug !== 'lightbridge-bergenfield' && index === 0 && <td rowSpan={sizes.length}>{d.total}</td>}<td>{total - d.managed - (d.day === 'Friday' ? d.replacements.length : replacements.length)}</td><td>{replacements.length + d.managed}</td><td>{replacements.length > 0 && <SubstitutionNames rows={replacements} students={students} school={school} />}{d.managed > 0 && <span>{replacements.length > 0 && '  -  '}{d.managed} Allergies</span>}{!replacements.length && !d.managed && '—'}</td></tr>;
      });
    })}{school.public_slug !== 'tle-englewood-cliffs' && <tr>{school.public_slug === 'lightbridge-bergenfield' ? <><td>{days[4].pizza}</td><th>Friday pizza</th></> : <><th>Friday pizza</th><td>{days[4].pizza}</td></>}<td>{days[4].pizza}</td><td>{days[4].replacements.filter((r) => r.pizza_substitution).length}</td><td>{days[4].replacements.some((r) => r.pizza_substitution) ? <SubstitutionNames rows={days[4].replacements.filter((r) => r.pizza_substitution)} students={students} school={school} /> : '—'}</td></tr>}</tbody></table>{school.allow_substitutions && <div className={`summary-legend${school.public_slug === 'lightbridge-bergenfield' ? ' summary-legend-bergenfield' : school.public_slug === 'tle-englewood-cliffs' ? ' summary-legend-tle' : ''}`}>{enabledSubstitutionCodes(school).map((code) => <div key={code}><b>{substitutionName(school, code)}</b> — {school[`sub_${code.toLowerCase()}_label`] || `Option ${code}`}</div>)}</div>}</div>)}</div>
  </CollapsiblePanel>;
}

function StudentEditor({ editing, onClose, children }: { editing: boolean; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (editing) dialog.current?.showModal(); }, [editing]);
  if (!editing) return <CollapsiblePanel as="div" title="Add Student" defaultExpanded={false} className="panel">{children}</CollapsiblePanel>;
  return <dialog ref={dialog} className="student-modal" aria-labelledby="student-editor-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) { const bounds = event.currentTarget.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose(); } }}><button type="button" className="quiet modal-close" aria-label="Close student editor" onClick={onClose}>×</button>{children}</dialog>;
}

function StudentsPage({ isClc, subs, current, students, classrooms, onRefresh, error }: { isClc: boolean; subs: Row[]; current: Daycare | null; students: Student[]; classrooms: Row[]; onRefresh: () => Promise<void>; error: (s: string) => void }) {
  function studentEffectiveDate(offsetDays = 0) { const date = new Date(schoolToday() + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() + offsetDays); return date.toISOString().slice(0, 10); }
  const [effective, setEffective] = useState(() => studentEffectiveDate());
  const [sortKey, setSortKey] = useState('classroom');
  const [sortDirection, setSortDirection] = useState(1);
  const [classroomFilter, setClassroomFilter] = useState('');
  const [rosterFilter, setRosterFilter] = useState('active');
  const [lastLunchDate, setLastLunchDate] = useState('');
  const [bulkLastDate, setBulkLastDate] = useState(() => studentEffectiveDate(-1));
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [destination, setDestination] = useState(''); const [moving, setMoving] = useState(false); const [moveNotice, setMoveNotice] = useState('');

  const orderedRooms = [...classrooms].sort((a, b) => Number(a.age_order || 0) - Number(b.age_order || 0) || a.name.localeCompare(b.name));
  function sortBy(key: string) { if (key === sortKey) setSortDirection(-sortDirection); else { setSortKey(key); setSortDirection(1); } }
  function studentSortValue(student: Student): string | number {
    if (sortKey === 'classroom') return orderedRooms.findIndex((c) => c.id === student.classroom);
    if (sortKey === 'days') return weekdays.filter((day) => student.service_days.includes(day)).join(', ');
    if (sortKey === 'active') return student.active ? 1 : 0;
    return String(student[sortKey] || '');
  }
  const sortedStudents = [...students].sort((a, b) => { const av = studentSortValue(a), bv = studentSortValue(b); return (typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))) * sortDirection || a.name.localeCompare(b.name); });
  const [roomName, setRoomName] = useState(''); const [editing, setEditing] = useState<Student | null>(null);
  const [name, setName] = useState(''); const [room, setRoom] = useState(''); const [days, setDays] = useState<string[]>([]); const [active, setActive] = useState(true);
  const visibleStudents = sortedStudents.filter((student) => student.daycare === current?.id && inRoster(student, rosterFilter) && (!classroomFilter || student.classroom === classroomFilter) && student.name.toLowerCase().includes(studentSearch.trim().toLowerCase()));
  const exportRows = rosterRows(visibleStudents, classrooms as { id: string; name: string }[], subs as any, current?.id || "", true, current?.sub_option_names);
  const exportName = `${current?.name || "School"} Student Roster`;
  const chosenStudents = visibleStudents.filter((student) => selectedIds.includes(student.id));
  if (!current) return <Empty collapsible title="Choose one daycare" text="Select a single daycare in the top bar to manage its roster." />;
  async function saveRoom(e: FormEvent) { e.preventDefault(); try { await pb.collection('classrooms').create({ name: roomName.trim(), daycare: current!.id, active: true, meal_size: current!.sizes_enabled ? 'small' : 'standard', age_order: Math.max(0, ...classrooms.map((c) => Number(c.age_order || 0))) + 1 }); setRoomName(''); await onRefresh(); } catch (e) { error(message(e)); } }
  function edit(s: Student) { setEffective(studentEffectiveDate()); setEditing(s); setName(s.name); setRoom(s.classroom); setDays(s.service_days || []); setActive(s.active); setLastLunchDate(s.last_lunch_date || ''); }
  function reset() { setEffective(studentEffectiveDate()); setEditing(null); setName(''); setRoom(orderedRooms[0]?.id || ''); setDays([]); setActive(true); setLastLunchDate(''); }
  async function reviewRequests(ids: string[], date: string) {
    if (!ids.length || !date) return {};
    const preview = await pb.send<Row>('/api/student-lifecycle', { method:'POST', body:{action:'preview',daycare:current!.id,students:ids,last_lunch_date:date},requestKey:null });
    const requests: Row[] = preview.requests;
    if (!requests.length) return {};
    const remove = window.confirm(`Delete ${requests.length} one-off lunch request${requests.length === 1 ? '' : 's'} after ${invoiceDate(date)}?\n\nOK = Yes, delete these requests. Cancel = No, keep them as explicit lunch requests.\n\nDraft invoices and kitchen counts update when requests are deleted. Issued invoices stay unchanged and may need a credit.`);
    return {delete_future_requests:remove,reviewed_requests:requests.map(r=>r.id)};
  }
  async function saveStudent(e: FormEvent) {
    e.preventDefault(); if (moving) return; setMoving(true); setMoveNotice('');
    try {
      const decision = await reviewRequests(editing ? [editing.id] : [], lastLunchDate);
      const result = await pb.send<Row>('/api/student-lifecycle', {method:'POST',requestKey:null,body:{action:'save',id:editing?.id,daycare:current!.id,name:name.trim(),classroom:room,service_days:days,active,billing_effective_date:effective,last_lunch_date:lastLunchDate,...decision}});
      reset(); await onRefresh(); setMoveNotice(result.message);
    } catch(err) { error(message(err)); } finally { setMoving(false); }
  }
  function archive(s: Student) { edit(s); setLastLunchDate(s.last_lunch_date || studentEffectiveDate(-1)); }
  async function archiveSelectedStudents() {
    if (!chosenStudents.length || !bulkLastDate || moving) return;
    if (!window.confirm(`Set ${invoiceDate(bulkLastDate)} as the last lunch date for ${chosenStudents.length} selected students? Their records and earlier schedules will be retained.`)) return;
    setMoving(true); setMoveNotice('');
    try {
      const ids=chosenStudents.map(s=>s.id),decision=await reviewRequests(ids,bulkLastDate);
      const result=await pb.send<Row>('/api/student-lifecycle',{method:'POST',requestKey:null,body:{action:'archive',daycare:current!.id,students:ids,last_lunch_date:bulkLastDate,...decision}});
      setSelectedIds([]);await onRefresh();setMoveNotice(result.message);
    } catch(err) { error(message(err)); } finally { setMoving(false); }
  }
  async function moveStudents() {
    const target = classrooms.find((classroom) => classroom.id === destination && classroom.daycare === current!.id && classroom.active);
    const moves = chosenStudents.filter((student) => student.classroom !== destination);
    if (!target || !moves.length || moving) return;
    if (!window.confirm(`Move ${moves.length} selected student${moves.length === 1 ? '' : 's'} to ${target.name}?\n\n${moves.map((student) => shortStudentName(student.name)).join(', ')}\n\nConfirm only after reviewing the selected students. Their meal schedules and substitutions will stay the same.`)) return;
    setMoving(true); setMoveNotice('');
    try { await pb.send('/api/move-students', { method: 'POST', body: { daycare: current!.id, classroom: destination, students: moves.map((student) => student.id) } }); setSelectedIds([]); setDestination(''); await onRefresh(); setMoveNotice(`${moves.length} students moved to ${target.name}.`); }
    catch (err) { error(message(err)); } finally { setMoving(false); }
  }
  async function deleteSelectedStudents() {
    if (!chosenStudents.length || moving) return;
    if (!window.confirm(`Permanently delete ${chosenStudents.length} selected student${chosenStudents.length === 1 ? '' : 's'}?\n\n${chosenStudents.map((student) => shortStudentName(student.name)).join(', ')}\n\nTheir recurring substitutions will also be deleted. This cannot be undone.`)) return;
    setMoving(true); setMoveNotice('');
    try { await pb.send('/api/delete-students', { method: 'POST', body: { daycare: current!.id, students: chosenStudents.map((student) => student.id) } }); setSelectedIds([]); await onRefresh(); setMoveNotice(`${chosenStudents.length} students deleted.`); }
    catch (err) { error(message(err)); } finally { setMoving(false); }
  }
  return <section className="page-stack">
    <div className="split-grid">
      <CollapsiblePanel as="div" title="Students & Classrooms" defaultExpanded={false} className="panel"><h2>Classrooms</h2><form className="inline-form" onSubmit={saveRoom}><input value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="New classroom" required /><button className="primary">Add</button></form>
        <div className="simple-list">{orderedRooms.filter((c) => c.daycare === current!.id).map((c) => <div className="list-row classroom-row" key={c.id}><span>{c.name}</span>{current.sizes_enabled && <label>Meal Size<select aria-label={`Meal size for ${c.name}`} value={c.meal_size||'small'} onChange={async e=>{try{await pb.collection('classrooms').update(c.id,{daycare:current.id,meal_size:e.target.value});await onRefresh();}catch(err){error(message(err));}}}><option value="small">Small</option><option value="large">Large</option></select></label>}<span className="muted classroom-total">{students.filter((s) => s.classroom === c.id && !pastStudent(s)).length} active students</span><div className="row-actions"><button className="quiet" onClick={async () => { const name = window.prompt('Classroom name', c.name); if (name?.trim() && name.trim() !== c.name) { try { await pb.collection('classrooms').update(c.id, { name: name.trim(), daycare: current!.id }); await onRefresh(); } catch (e) { error(message(e)); } } }}>Edit</button><button className="quiet danger-text" onClick={async () => { if (window.confirm(`Delete ${c.name}? It must have no students.`)) { try { await pb.collection('classrooms').delete(c.id); await onRefresh(); } catch (e) { error(message(e)); } } }}>Delete</button></div></div>)}</div>
      </CollapsiblePanel>
      <StudentEditor editing={Boolean(editing)} onClose={reset}><h2 id="student-editor-title">{editing ? 'Edit Student' : 'Add a Student'}</h2><form onSubmit={saveStudent} className="stack-form"><fieldset className="student-form-fields" disabled={moving}>
        <label>Student name<input value={name} onChange={(e) => setName(e.target.value)} required /></label><label>Classroom<select value={room} onChange={(e) => setRoom(e.target.value)} required><option value="">Choose classroom</option>{orderedRooms.filter((c) => c.daycare === current!.id && c.active).map((c) => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
        {current.sizes_enabled && <p>Meal Size: <b>{room ? titleCase(classrooms.find(c=>c.id===room)?.meal_size||'small') : 'Choose a Classroom'}</b> · Set by Classroom</p>}
        <label>Schedule Effective Date<DateField required value={effective} onChange={setEffective} label="Effective Date" /></label><p className="muted small">Student changes take effect today by default (New York date). Choose a different date only when scheduling a future or past correction. Draft invoice and kitchen counts update for the selected date; issued invoices remain frozen, with corrections handled as adjustments.</p><fieldset><legend>Recurring service days</legend><div className="day-picks">{weekdays.map((d) => <label key={d}><input type="checkbox" checked={days.includes(d)} onChange={(e) => { const nextDays = e.target.checked ? [...days, d] : days.filter((x) => x !== d); setDays(nextDays); }} />{d.slice(0, 3)}</label>)}</div></fieldset>
        <label>Last Lunch Date<DateField value={lastLunchDate} onChange={setLastLunchDate} label="Last Lunch Date" /></label><p className="muted small">Optional and inclusive: lunches continue through the selected date. To stop lunches today, set the last lunch date to yesterday. To include today and stop tomorrow, select today. The student's earlier history remains intact.</p>
        {!active && <p className="notice">This student is inactive. <button type="button" className="quiet" onClick={() => { setActive(true); setLastLunchDate(''); setEffective(studentEffectiveDate()); }}>Return to Active Students</button></p>}
        <div className="form-actions"><button className="primary">{moving ? 'Saving…' : editing ? 'Save Changes' : 'Add Student'}</button>{editing && <button type="button" className="outline" onClick={reset}>Cancel</button>}</div></fieldset>
      </form></StudentEditor>
    </div>
    <CollapsiblePanel key={current.id} className="panel roster-panel " heading={<><h2>Roster</h2><span className="muted small">{students.filter((s) => s.daycare === current!.id && !pastStudent(s)).length} active · {students.filter((s) => s.daycare === current!.id && pastStudent(s)).length} past</span></>} defaultExpanded={false}><div className="collapsible-content"><div className="toolbar roster-search"><div className="button-row"><button className="outline" disabled={!exportRows.length} onClick={() => printMenuHtml(rosterHtml(current!.name, exportRows))}>Print / Save PDF</button><button className="outline" disabled={!exportRows.length} onClick={() => download(rosterCsv(exportRows), `${exportName}.csv`)}>Download CSV</button><button className="outline" disabled={!exportRows.length} onClick={() => download(rosterExcel(current!.name, exportRows, current?.sub_option_names, current?.sub_enabled_codes), `${exportName}.xlsx`)}>Download Excel</button></div></div><div className="table-scroll"><table><thead><tr><th colSpan={7} className="roster-filter-cell"><div className="student-filter-bar"><select aria-label="Roster status" value={rosterFilter} disabled={moving} onChange={event => { setRosterFilter(event.target.value); setSelectedIds([]); }}><option value="active">Active Students</option><option value="past">Past Students</option><option value="all">All Students</option></select><select aria-label="Filter by classroom" value={classroomFilter} disabled={moving} onChange={(event) => { setClassroomFilter(event.target.value); setSelectedIds([]); setMoveNotice(''); }}><option value="">All Classrooms</option>{orderedRooms.filter((classroom) => classroom.daycare === current.id).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}</select><input type="search" aria-label="Search roster by student name" placeholder="Search students by name…" value={studentSearch} disabled={moving} onChange={event => { setStudentSearch(event.target.value); setSelectedIds([]); setMoveNotice(''); }} /><span className="muted small" role="status">{visibleStudents.length} matching {visibleStudents.length === 1 ? 'student' : 'students'}</span></div></th></tr><tr><th><input type="checkbox" aria-label="Select all visible students" disabled={moving || !visibleStudents.length} checked={Boolean(visibleStudents.length) && chosenStudents.length === visibleStudents.length} onChange={(event) => setSelectedIds(event.target.checked ? visibleStudents.map((student) => student.id) : [])} /></th>{[['classroom','Classroom'],['name','Name'],['size','Size'],['days','Weekly Days'],['last_lunch_date','Last Lunch Date']].map(([key,label]) => <th key={key} aria-sort={sortKey === key ? (sortDirection === 1 ? 'ascending' : 'descending') : 'none'}><button className="column-sort" onClick={() => sortBy(key)}>{label}{sortKey === key ? (sortDirection === 1 ? ' ↑' : ' ↓') : ''}</button></th>)}<th></th></tr></thead><tbody>
      {visibleStudents.map((s) => <tr key={s.id}><td><input type="checkbox" aria-label={`Select ${shortStudentName(s.name)}`} disabled={moving} checked={selectedIds.includes(s.id)} onChange={(event) => setSelectedIds(event.target.checked ? [...selectedIds, s.id] : selectedIds.filter((id) => id !== s.id))} /></td><td>{classrooms.find((c) => c.id === s.classroom)?.name || '—'}</td><td><b>{shortStudentName(s.name)}</b></td><td>{current.sizes_enabled ? titleCase(s.size || 'standard') : '—'}</td><td>{s.service_days.join(', ') || 'None'}</td><td>{s.last_lunch_date ? invoiceDate(s.last_lunch_date) : '—'}</td><td className="row-actions"><button className="quiet" onClick={() => edit(s)}>Edit</button><button className="quiet" disabled={moving} onClick={() => archive(s)}>Archive Student</button>{isClc && <button className="quiet danger-text" disabled={moving} onClick={async () => { if (window.confirm(`Permanently delete ${shortStudentName(s.name)}? Use Archive Student to retain their record. This cannot be undone.`)) { try { await pb.send('/api/delete-students',{method:'POST',body:{daycare:current.id,students:[s.id]}}); await onRefresh(); } catch (e) { error(message(e)); } } }}>Permanently Delete</button>}</td></tr>)}
      {!visibleStudents.length && <tr><td colSpan={7} className="empty-cell">No students match your roster, search, or classroom filters.</td></tr>}
    </tbody></table></div><div className="bulk-classroom-move"><span>{chosenStudents.length} selected</span><label>Move to Classroom<select value={destination} disabled={moving} onChange={(event) => setDestination(event.target.value)}><option value="">Choose destination</option>{orderedRooms.filter((classroom) => classroom.daycare === current.id && classroom.active).map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}</select></label><button className="primary" disabled={moving || !destination || !chosenStudents.some((student) => student.classroom !== destination)} onClick={() => void moveStudents()}>{moving ? 'Saving…' : 'Change Classroom for Selected Students'}</button><label>Last Lunch Date<DateField value={bulkLastDate} onChange={setBulkLastDate} label="Selected Students Last Lunch Date" disabled={moving} /></label><button className="outline" disabled={moving || !chosenStudents.length || !bulkLastDate} onClick={() => void archiveSelectedStudents()}>Archive Selected Students</button>{isClc && <button className="danger-button" disabled={moving || !chosenStudents.length} onClick={() => void deleteSelectedStudents()}>Permanently Delete Selected</button>}</div>{moveNotice && <p role="status">{moveNotice}</p>}</div></CollapsiblePanel>
  </section>;
}

function MenuOverview({ daycares, menuDays, month, setMonth }: { daycares: Daycare[]; menuDays: MenuDay[]; month: string; setMonth: (month: string) => void }) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const schools = daycares.filter(school => !excluded.includes(school.id));
  const months = [...new Set([...menuMonthOptions(), month, ...menuDays.map(day => dateOnly(day.service_date).slice(0, 7))])].sort();
  const savedFor = (school: Daycare, date: string) => menuDays.find(day => day.daycare === school.id && dateOnly(day.service_date) === date);
  return <section className="page-stack"><PageTitle title="Menu Overview" subtitle="Internal view of saved school menus, including unpublished drafts. Edit selections in Monthly Menus." />
    <div className="toolbar"><label className="month-picker">Month<select value={month} onChange={event => setMonth(event.target.value)}>{months.map(value => <option key={value} value={value}>{monthLabel(value)}</option>)}</select></label><button className="primary" disabled={!schools.length} onClick={() => printMenuHtml(menuOverviewHtml(month, schools.map(school => ({ name: school.name, mealFor: date => savedFor(school, date) }))))}>Print / Save PDF</button></div>
    <fieldset className="overview-school-picker"><legend>Include schools</legend>{daycares.map(school => <label key={school.id}><input type="checkbox" checked={!excluded.includes(school.id)} onChange={event => setExcluded(previous => event.target.checked ? previous.filter(id => id !== school.id) : [...previous, school.id])} />{school.name}</label>)}</fieldset>
    {!schools.length && <p className="muted">Select at least one school to create an overview.</p>}
    {schools.map(school => <CollapsiblePanel as="section" title="Section" className="panel overview-calendar" key={school.id}><h2>{school.name}</h2><p className="muted small">{monthLabel(month)}</p><div className="web-menu-weekdays">{weekdays.map(day => <div key={day}>{day}</div>)}</div><div className="web-menu-days">{monthDates(month).map(date => {
      const inside = date.startsWith(month), saved = inside ? savedFor(school, date) : undefined;
      return <article key={date} className={`web-menu-day ${!inside ? 'web-menu-outside' : saved?.closed ? 'web-menu-closed' : ''}`}><div className="web-menu-date">{shortDate(date)}</div>{inside && <div className="overview-meal-content"><div className="overview-meal">{saved ? saved.closed ? <strong>No Lunch Service</strong> : saved.menu || 'No menu selected' : 'Not saved'}</div>{saved?.note && <p className="web-menu-note">{saved.note}</p>}{saved && !saved.published && <span className="overview-draft">Draft</span>}</div>}</article>;
    })}</div></CollapsiblePanel>)}
  </section>;
}

function MenuPage({ menuItems: catalog, current, daycares, month, setMonth, menuDays, onRefreshMenus, onMenusSaved, error }: { menuItems: MenuItem[]; current: Daycare | null; daycares: Daycare[]; month: string; setMonth: (m: string) => void; menuDays: MenuDay[]; onRefreshMenus: () => Promise<void>; onMenusSaved: (records: MenuDay[]) => void; error: (s: string) => void }) {
  const [drafts, setDrafts] = useState<Record<string, Partial<MenuDay>>>({});
  const [copyTarget, setCopyTarget] = useState('');
  const [copying, setCopying] = useState(false);
  const [copyNotice, setCopyNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveNotice, setSaveNotice] = useState('');
  const menuItems = catalog.filter((item) => item.active).map((item) => item.name);
  const selectedLocations = current ? [current] : daycares;
  const [locationId, setLocationId] = useState(current?.id || '');
  const months = menuMonthOptions();
  const futureMonth = months[1];
  useEffect(() => { if (current) setLocationId(current.id); else if (!selectedLocations.some((d) => d.id === locationId)) setLocationId(selectedLocations[0]?.id || ''); }, [current?.id, daycares.length]);
  useEffect(() => { if (!months.includes(month)) setMonth(months[0]); }, [month, months.join('|')]);
  const location = selectedLocations.find((d) => d.id === locationId);
  const dates = monthDates(month);
  const customValue = '__custom_menu__';
  function keyFor(date: string) { return `${location?.id || 'none'}:${date}`; }
  function valueFor(date: string): Partial<MenuDay> {
    const saved = menuDays.find((d) => d.daycare === location?.id && dateOnly(d.service_date) === date);
    const weekday = dayName(date);
    const tleFriday = weekday === 'Friday' && location?.public_slug === 'tle-englewood-cliffs';
    const defaultClosed = tleFriday && !Number(location?.baseline_counts?.Friday || 0);
    return { menu: saved?.menu || (tleFriday ? 'Grilled Chicken & Veggies\nSteamed Rice' : weekday === 'Friday' && location?.public_slug !== 'lightbridge-fort-lee' ? 'Pizza' : suggestedMenuForDate(date)), note: saved?.note ?? '', closed: saved?.closed ?? defaultClosed, published: saved?.published ?? false, pizza_count: saved?.pizza_count ?? 0, ...saved, ...(tleFriday && (!saved?.menu || /pizza/i.test(saved.menu)) ? { menu: 'Grilled Chicken & Veggies\nSteamed Rice' } : {}), ...(drafts[keyFor(date)] || {}) };
  }
  function updateDraft(date: string, patch: Partial<MenuDay>) {
    const key = keyFor(date);
    setDrafts((previous) => ({ ...previous, [key]: { ...valueFor(date), ...(previous[key] || {}), ...patch } }));
  }
  async function persistDay(date: string, publish = false) {
    if (!location || !date.startsWith(month)) return;
    const value = valueFor(date); const saved = menuDays.find((d) => d.daycare === location.id && dateOnly(d.service_date) === date);
    const data = { menu_item: catalog.find((item) => item.name === value.menu)?.id || '', daycare: location.id, daycare_name: location.name, public_slug: location.public_slug, service_date: `${date} 00:00:00.000Z`, menu: value.menu || '', note: value.note || '', closed: Boolean(value.closed), published: publish || Boolean(value.published) };
    const record = saved ? await pb.collection('menu_days').update<MenuDay>(saved.id, data) : await pb.collection('menu_days').create<MenuDay>(data);
    setDrafts((previous) => { const next = { ...previous }; delete next[keyFor(date)]; return next; });
    return record;
  }
  async function saveDays(days: string[], publish = false) {
    if (!location || savingRef.current) return;
    savingRef.current = true; setSaving(true); setSaveNotice(''); error('');
    const pending = days.filter(date => {
      const saved = menuDays.find(day => day.daycare === location.id && dateOnly(day.service_date) === date);
      return !saved || Boolean(drafts[keyFor(date)]) || (publish && !saved.published);
    });
    const completed: MenuDay[] = [];
    let currentDate = '';
    try {
      for (const date of pending) {
        currentDate = date;
        const record = await persistDay(date, publish);
        if (record) completed.push(record);
      }
      setSaveNotice(pending.length
        ? `${publish ? 'Published' : 'Saved'} ${pending.length} days for ${location.name}, ${monthLabel(month)}. ${days.length - pending.length} already up to date.`
        : `All ${days.length} days are already ${publish ? 'public' : 'saved'}.`);
    } catch (err) {
      const status = typeof err === 'object' && err && 'status' in err ? Number(err.status) : 0;
      error(`Saved ${completed.length} of ${pending.length} pending days. Failed on ${invoiceDate(currentDate)}${status ? ` (HTTP ${status})` : ''}. Retry will preserve successful saves. ${message(err)}`);
    } finally {
      if (completed.length) onMenusSaved(completed);
      savingRef.current = false; setSaving(false);
    }
  }
  async function saveDay(date: string) { await saveDays([date]); }
  async function copyMonth() {
    const target = daycares.find((school) => school.id === copyTarget);
    if (!location || !target || target.id === location.id || copying) return;
    const source = menuDays.filter((day) => day.daycare === location.id && dateOnly(day.service_date).startsWith(month));
    const replaced = menuDays.filter((day) => day.daycare === target.id && source.some((row) => dateOnly(row.service_date) === dateOnly(day.service_date))).length;
    if (!window.confirm(`Copy ${source.length} saved days from ${location.name} to ${target.name} for ${monthLabel(month)}? This replaces ${replaced} existing days and saves all copied days as unpublished drafts. Unsaved edits are excluded. TLE Friday closures follow its count settings.`)) return;
    setCopying(true); setCopyNotice('');
    try {
      const result = await pb.send('/api/clone-menu', { method: 'POST', body: { source: location.id, target: target.id, month } });
      setDrafts((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(`${target.id}:${month}`))));
      await onRefreshMenus(); setCopyNotice(`Copied ${result.copied} days to ${target.name} as unpublished drafts.`);
    } catch (err) { error(message(err)); } finally { setCopying(false); }
  }
  function exportHtml() {
    return menuExportHtml(location?.name || '', month, (date) => valueFor(date));
  }
  function exportWord() {
    if (location) download(menuExportDocx(location.name, month, (date) => valueFor(date)), menuFilename(location.name, month));
  }
  return <section className="page-stack"><PageTitle title="Monthly Menus" subtitle="Choose a school, review the suggested menu, make changes, and publish days for parents." />
    <fieldset className="page-stack" disabled={saving || copying} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
    <div className="toolbar"><div className="week-control"><label className="month-picker">Month<select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((value) => <option key={value} value={value}>{monthLabel(value)}</option>)}</select></label>{!current && <label>School<select value={locationId} onChange={(e) => setLocationId(e.target.value)}>{selectedLocations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}</div><div className="button-row"><button className="primary" disabled={!location || saving} onClick={() => void saveDays(dates.filter((date) => date.startsWith(month)))}>{saving ? 'Saving…' : 'Save All'}</button><button className="primary" disabled={!location || saving} onClick={() => void saveDays(dates.filter(date => date.startsWith(month)), true)}>Make All Public</button><button className="primary" disabled={!location} onClick={() => printMenuHtml(exportHtml())}>Print / Save PDF</button><button className="outline" onClick={exportWord} disabled={!location}>Download Word</button></div></div>
    {saveNotice && <p role="status">{saveNotice}</p>}
    <CollapsiblePanel as="div" title="Copy Monthly Menu" className="panel toolbar"><label>Copy saved month to<select value={copyTarget} disabled={copying} onChange={(event) => setCopyTarget(event.target.value)}><option value="">Choose another school</option>{daycares.filter((school) => school.id !== location?.id).map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><button className="outline" disabled={copying || !location || !copyTarget || copyTarget === location.id || !menuDays.some((day) => day.daycare === location.id && dateOnly(day.service_date).startsWith(month))} onClick={() => void copyMonth()}>{copying ? 'Copying…' : 'Copy Month'}</button><p className="muted small">Saved selections and notes only. Copies are unpublished drafts; existing matching dates are replaced after confirmation.</p>{copyNotice && <p role="status">{copyNotice}</p>}</CollapsiblePanel>
    {location && <CollapsiblePanel as="div" title="Monthly Menu" className="panel calendar-panel"><div className="calendar-title"><div><div className="eyebrow">{location.name.toUpperCase()}</div><h2>{monthLabel(month)}</h2></div><a href={`${schoolMenuUrl(location.public_slug)}&month=${encodeURIComponent(month)}`} target="_blank" rel="noreferrer">Open Public Menu ↗</a></div>
      <p className="rotation-note">Next month is prefilled from the weekday rotation as unpublished suggestions. Review and use Save All or save individual days; staffing changes and holidays can be edited before publishing. Make All Public saves and publishes every weekday in the selected month, including your current edits.</p>
      <div className="calendar-grid"><div className="calendar-head">Monday</div><div className="calendar-head">Tuesday</div><div className="calendar-head">Wednesday</div><div className="calendar-head">Thursday</div><div className="calendar-head">Friday</div>
        {dates.map((date) => { if (!date.startsWith(month)) return <div className="calendar-day outside-month" key={date}><div className="date-label">{shortDate(date)} <span>{dayName(date).slice(0, 3)}</span></div><span className="muted small">Outside this month</span></div>; const v = valueFor(date); const saved = menuDays.some((d) => d.daycare === location.id && dateOnly(d.service_date) === date); const isStandard = menuItems.includes(v.menu || ''); const selectedMenu = isStandard ? v.menu as string : customValue; return <div className={`calendar-day ${v.closed ? 'day-closed' : ''}`} key={date}><div className="date-label">{shortDate(date)} <span>{dayName(date).slice(0, 3)}</span></div>
          {!saved && month === futureMonth && <span className="draft-label">Suggested · not published</span>}
          <select aria-label={`Menu for ${invoiceDate(date)}`} value={selectedMenu} disabled={Boolean(v.closed)} onChange={(e) => { const nextValue = e.target.value; updateDraft(date, { menu: nextValue === customValue ? (isStandard ? '' : v.menu || '') : nextValue }); }}>
            {menuItems.filter(item => !(dayName(date) === 'Friday' && location.public_slug === 'tle-englewood-cliffs' && /pizza/i.test(item))).map((item) => <option key={item} value={item}>{item.replace('\n', ' — ')}</option>)}<option value={customValue}>Custom menu…</option>
          </select>
          {!isStandard && <textarea aria-label={`Custom menu for ${invoiceDate(date)}`} value={v.menu || ''} placeholder="Enter a custom menu" disabled={Boolean(v.closed)} onChange={(e) => updateDraft(date, { menu: e.target.value })} />}
          <input className="day-note" aria-label={`Note for ${invoiceDate(date)}`} value={v.note || ''} placeholder="Optional note" onChange={(e) => updateDraft(date, { note: e.target.value })} />
          <label className="compact-check"><input type="checkbox" checked={Boolean(v.closed)} onChange={(e) => updateDraft(date, { closed: e.target.checked, published: e.target.checked ? true : Boolean(v.published) })} /> Day off</label>
          <div className="day-controls"><label className="compact-check"><input type="checkbox" checked={Boolean(v.published)} disabled={!saved && month === futureMonth} onChange={(e) => updateDraft(date, { published: e.target.checked })} /> Public</label></div><button className="save-day" onClick={() => saveDay(date)}>{saved ? 'Save Day' : 'Save Draft'}</button></div>; })}
      </div><p className="muted small">Public menu: <code>{schoolMenuUrl(location.public_slug)}</code></p>
    </CollapsiblePanel>}
    </fieldset>
  </section>;
}

function MenuItemsPage({ items, onRefresh, error }: { items: MenuItem[]; onRefresh: () => Promise<void>; error: (s: string) => void }) {
  const [name, setName] = useState('');
  async function save(id: string, values: Partial<MenuItem>) {
    try { await pb.collection('menu_items').update(id, values); await onRefresh(); } catch (e) { error(message(e)); }
  }
  return <section className="menu-items-page page-stack"><PageTitle title="Menu Items" subtitle="Shared choices for all schools. Changing an item leaves already saved menus unchanged." />
    <CollapsiblePanel as="form" title="Add Menu Item" className="panel inline-form menu-item-add" onSubmit={async (e) => { e.preventDefault(); try { await pb.collection('menu_items').create({ name: name.trim(), active: true }); setName(''); await onRefresh(); } catch (err) { error(message(err)); } }}>
      <label>New menu item<textarea value={name} onChange={(e) => setName(e.target.value)} required maxLength={500} placeholder="Main dish and sides" /></label><button className="primary" disabled={!name.trim()}>Add item</button>
    </CollapsiblePanel>
    <CollapsiblePanel as="div" title="Menu Items" className="panel">{items.map((item) => <div className="list-row menu-item-row" key={`${item.id}:${item.name}`}><textarea aria-label="Menu item name" defaultValue={item.name} maxLength={500} onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== item.name) void save(item.id, { name: e.target.value.trim() }); }} /><button className="outline" onClick={() => void save(item.id, { active: !item.active })}>{item.active ? 'Archive' : 'Restore'}</button><button className="quiet danger-text" onClick={async () => { if (!window.confirm('Delete this menu item? Saved daily menus keep their existing text.')) return; try { await pb.collection('menu_items').delete(item.id); await onRefresh(); } catch (err) { error(message(err)); } }}>Delete</button></div>)}</CollapsiblePanel>
  </section>;
}

function SchoolAdminsPage({ daycares, error }: { daycares: Daycare[]; error: (s: string) => void }) {
  const [accounts, setAccounts] = useState<User[]>([]);
  const [editing, setEditing] = useState<User | null>(null);
  const [name, setName] = useState(''); const [email, setEmail] = useState('');
  const [schoolId, setSchoolId] = useState(daycares[0]?.id || ''); const [password, setPassword] = useState('');
  const [active, setActive] = useState(true); const [saving, setSaving] = useState(false); const [notice, setNotice] = useState('');
  async function refresh() {
    try { setAccounts(await pb.collection('users').getFullList<User>({ filter: 'role = "daycare_admin"', sort: 'display_name', requestKey: null })); } catch (e) { error(message(e)); }
  }
  useEffect(() => { void refresh(); }, []);
  const school = daycares.find((d) => d.id === schoolId);
  function reset() { setEditing(null); setName(''); setEmail(''); setPassword(''); setActive(true); }
  function edit(account: User) { setEditing(account); setName(account.display_name || ''); setEmail(account.email); setSchoolId(account.daycare); setActive(Boolean(account.active)); setPassword(''); setNotice(''); }
  async function save(e: FormEvent) {
    e.preventDefault(); setSaving(true); setNotice('');
    try {
      await pb.send('/api/daycare-admins', { method: 'POST', body: { ...(editing ? {id: editing.id} : {}), display_name: name.trim(), email: email.trim(), password, daycare: schoolId, active } });
      reset(); await refresh(); setNotice(editing ? 'School admin updated.' : 'School admin created.');
    } catch (err) { error(message(err)); } finally { setSaving(false); }
  }
  return <section className="page-stack"><PageTitle title="School Admins" subtitle="Create school staff accounts, assign their school, update their details, and manage access." />
    {notice && <div className="notice">{notice}</div>}
    <CollapsiblePanel as="form" title="School Admin Account" className="panel staff-admin-form" onSubmit={save}><h2>{editing ? 'Edit School Admin' : 'Create School Admin'}</h2><div className="staff-admin-fields">
      <label>Name<input required value={name} onChange={(e) => setName(e.target.value)} /></label><label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>School<select value={schoolId} required onChange={(e) => setSchoolId(e.target.value)}><option value="">Choose school</option>{daycares.map((d) => <option key={d.id} value={d.id}>{d.name}{!d.operations_enabled ? ' (operations off)' : ''}</option>)}</select></label>
      <label>{editing ? 'New password (optional)' : 'Temporary password'}<input type="password" autoComplete="new-password" required={!editing} minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
    </div>{editing && <label className="checkline"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Account active</label>}
    {!school?.operations_enabled && <p className="muted small">Roster tools are off. Staff can still view the school menu.</p>}
    <div className="form-actions"><button className="primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save Account' : 'Create Account'}</button>{editing && <button type="button" className="outline" onClick={reset}>Cancel</button>}</div></CollapsiblePanel>
    <CollapsiblePanel as="div" title="School Admin Accounts" className="panel table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>School</th><th>Access</th><th>Actions</th></tr></thead><tbody>{accounts.map((account) => {
      const location = daycares.find((d) => d.id === account.daycare);
      return <tr key={account.id}><td>{account.display_name}</td><td>{account.email}</td><td>{location?.name || 'Unassigned'}</td><td>{account.active ? 'Active' : 'Disabled'}</td><td><div className="row-actions"><button className="outline" onClick={() => edit(account)}>Edit</button><button className="quiet" onClick={async () => { try { await pb.collection('users').update(account.id, { active: !account.active }); await refresh(); } catch (e) { error(message(e)); } }}>{account.active ? 'Deactivate' : 'Activate'}</button><button className="quiet danger-text" onClick={async () => { if (!window.confirm(`Delete school admin ${account.display_name || account.email}?`)) return; try { await pb.collection('users').delete(account.id); if (editing?.id === account.id) reset(); await refresh(); } catch (e) { error(message(e)); } }}>Delete</button></div></td></tr>;
    })}{!accounts.length && <tr><td colSpan={5} className="empty-cell">No school admin accounts yet.</td></tr>}</tbody></table></CollapsiblePanel>
  </section>;
}

function LocationsPage({ daycares, onCreate, onAddAdmin, onSave, onRefresh }: { daycares: Daycare[]; onCreate: () => void; onAddAdmin: (d: Daycare) => void; onSave: (v: Partial<Daycare>) => Promise<void>; onRefresh: () => Promise<void> }) {
  const [selected, setSelected] = useState(daycares[0]?.id || ''); useEffect(() => { if (!daycares.some((d) => d.id === selected)) setSelected(daycares[0]?.id || ''); }, [daycares]);
  const daycare = daycares.find((d) => d.id === selected);
  return <section className="page-stack"><PageTitle title="School Settings" subtitle="CLC-wide settings and account setup for each school." /><div className="toolbar"><select value={selected} onChange={(e) => setSelected(e.target.value)}>{daycares.map((d) => <option value={d.id} key={d.id}>{d.name}</option>)}</select><button className="primary" onClick={onCreate}>Add School</button></div>
    {daycare && <CollapsiblePanel as="div" title="Section" className="panel settings-panel"><div className="section-heading"><div><h2>{daycare.name}</h2><span className="muted">Public menu: {schoolSubdomainBySlug[daycare.public_slug] || daycare.public_slug}.cliffslunchclub.com</span></div><button className="outline" onClick={() => onAddAdmin(daycare)}>Create School Admin</button></div>
      <label className="checkline"><input type="checkbox" checked={Boolean(daycare.operations_enabled)} onChange={(e) => void onSave({ id: daycare.id, operations_enabled: e.target.checked })} /> Allow school staff to use roster and weekly counts</label>
      <label className="checkline"><input type="checkbox" checked={daycare.allow_substitutions} onChange={(e) => void onSave({ id: daycare.id, allow_substitutions: e.target.checked })} /> Allow substitutions for this daycare</label>
      <PublicSubstitutionVisibility key={`public-subs:${daycare.id}`} school={daycare} onRefresh={onRefresh} />
      <label className="checkline"><input type="checkbox" checked={daycare.sizes_enabled} onChange={(e) => void onSave({ id: daycare.id, sizes_enabled: e.target.checked })} /> Track Small and Large meal counts</label>
      <SubstitutionLegendEditor key={daycare.id} daycare={daycare} onRefresh={onRefresh} />
      <button className="quiet" onClick={() => void onRefresh()}>Refresh location data</button>
    </CollapsiblePanel>}
  </section>;
}

function PublicMenu({ slug, embedded = false }: { slug: string; embedded?: boolean }) {
  const [rows, setRows] = useState<MenuDay[]>([]); const [title, setTitle] = useState(schoolNameBySlug[slug] || 'Cliffs Lunch Club'); const [error, setError] = useState('');
  const [requestedMonth, setRequestedMonth] = useState(''); const [now, setNow] = useState(new Date()); const [loading, setLoading] = useState(true);
  const months = publishedMenuMonths(rows, now);
  const month = months.includes(requestedMonth) ? requestedMonth : months[0] || localMonth();
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    let mounted = true; setLoading(true); setError('');
    void pb.collection('menu_days').getFullList<MenuDay>({ filter: pb.filter('public_slug = {:slug} && published = true', { slug }), sort: 'service_date', requestKey: null })
      .then((records) => { if (mounted) { setRows(records); setTitle(records.find((r) => r.public_slug === slug)?.daycare_name || schoolNameBySlug[slug] || 'Cliffs Lunch Club'); } })
      .catch((e) => { if (mounted) setError(message(e)); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [slug]);
  const pdf = useMemo(() => menuPdf(title, month, (date) => rows.find((row) => dateOnly(row.service_date) === date) || { menu: 'Menu will be posted soon' }), [title, month, rows]);
  const [publicSubs, setPublicSubs] = useState(false);
  const [view, setView] = useState<'menu' | 'substitutions'>('menu');
  const [subOptions, setSubOptions] = useState<Record<string, string> | null>(null);
  const [subNames, setSubNames] = useState<Record<string, string>>({});
  const [subError, setSubError] = useState(false);
  useEffect(() => {
    let active = true; setPublicSubs(false); setView('menu'); setSubOptions(null); setSubNames({}); setSubError(false);
    void pb.send<Row[]>('/api/public-schools', {method: 'GET', requestKey: null}).then(schools => {
      if (!active) return;
      const school = schools.find(s => s.public_slug === slug);
      setPublicSubs(Boolean(school?.public_substitutions_enabled));
      if (!school?.substitution_options) { setSubError(true); return; }
      setSubOptions(school.substitution_options); setSubNames(school.sub_option_names || {});
    }).catch(() => { if (active) setSubError(true); });
    return () => { active = false; };
  }, [slug]);
  return <main className={embedded ? 'school-menu-page page-stack' : 'public-page'}>{!embedded && <a className="back-link" href="/">← Back to home</a>}
    {embedded ? <PageTitle title={title} subtitle={view === 'substitutions' && publicSubs ? 'Current Substitutions' : `${monthLabel(month)} Lunch Menu`} /> : <header className="public-header"><div><div className="eyebrow">CLIFFS LUNCH CLUB</div><h1>{title}</h1><p>{view === 'substitutions' && publicSubs ? 'Current Substitutions' : `${monthLabel(month)} Lunch Menu`}</p></div></header>}
    {publicSubs && <nav className="public-page-tabs" aria-label="School public pages"><button type="button" className={`tab${view === 'menu' ? ' active' : ''}`} aria-pressed={view === 'menu'} onClick={() => setView('menu')}>Monthly Menu</button><button type="button" className={`tab${view === 'substitutions' ? ' active' : ''}`} aria-pressed={view === 'substitutions'} onClick={() => setView('substitutions')}>Current Substitutions</button></nav>}
    {view === 'substitutions' && publicSubs ? <PublicSubstitutions key={slug} slug={slug} onUnavailable={() => { setPublicSubs(false); setView('menu'); }} /> : <>
    <div className="public-toolbar"><label>Month<select value={months.length ? month : ''} disabled={loading || !months.length} onChange={event => setRequestedMonth(event.target.value)}>{!months.length && <option value="">No published months</option>}{months.map(value => <option key={value} value={value}>{monthLabel(value)}</option>)}</select></label>
      <button className="outline" disabled={loading || !months.length} onClick={() => printMenuHtml(publicMenuHtml(title, month, rows))}>Print / Save PDF</button>
      <button className="outline" disabled={loading || !months.length} onClick={() => download(pdf, `${title}-${month}-menu.pdf`)}>Download PDF</button>
      <button className="primary" disabled={loading || !months.length} onClick={() => exportPublicWord(title, month, rows)}>Download Word</button></div>
    {error ? <div className="notice error">Menu not available.</div> : loading ? <p className="muted">Loading menu…</p> : !months.length ? <div className="panel empty-state"><p>The menu will appear once the full month is published.</p></div> : <section className="web-menu" aria-label={`${monthLabel(month)} lunch menu`}>
      <div className="web-menu-weekdays" aria-hidden="true">{weekdays.map(day => <b key={day}>{day}</b>)}</div>
      <div className="web-menu-days">{monthDates(month).map(date => {
        const inside = date.startsWith(month), meal = rows.find(row => dateOnly(row.service_date) === date);
        return <article key={date} className={`web-menu-day${!inside ? ' outside-month' : meal?.closed ? ' no-service' : ''}`}>
          <div className="web-menu-date"><span className="web-menu-mobile-day">{dayName(date)} · </span>{invoiceDate(date)}</div>
          {inside && <div className="web-menu-meal">{meal?.closed ? <strong>No Lunch Service</strong> : meal?.menu || 'Menu will be posted soon'}{meal?.note && <p className="web-menu-note">{meal.note}</p>}</div>}
        </article>;
      })}</div><p className="web-menu-footer">Menus are subject to change.</p></section>}
    {slug === 'lightbridge-bergenfield' && <section className="panel substitution-notice"><h2>Lunch Substitutions</h2>
      <p>To request a lunch substitution, send <strong>one email to both substitutions@cliffslunchclub.com and your school administrator</strong>. Put both email addresses in the <strong>To</strong> field so everyone receives the same request.</p>
      <p>Include your child’s name, classroom, recurring weekday(s), and requested substitution from the options below. Please include any food allergies or dietary needs.</p>
      <p><strong>Substitutions must repeat on the same weekday(s) each week—for example, every Tuesday. We’re unable to accommodate date-specific substitution requests.</strong></p>
      <p>We understand that every child has individual needs. A consistent weekly schedule helps our team prepare hundreds of lunches accurately each day and reduces the risk of mistakes. Thank you for your understanding.</p>
      {subOptions ? <dl className="public-sub-options">{Object.keys(subOptions).map(code => <div key={code}><dt>{substitutionName({ sub_option_names: subNames }, code)}</dt><dd>{subOptions[code] || 'Please confirm this option with your school administrator'}</dd></div>)}</dl> : <p className="muted">{subError ? 'Please contact your school administrator for the current substitution options.' : 'Loading substitution options…'}</p>}
    </section>}
    </>}
  </main>;
}

function publicMenuHtml(title: string, month: string, rows: MenuDay[]) {
  return menuExportHtml(title, month, (date) => rows.find((row) => dateOnly(row.service_date) === date) || { menu: 'Menu will be posted soon' });
}
function exportPublicWord(title: string, month: string, rows: MenuDay[]) {
  download(menuExportDocx(title, month, (date) => rows.find((row) => dateOnly(row.service_date) === date) || { menu: 'Menu will be posted soon' }), menuFilename(title, month));
}

function shortDate(value: string) { return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(`${value}T12:00:00`)); }
function monthLabel(value: string) { const [y, m] = value.split('-').map(Number); return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1)); }
function titleCase(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function message(e: unknown) { return invoiceDatesInText(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); }
function download(blob: Blob, filename: string) { const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href); }
function Empty({ title, text, collapsible = false }: { title: string; text: string; collapsible?: boolean }) { return collapsible ? <CollapsiblePanel defaultExpanded={false} className="panel empty-state"><h2>{title}</h2><p>{text}</p></CollapsiblePanel> : <div className="panel empty-state"><h2>{title}</h2><p>{text}</p></div>; }

export default App;
