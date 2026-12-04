import React from 'react';
import { useStore, S, fdate, api, toast, modal, canEdit, isAdmin, plotById, today, notify } from '../lib/store.js';
import { Button, Icon, PageHead, THead, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

function visitModal(v) {
  const isNew = !v, d = v || { customer: '', plotId: '', date: today(), time: '11:00', salesPerson: S.user.name, status: 'Scheduled', notes: '' };
  modal({ title: isNew ? 'Schedule site visit' : 'Edit site visit', fields: [{ name: 'customer', label: 'Customer', value: d.customer, req: true }, { name: 'plotId', label: 'Plot', type: 'select', options: [['', '— any —'], ...S.plots.map((p) => [p.id, `${p.plotNumber} (${p.status})`])], value: d.plotId },
    { name: 'date', label: 'Date', type: 'date', value: d.date }, { name: 'time', label: 'Time', type: 'time', value: d.time }, { name: 'salesPerson', label: 'Sales person', type: 'select', options: S.users.filter((u) => u.role !== 'Viewer').map((u) => u.name), value: d.salesPerson },
    { name: 'status', label: 'Visit status', type: 'select', options: ['Scheduled', 'Completed', 'Cancelled', 'No-show'], value: d.status }, { name: 'notes', label: 'Notes', type: 'textarea', value: d.notes, full: true }],
    onOk: async (x) => { const doc = { ...x, projectId: S.project.id }; if (isNew) S.visits.push(await api.post('/visits', doc)); else Object.assign(v, await api.patch('/visits/' + v.id, doc)); notify(); toast('Visit saved'); } });
}
const VS = { Completed: 'bg-emerald-50 text-emerald-700', Scheduled: 'bg-blue-50 text-blue-700' };
export default function Visits() {
  useStore();
  const list = [...S.visits].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return (
    <div>
      <PageHead title="Site visits" sub={`${list.filter((v) => v.status === 'Scheduled').length} upcoming`}><Button v="gold" disabled={!canEdit()} onClick={() => visitModal(null)}><Icon n="plus" s={15} />Schedule visit</Button></PageHead>
      <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[800px] text-sm"><THead cols={['Customer', 'Plot', 'Date', 'Time', 'Sales person', 'Status', 'Notes', '']} />
        <tbody>{list.map((v) => { const p = plotById(v.plotId); return <tr key={v.id} className="border-b border-slate-100"><td className="px-3 py-2.5 font-semibold">{v.customer}</td><td className="px-3">{p ? <a href="#/workspace" className="font-bold text-brand-700" onClick={() => { S.sel = p.id; S.tool = 'select'; go('workspace'); }}>{p.plotNumber}</a> : '—'}</td><td className="px-3">{fdate(v.date)}</td><td className="px-3">{v.time}</td><td className="px-3">{v.salesPerson}</td><td className="px-3"><span className={cx('rounded-full px-2.5 py-0.5 text-xs font-semibold', VS[v.status] || 'bg-slate-100 text-slate-600')}>{v.status}</span></td><td className="px-3 text-slate-400">{v.notes}</td>
          <td className="whitespace-nowrap px-3 text-right"><Button size="sm" onClick={() => visitModal(v)}>Edit</Button>{isAdmin() && <> <Button size="sm" v="danger" onClick={async () => { await api.del('/visits/' + v.id); S.visits = S.visits.filter((x) => x.id !== v.id); notify(); }}>✕</Button></>}</td></tr>; })}
          {!list.length && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No visits yet</td></tr>}</tbody></table></div>
    </div>
  );
}
