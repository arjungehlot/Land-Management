import React, { useEffect, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, modal, confirmBox, isAdmin, loadProject, loadConfig, notify, emit, ROLES } from '../lib/store.js';
import { Card, PageHead, Button, Icon, Tabs, THead, Field, Input, Chip, Empty } from '../components/ui.jsx';
import { go } from '../lib/router.js';

let ATAB = 'projects';
export default function Admin() {
  useStore(); const [tab, setTab] = useState(ATAB); const set = (t) => { ATAB = t; setTab(t); };
  return (
    <div>
      <PageHead title="Admin" sub="Projects, users & roles, audit trail and settings"><Tabs value={tab} onChange={set} items={[['projects', 'Projects'], ['users', 'Users & roles'], ['audit', 'Audit log'], ['settings', 'Settings']]} /></PageHead>
      {!isAdmin() && tab !== 'audit' ? <Card><Empty>Admin access required. Switch the user (top right) to “Admin”.</Empty></Card> : tab === 'projects' ? <Projects /> : tab === 'users' ? <Users /> : tab === 'audit' ? <Audit /> : <Settings />}
    </div>
  );
}
function Projects() {
  const [all, setAll] = useState([]), load = () => api.get('/projects').then(setAll); useEffect(() => { load(); }, []);
  const act = async (fn) => { await fn(); await load(); notify(); };
  return (
    <div className="space-y-4">
      <div className="flex gap-2"><Button v="gold" onClick={() => go('lands/new')}><Icon n="plus" s={15} />Add land (on map)</Button></div>
      <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[800px] text-sm"><THead cols={['Project', 'Location', { t: 'Area (sq ft)', num: true }, 'Status', 'Public link', '']} /><tbody>
        {all.map((p) => <tr key={p.id} className="border-b border-slate-100"><td className="px-3 py-2.5 font-semibold">{p.name}{p.id === S.project.id && <Chip className="ml-2">current</Chip>}</td><td className="px-3 text-slate-500">{p.location?.address}</td><td className="px-3 text-right">{num(p.totalArea)}</td><td className="px-3">{p.status}</td><td className="px-3"><a className="text-brand-700" target="_blank" rel="noreferrer" href={`/project/${p.slug}`}>/project/{p.slug}</a></td>
          <td className="space-x-1 whitespace-nowrap px-3 text-right"><Button size="sm" onClick={async () => { await loadProject(p.id); emit('layout'); go('workspace'); toast('Opened ' + S.project.name); }}>Open</Button>
            <Button size="sm" onClick={() => modal({ title: 'Edit project', fields: [{ name: 'name', label: 'Name', value: p.name, full: true }, { name: 'address', label: 'Address', value: p.location?.address, full: true }, { name: 'owner', label: 'Owner', value: p.owner, full: true }], onOk: async (v) => { await api.patch('/projects/' + p.id, { name: v.name, owner: v.owner, location: { ...p.location, address: v.address } }); await loadProject(S.project.id); await load(); } })}>Edit</Button>
            <Button size="sm" onClick={() => act(async () => { await api.post(`/projects/${p.id}/duplicate`); await loadProject(S.project.id); toast('Project duplicated'); })}>Duplicate</Button>
            <Button size="sm" onClick={() => act(async () => { await api.patch('/projects/' + p.id, { status: p.status === 'archived' ? 'active' : 'archived' }); await loadProject(S.project.id); })}>{p.status === 'archived' ? 'Restore' : 'Archive'}</Button>
            <Button size="sm" v="danger" onClick={() => confirmBox('Delete project', `Delete <b>${p.name}</b> with all plots, leads and payments? Consider archiving instead.`, 'Delete forever', async () => { await api.del('/projects/' + p.id); await loadProject(p.id === S.project.id ? null : S.project.id); emit('layout'); await load(); })}>Delete</Button></td></tr>)}</tbody></table></div>
      <Card title="Danger zone"><Button v="danger" onClick={() => confirmBox('Reset demo data', 'All changes are lost and the demo project is recreated.', 'Reset', async () => { await api.post('/reset-demo'); localStorage.removeItem('pid'); await loadProject(); emit('layout'); go('dashboard'); toast('Demo data restored'); })}>Reset all data to demo project</Button></Card>
    </div>
  );
}
function Users() {
  const um = (u) => modal({ title: u ? 'Edit user' : 'Add user', fields: [{ name: 'name', label: 'Name', value: u?.name, full: true, req: true }, { name: 'email', label: 'Email', value: u?.email, full: true }, { name: 'role', label: 'Role', type: 'select', options: ROLES, value: u?.role || 'Viewer' }], onOk: async (v) => { if (u) Object.assign(u, await api.patch('/users/' + u.id, v)); else S.users.push(await api.post('/users', v)); notify(); } });
  return (
    <div className="space-y-4">
      <div><Button v="gold" onClick={() => um(null)}><Icon n="plus" s={15} />Add user</Button></div>
      <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full text-sm"><THead cols={['Name', 'Email', 'Role', '']} /><tbody>{S.users.map((u) => <tr key={u.id} className="border-b border-slate-100"><td className="px-3 py-2.5 font-semibold">{u.name}</td><td className="px-3 text-slate-500">{u.email}</td><td className="px-3"><Chip>{u.role}</Chip></td><td className="px-3 text-right"><Button size="sm" onClick={() => um(u)}>Edit</Button>{u.id !== S.user.id && <> <Button size="sm" v="danger" onClick={async () => { await api.del('/users/' + u.id); S.users = S.users.filter((x) => x.id !== u.id); notify(); }}>✕</Button></>}</td></tr>)}</tbody></table></div>
      <Card title="Role permissions"><table className="w-full text-sm"><THead cols={['Role', 'Plots / sales', 'Layouts, projects, users', 'Delete']} /><tbody>{[['Super Admin / Admin', 'Full', 'Yes', 'Yes'], ['Sales Manager', 'Full', 'No', 'Leads, visits'], ['Sales Executive', 'Status, booking, payments, leads', 'No', 'No'], ['Viewer', 'Read-only', 'No', 'No']].map((r) => <tr key={r[0]} className="border-b border-slate-100">{r.map((c, i) => <td key={i} className="px-3 py-2">{c}</td>)}</tr>)}</tbody></table><p className="mt-2 text-xs text-slate-500">Roles are enforced on the server for every write request.</p></Card>
    </div>
  );
}
function Audit() {
  const [rows, setRows] = useState([]); useEffect(() => { api.get('/bootstrap?projectId=' + S.project.id).then((d) => setRows(d.audit)); }, []);
  return <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[800px] text-sm"><THead cols={['When', 'User', 'Action', 'Item', 'Changes']} /><tbody>{rows.map((a, i) => <tr key={i} className="border-b border-slate-100 align-top"><td className="px-3 py-2 text-slate-500">{new Date(a.at).toLocaleString('en-IN')}</td><td className="px-3">{a.user} <small className="text-slate-400">{a.role}</small></td><td className="px-3">{a.action}</td><td className="px-3">{a.label}</td><td className="px-3 text-xs">{(a.changes || []).map((c, k) => <div key={k}><span className="text-slate-400">{c.field}:</span> {String(c.old ?? '—')} → <b>{String(c.new ?? '—')}</b></div>)}</td></tr>)}</tbody></table></div>;
}
function Settings() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Maps" sub="free — no API key or billing needed">
        <p className="text-sm text-slate-600">Land selection and the Map view use <b>Leaflet</b> with <b>Esri satellite imagery</b> and <b>OpenStreetMap</b> street maps. Place search uses OpenStreetMap Nominatim.</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-500"><li>Works out of the box; only needs an internet connection.</li><li>Fair-use limits apply to the free tile and search servers (fine for normal office use). For heavy traffic, use your own tile provider.</li><li>Satellite detail in some rural areas can be lower than Google's.</li></ul>
      </Card>
      <Card title="Neighbour information"><p className="text-sm text-slate-600">Inside the app, every plot shows the names and professions of the people living around it. On the public link, this is <b>off</b> by default. You can turn it on in <b>Land & Planner → Land information → “Show neighbours on public link”</b>; customers then see only the first name, last initial and profession.</p><p className="mt-2 text-xs text-slate-500">Share personal details only with the buyers' consent.</p></Card>
    </div>
  );
}
