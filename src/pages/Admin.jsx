import React, { useEffect, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, modal, confirmBox, isAdmin, loadProject, loadConfig, notify, emit, ROLES } from '../lib/store.js';
import { Card, Button, Icon, Tabs, Chip, Empty, Avatar, DTable, TD, rowCls, IconBtn, cx } from '../components/ui.jsx';
import { aiOn } from '../lib/aiContext.js';
import { go } from '../lib/router.js';

let ATAB = 'projects';
export default function Admin() {
  useStore(); const [tab, setTab] = useState(ATAB); const set = (t) => { ATAB = t; setTab(t); };
  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5"><div className="flex items-baseline gap-2"><h1 className="font-display text-lg font-bold leading-tight text-slate-900">Admin</h1><span className="text-[11px] text-slate-400">Projects, users & roles, audit trail and settings</span></div><span className="flex-1" /><Tabs value={tab} onChange={set} items={[['projects', 'Projects'], ['users', 'Users & roles'], ['audit', 'Audit log'], ['settings', 'Settings']]} /></div>
      {!isAdmin() && tab !== 'audit' ? <Card><Empty>Admin access required. Switch the user (top right) to “Admin”.</Empty></Card> : tab === 'projects' ? <Projects /> : tab === 'users' ? <Users /> : tab === 'audit' ? <Audit /> : <Settings />}
    </div>
  );
}
const PSTAT = { active: 'bg-emerald-50 text-emerald-700 ring-emerald-200', archived: 'bg-slate-100 text-slate-500 ring-slate-200' };
function Projects() {
  const [all, setAll] = useState([]), load = () => api.get('/projects').then(setAll); useEffect(() => { load(); }, []);
  const act = async (fn) => { await fn(); await load(); notify(); };
  const nAct = all.filter((p) => p.status !== 'archived').length;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{all.length} project{all.length === 1 ? "" : "s"}</span><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">{nAct} active</span>{all.length - nAct > 0 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">{all.length - nAct} archived</span>}
        <span className="flex-1" />
        <button className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50" title="Recreate the demo project — all changes are lost" onClick={() => confirmBox('Reset demo data', 'All changes are lost and the demo project is recreated.', 'Reset', async () => { await api.post('/reset-demo'); localStorage.removeItem('pid'); await loadProject(); emit('layout'); go('dashboard'); toast('Demo data restored'); })}><Icon n="reset" s={13} />Reset to demo data</button>
        <Button v="gold" size="sm" className="!h-8" onClick={() => go('lands/new')}><Icon n="plus" s={13} />Add land (on map)</Button>
      </div>
      <DTable cols={['Project', 'Location', { t: 'Area (sq ft)', num: true }, 'Status', 'Public link', { t: 'Actions', num: true }]} min={860}>
        {all.map((p, i) => <tr key={p.id} className={rowCls(i)}>
          <td className={TD + 'whitespace-nowrap'}><span className="font-semibold text-slate-800">{p.name}</span>{p.id === S.project.id && <span className="ml-2 rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 ring-1 ring-inset ring-brand-200">CURRENT</span>}</td>
          <td className={TD + 'max-w-[240px] truncate text-slate-500'}>{p.location?.address || <span className="text-slate-300">—</span>}</td>
          <td className={TD + 'text-right tabular-nums text-slate-700'}>{num(p.totalArea)}</td>
          <td className={TD}><span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset', PSTAT[p.status] || PSTAT.active)}>{p.status}</span></td>
          <td className={TD + 'max-w-[220px] truncate'}><a className="text-brand-700 hover:underline" target="_blank" rel="noreferrer" href={`/project/${p.slug}`} title={`/project/${p.slug}`}>↗ {p.slug}</a></td>
          <td className={TD + 'whitespace-nowrap text-right'}><span className="inline-flex items-center gap-0.5">
            <Button size="sm" className="!px-2 !py-0.5 !text-[11px]" onClick={async () => { await loadProject(p.id); emit('layout'); go('workspace'); toast('Opened ' + S.project.name); }}>Open</Button>
            <IconBtn n="edit" title="Edit" onClick={() => modal({ title: 'Edit project', fields: [{ name: 'name', label: 'Name', value: p.name, full: true }, { name: 'address', label: 'Address', value: p.location?.address, full: true }, { name: 'owner', label: 'Owner', value: p.owner, full: true }], onOk: async (v) => { await api.patch('/projects/' + p.id, { name: v.name, owner: v.owner, location: { ...p.location, address: v.address } }); await loadProject(S.project.id); await load(); } })} />
            <IconBtn n="copy" title="Duplicate" onClick={() => act(async () => { await api.post(`/projects/${p.id}/duplicate`); await loadProject(S.project.id); toast('Project duplicated'); })} />
            <IconBtn n={p.status === 'archived' ? 'reset' : 'down'} title={p.status === 'archived' ? 'Restore' : 'Archive'} onClick={() => act(async () => { await api.patch('/projects/' + p.id, { status: p.status === 'archived' ? 'active' : 'archived' }); await loadProject(S.project.id); })} />
            <IconBtn n="trash" danger title="Delete" onClick={() => confirmBox('Delete project', `Delete <b>${p.name}</b> with all plots, leads and payments? Consider archiving instead.`, 'Delete forever', async () => { await api.del('/projects/' + p.id); await loadProject(p.id === S.project.id ? null : S.project.id); emit('layout'); await load(); })} /></span></td></tr>)}
      </DTable>
    </div>
  );
}
const RC = { 'Super Admin': 'bg-violet-50 text-violet-700 ring-violet-200', Admin: 'bg-indigo-50 text-indigo-700 ring-indigo-200', 'Sales Manager': 'bg-sky-50 text-sky-700 ring-sky-200', 'Sales Executive': 'bg-teal-50 text-teal-700 ring-teal-200', Viewer: 'bg-slate-100 text-slate-600 ring-slate-200' };
function Users() {
  const um = (u) => modal({ title: u ? 'Edit user' : 'Add user', fields: [{ name: 'name', label: 'Name', value: u?.name, full: true, req: true }, { name: 'email', label: 'Email', value: u?.email, full: true }, { name: 'role', label: 'Role', type: 'select', options: ROLES, value: u?.role || 'Viewer' }], onOk: async (v) => { if (u) Object.assign(u, await api.patch('/users/' + u.id, v)); else S.users.push(await api.post('/users', v)); notify(); } });
  return (
    <div className="grid items-start gap-2.5" style={{ gridTemplateColumns: 'minmax(0,7fr) minmax(0,5fr)' }}>
      <div className="space-y-2.5">
        <div className="flex items-center gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{S.users.length} users</span><span className="flex-1" /><Button v="gold" size="sm" className="!h-8" onClick={() => um(null)}><Icon n="plus" s={13} />Add user</Button></div>
        <DTable cols={['Name', 'Email', 'Role', { t: '', num: true }]} min={460}>{S.users.map((u, i) => <tr key={u.id} className={rowCls(i)}>
          <td className={TD}><span className="flex items-center gap-2"><Avatar name={u.name} size={22} /><span className="font-semibold text-slate-800">{u.name}</span>{u.id === S.user.id && <span className="rounded-full bg-brand-50 px-1.5 text-[10px] font-bold text-brand-700">YOU</span>}</span></td>
          <td className={TD + 'text-slate-500'}>{u.email}</td>
          <td className={TD}><span className={cx('whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', RC[u.role] || RC.Viewer)}>{u.role}</span></td>
          <td className={TD + 'whitespace-nowrap text-right'}><span className="inline-flex gap-0.5"><IconBtn n="edit" title="Edit" onClick={() => um(u)} />{u.id !== S.user.id && <IconBtn n="trash" danger title="Remove" onClick={async () => { await api.del('/users/' + u.id); S.users = S.users.filter((x) => x.id !== u.id); notify(); }} />}</span></td></tr>)}</DTable>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon n="shield" s={13} /></span><h3 className="font-display text-sm font-semibold text-slate-900">Role permissions</h3></div>
        <div className="space-y-1.5 p-3">{[['Super Admin / Admin', 'Full access', 'Layouts, projects, users — yes · Delete — yes', 'Super Admin'], ['Sales Manager', 'Plots & sales: full', 'Layouts/users — no · Delete leads, visits', 'Sales Manager'], ['Sales Executive', 'Status, booking, payments, leads', 'Layouts/users — no · Delete — no', 'Sales Executive'], ['Viewer', 'Read-only', 'No changes allowed', 'Viewer']].map(([r, a1, a2, k]) => <div key={r} className="rounded-lg border border-slate-100 bg-slate-50/50 px-2.5 py-1.5"><span className={cx('rounded-full px-2 py-0.5 text-[10.5px] font-semibold ring-1 ring-inset', RC[k])}>{r}</span><div className="mt-1 text-[12px] font-medium text-slate-700">{a1}</div><div className="text-[11px] text-slate-400">{a2}</div></div>)}
          <p className="px-0.5 pt-1 text-[11px] text-slate-400">Roles are enforced on the server for every write request. Sidebar pages also follow the role.</p></div>
      </div>
    </div>
  );
}
function Audit() {
  const [rows, setRows] = useState([]); useEffect(() => { api.get('/bootstrap?projectId=' + S.project.id).then((d) => setRows(d.audit)); }, []);
  const [q, setQ] = useState(''), list = rows.filter((a) => !q || JSON.stringify([a.user, a.action, a.label]).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">{list.length} events</span><span className="flex-1" /><div className="relative"><span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300"><Icon n="search" s={13} /></span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter user / action / item…" className="h-8 w-56 rounded-lg border border-slate-200 bg-white pl-7 pr-2 text-xs shadow-sm placeholder:text-slate-300 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" /></div></div>
      <DTable cols={['When', 'User', 'Action', 'Item', 'Changes']} min={820}>{list.map((a, i) => <tr key={i} className={cx(rowCls(i), 'align-top')}>
        <td className={TD + 'whitespace-nowrap text-slate-500'}>{new Date(a.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
        <td className={TD + 'whitespace-nowrap'}><span className="inline-flex items-center gap-1.5"><Avatar name={a.user} size={18} /><span className="font-medium text-slate-700">{a.user}</span><span className="text-[10.5px] text-slate-400">{a.role}</span></span></td>
        <td className={TD}><span className="whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{a.action}</span></td>
        <td className={TD + 'font-semibold text-slate-700'}>{a.label}</td>
        <td className={TD + 'text-[11.5px]'}>{(a.changes || []).length ? <div className="flex flex-wrap gap-x-3 gap-y-0.5">{(a.changes || []).map((c, k) => <span key={k} className="whitespace-nowrap"><span className="text-slate-400">{c.field}:</span> {String(c.old ?? '—')} <span className="text-slate-300">→</span> <b className="text-slate-700">{String(c.new ?? '—')}</b></span>)}</div> : <span className="text-slate-300">—</span>}</td></tr>)}
        {!list.length && <tr><td colSpan={5}><Empty>No activity found</Empty></td></tr>}</DTable>
    </div>
  );
}
const SCard = ({ icon, color, title, sub, children }) => <section className="rounded-xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2"><span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: color + '1f', color }}><Icon n={icon} s={14} /></span><h3 className="font-display text-sm font-semibold text-slate-900">{title}</h3>{sub && <span className="text-[11px] text-slate-400">{sub}</span>}</div><div className="space-y-2 p-3 text-[12.5px] leading-relaxed text-slate-600">{children}</div></section>;
const Li = ({ children }) => <li className="flex gap-1.5"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-300" /><span>{children}</span></li>;
function Settings() {
  return (
    <div className="grid items-start gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))' }}>
      <SCard icon="globe" color="#1c6334" title="Maps" sub="free — no API key or billing">
        <p>Land selection and the Map view use <b>Leaflet</b> with <b>Esri satellite imagery</b> and <b>OpenStreetMap</b> street maps. Place search uses OpenStreetMap Nominatim.</p>
        <ul className="space-y-1 text-[12px] text-slate-500"><Li>Works out of the box; only needs an internet connection.</Li><Li>Fair-use limits apply to the free tile and search servers. For heavy traffic, use your own tile provider.</Li><Li>Satellite detail in some rural areas can be lower than Google's.</Li></ul>
      </SCard>
      <SCard icon="users" color="#c9962b" title="Neighbour information">
        <p>Inside the app, every plot shows the names and professions of the people living around it. On the public link this is <b>off</b> by default.</p>
        <p>Turn it on in <b>Land & Planner → “Neighbours on public link”</b>; customers then see only the first name, last initial and profession.</p>
        <p className="rounded-md bg-amber-50 px-2 py-1 text-[11.5px] text-amber-700">Share personal details only with the buyers' consent.</p>
      </SCard>
      <SCard icon="magic" color="#7c3aed" title="AI assistant">
        <div className="flex items-center gap-2"><span className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset', aiOn() ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-slate-100 text-slate-500 ring-slate-200')}>{aiOn() ? '● Connected' : '○ Not connected'}</span></div>
        <p>{aiOn() ? 'AI planning, “Ask AI” and listing writer are active.' : 'The built-in basic parser is used for planning prompts.'} The AI key is read only from the server's <code className="rounded bg-slate-100 px-1 text-[11px]">.env</code> file (<code className="rounded bg-slate-100 px-1 text-[11px]">AI_API_KEY</code>) and never shown in the app.</p>
      </SCard>
      <SCard icon="shield" color="#2563eb" title="Access & data">
        <ul className="space-y-1 text-[12px] text-slate-500"><Li>Sidebar pages follow the signed-in role; writes are enforced on the server.</Li><Li>Every change is recorded in the <b>Audit log</b>.</Li><Li>Each layout apply keeps the old plan under <b>Layout versions</b>.</Li></ul>
      </SCard>
    </div>
  );
}
