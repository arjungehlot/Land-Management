import React from 'react';
import { useStore, S, fdate, api, toast, modal, canEdit, isAdmin, plotById, today, notify } from '../lib/store.js';
import { Button, Icon, DTable, TD, rowCls, IconBtn, Avatar, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

function visitModal(v) {
  const isNew = !v, d = v || { customer: '', plotId: '', date: today(), time: '11:00', salesPerson: S.user.name, status: 'Scheduled', notes: '' };
  modal({ title: isNew ? 'Schedule site visit' : 'Edit site visit', fields: [{ name: 'customer', label: 'Customer', value: d.customer, req: true }, { name: 'plotId', label: 'Plot', type: 'select', options: [['', '— any —'], ...S.plots.map((p) => [p.id, `${p.plotNumber} (${p.status})`])], value: d.plotId },
    { name: 'date', label: 'Date', type: 'date', value: d.date }, { name: 'time', label: 'Time', type: 'time', value: d.time }, { name: 'salesPerson', label: 'Sales person', type: 'select', options: S.users.filter((u) => u.role !== 'Viewer').map((u) => u.name), value: d.salesPerson },
    { name: 'status', label: 'Visit status', type: 'select', options: ['Scheduled', 'Completed', 'Cancelled', 'No-show'], value: d.status }, { name: 'notes', label: 'Notes', type: 'textarea', value: d.notes, full: true }],
    onOk: async (x) => { const doc = { ...x, projectId: S.project.id }; if (isNew) S.visits.push(await api.post('/visits', doc)); else Object.assign(v, await api.patch('/visits/' + v.id, doc)); notify(); toast('Visit saved'); } });
}
const VS = { Completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200', Scheduled: 'bg-blue-50 text-blue-700 ring-blue-200', Cancelled: 'bg-red-50 text-red-600 ring-red-200', 'No-show': 'bg-amber-50 text-amber-700 ring-amber-200' };
export default function Visits() {
  useStore();
  const list = [...S.visits].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), cnt = (s) => list.filter((v) => v.status === s).length;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-2"><h1 className="font-display text-lg font-bold leading-tight text-slate-900">Site visits</h1><p className="text-[11px] text-slate-400">{cnt('Scheduled')} upcoming · {list.length} total</p></div>
        {Object.keys(VS).map((s) => <span key={s} className={cx('rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset', VS[s])}>{s} {cnt(s)}</span>)}
        <span className="flex-1" />
        <Button v="gold" size="sm" className="!h-8" disabled={!canEdit()} onClick={() => visitModal(null)}><Icon n="plus" s={13} />Schedule visit</Button>
      </div>
      <DTable cols={['Customer', 'Plot', 'Date', 'Time', 'Sales person', 'Status', 'Notes', { t: '', num: true }]} min={820}>
        {list.map((v, i) => { const p = plotById(v.plotId); return <tr key={v.id} className={rowCls(i)}>
          <td className={TD}><span className="flex items-center gap-2"><Avatar name={v.customer} size={20} /><span className="font-semibold text-slate-800">{v.customer}</span></span></td>
          <td className={TD}>{p ? <a href="#/workspace" className="rounded-md bg-slate-100 px-1.5 py-0.5 font-bold text-brand-700 hover:bg-brand-50" onClick={() => { S.sel = p.id; S.tool = 'select'; go('workspace'); }}>{p.plotNumber}</a> : <span className="text-slate-300">—</span>}</td>
          <td className={TD + 'whitespace-nowrap tabular-nums text-slate-700'}>{fdate(v.date)}</td><td className={TD + 'tabular-nums text-slate-500'}>{v.time}</td>
          <td className={TD + 'whitespace-nowrap text-slate-600'}>{v.salesPerson}</td>
          <td className={TD}><span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', VS[v.status] || 'bg-slate-100 text-slate-600 ring-slate-200')}>{v.status}</span></td>
          <td className={TD + 'max-w-[260px] truncate text-slate-400'} title={v.notes}>{v.notes || '—'}</td>
          <td className={TD + 'whitespace-nowrap text-right'}><span className="inline-flex gap-0.5"><IconBtn n="edit" title="Edit" onClick={() => visitModal(v)} />{isAdmin() && <IconBtn n="trash" danger title="Delete" onClick={async () => { await api.del('/visits/' + v.id); S.visits = S.visits.filter((x) => x.id !== v.id); notify(); }} />}</span></td></tr>; })}
        {!list.length && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No visits yet</td></tr>}
      </DTable>
    </div>
  );
}
