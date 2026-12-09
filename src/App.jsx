import React, { useEffect, useState } from 'react';
import { useStore, S, notify, loadProject, loadConfig, setUser, ROLES, api, isAdmin } from './lib/store.js';
import { useRoute, go } from './lib/router.js';
import { Icon, cx, Select } from './components/ui.jsx';
import ModalHost from './components/Modal.jsx';
import Toasts from './components/Toasts.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Lands from './pages/Lands.jsx';
import LandWizard from './pages/LandWizard.jsx';
import ImportPdf from './pages/ImportPdf.jsx';
import Planner from './pages/Planner.jsx';
import Workspace from './components/Workspace.jsx';
import MapPage from './pages/MapPage.jsx';
import Plots from './pages/Plots.jsx';
import Crm from './pages/Crm.jsx';
import Visits from './pages/Visits.jsx';
import Reports from './pages/Reports.jsx';
import Admin from './pages/Admin.jsx';
import PublicView from './pages/PublicView.jsx';

const NAV = [['dashboard', 'Dashboard', 'chart', Dashboard], ['lands', 'Lands', 'home', Lands], ['planner', 'Land & Planner', 'layers', Planner], ['workspace', 'Plan Workspace', 'grid', Workspace], ['map', 'Map view', 'globe', MapPage], ['plots', 'Plots', 'tag', Plots], ['crm', 'Sales CRM', 'users', Crm], ['visits', 'Site Visits', 'cal', Visits], ['reports', 'Reports', 'file', Reports], ['admin', 'Admin', 'shield', Admin]];

// which sidebar pages each role may open
const ALL = NAV.map((n) => n[0]);
const ACCESS = {
  'Super Admin': ALL, Admin: ALL,
  'Sales Manager': ['dashboard', 'lands', 'workspace', 'map', 'plots', 'crm', 'visits', 'reports'],
  'Sales Executive': ['dashboard', 'lands', 'workspace', 'map', 'plots', 'crm', 'visits'],
  Viewer: ['dashboard', 'lands', 'workspace', 'map', 'plots'],
};
const allowed = (role) => ACCESS[role] || ACCESS.Viewer;

export default function App() {
  const m = location.pathname.match(/^\/project\/([^/]+)/);
  if (m) return <PublicView slug={m[1]} />;
  return <Shell />;
}

function Shell() {
  useStore(); const r = useRoute(), [open, setOpen] = useState(false), [err, setErr] = useState('');
  useEffect(() => { Promise.all([loadProject(localStorage.getItem('pid')), loadConfig()]).then(() => { S.ready = true; notify(); if (!location.hash) go('dashboard'); }).catch((e) => setErr(e.message)); }, []);
  useEffect(() => setOpen(false), [r]);
  const okPages = allowed(S.user?.role), key0 = r.split('/')[0], denied = S.ready && !!S.project && (!okPages.includes(key0 === '' ? 'dashboard' : key0) || ((r === 'lands/new' || r === 'lands/import') && !isAdmin()));
  useEffect(() => { if (denied) go('dashboard'); }, [denied, r]);
  if (err) return <div className="grid min-h-screen place-items-center text-slate-500">Could not reach the server ({err}). Make sure <code className="mx-1">node server.js</code> is running.</div>;
  if (!S.ready || !S.project) return <div className="grid min-h-screen place-items-center text-slate-400">Loading…</div>;
  const key = r.split('/')[0], item = NAV.find((n) => n[0] === key), Page = denied ? Dashboard : r === 'lands/new' ? LandWizard : r === 'lands/import' ? ImportPdf : item ? item[3] : Dashboard, active = r === 'lands/new' || r === 'lands/import' ? 'lands' : item ? key : 'dashboard';
  const full = active === 'workspace';
  return (
    <div className="flex min-h-screen bg-paper text-slate-800">
      <aside className={cx('fixed inset-y-0 left-0 z-50 flex w-48 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0', open ? 'translate-x-0 shadow-2xl' : '-translate-x-full')}>
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand-600 to-brand-800 text-gold-400 shadow"><Icon n="map" s={16} /></span><div><div className="font-display text-base font-semibold leading-tight text-slate-900">PlotWise</div><div className="text-[10px] text-slate-400">Land plotting & sales</div></div></div>
        <nav className="flex-1 space-y-px overflow-auto p-1.5">{NAV.filter((n) => okPages.includes(n[0])).map(([k, l, ic]) => <button key={k} onClick={() => go(k)} className={cx('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition', active === k ? 'bg-brand-50 text-brand-800 shadow-[inset_3px_0_0_0] shadow-brand-600' : 'text-slate-600 hover:bg-slate-50')}><Icon n={ic} s={16} />{l}</button>)}</nav>
        <div className="border-t border-slate-100 px-3 py-2 text-[10px] text-slate-400"><a className="break-all text-brand-700" target="_blank" rel="noreferrer" href={`/project/${S.project.slug}`}>Public page ↗</a></div>
      </aside>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/90 px-3 py-2.5 backdrop-blur sm:px-5">
          <button className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 lg:hidden" onClick={() => setOpen(true)}><Icon n="menu" s={18} /></button>
          <Select className="max-w-[240px] font-semibold" value={S.project.id} onChange={async (e) => { await loadProject(e.target.value); }}>{S.projects.filter((p) => p.status !== 'archived').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          <div className="ml-auto flex items-center gap-2"><span className="hidden whitespace-nowrap text-xs text-slate-400 sm:inline">Signed in as</span>
            <Select className="w-44" value={S.user.id} onChange={(e) => setUser(e.target.value)}>{S.users.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role}</option>)}</Select></div>
        </header>
        <main className={cx('min-w-0 flex-1', full ? 'p-0' : 'p-2.5 sm:p-3.5')}><div className={full ? 'h-[calc(100vh-3.6rem)]' : 'mx-auto max-w-[1500px]'}><Page key={S.project.id + r} /></div></main>
      </div>
      <ModalHost /><Toasts />
    </div>
  );
}
