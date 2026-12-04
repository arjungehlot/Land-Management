import React, { useState } from 'react';
import { useStore, S, short, num, fdate, api, toast, modal, closeModal, canEdit, isAdmin, derive, plotById, statusFlow, today, notify } from '../lib/store.js';
import { Button, Icon, PageHead, Avatar, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

export const LEAD_ST = ['New', 'Contacted', 'Site Visit', 'Negotiation', 'Booked', 'Converted', 'Lost'], SRC = ['Website', 'Walk-in', 'Referral', 'Facebook Ad', 'Google Ads', 'Instagram', 'Hoarding', 'Public Link'];
const COL = { New: '#3b82f6', Contacted: '#06b6d4', 'Site Visit': '#8b5cf6', Negotiation: '#f59e0b', Booked: '#22c55e', Converted: '#16a34a', Lost: '#94a3b8' };

import { aiOn } from '../lib/aiContext.js';
import { openAiText, LANGS } from '../components/AiPanel.jsx';
function leadModal(l) {
  const isNew = !l, d = l || { name: '', phone: '', email: '', interestedPlot: '', budget: 1500000, status: 'New', source: 'Website', followUp: today(), notes: '' };
  const avail = S.plots.filter((p) => p.status === 'Available' || p.id === d.interestedPlot).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber, undefined, { numeric: true }));
  modal({ title: isNew ? 'New lead' : 'Lead · ' + d.name, fields: [{ name: 'name', label: 'Name', value: d.name, req: true }, { name: 'phone', label: 'Phone', value: d.phone, req: true }, { name: 'email', label: 'Email', value: d.email },
    { name: 'budget', label: 'Budget (₹)', type: 'number', value: d.budget }, { name: 'interestedPlot', label: 'Interested plot', type: 'select', options: [['', '— none —'], ...avail.map((p) => [p.id, `${p.plotNumber} · ${num(p.area)} sq ft · ${short(derive(p).final)}`])], value: d.interestedPlot },
    { name: 'status', label: 'Status', type: 'select', options: LEAD_ST, value: d.status }, { name: 'source', label: 'Source', type: 'select', options: SRC, value: d.source }, { name: 'followUp', label: 'Follow-up date', type: 'date', value: d.followUp }, { name: 'notes', label: 'Notes', type: 'textarea', value: d.notes, full: true }],
    extra: <>{!isNew && aiOn() && <Button type="button" onClick={() => openAiText({ title: 'Follow-up for ' + d.name, task: 'followup', langs: LANGS, phone: d.phone, body: { lead: { name: d.name, status: d.status, budget: d.budget, source: d.source, notes: d.notes, followUp: d.followUp, interestedPlot: S.plots.find((x) => x.id === d.interestedPlot)?.plotNumber }, salesPerson: S.user?.name, project: { name: S.project.name } } })}><Icon n="magic" s={14} />Suggest follow-up</Button>}{!isNew && d.interestedPlot && <><Button type="button" onClick={() => { closeModal(); S.sel = d.interestedPlot; S.tool = 'select'; go('workspace'); }}>View plot</Button><Button type="button" onClick={() => { closeModal(); statusFlow(d.interestedPlot, 'Reserved'); }}>Reserve plot</Button></>}{!isNew && isAdmin() && <Button type="button" v="danger" onClick={async () => { await api.del('/leads/' + l.id); S.leads = S.leads.filter((x) => x.id !== l.id); closeModal(); notify(); toast('Lead deleted'); }}>Delete</Button>}</>,
    onOk: async (v) => { const doc = { ...v, budget: +v.budget, projectId: S.project.id }; if (isNew) S.leads.push(await api.post('/leads', doc)); else Object.assign(l, await api.patch('/leads/' + l.id, doc)); notify(); toast('Lead saved'); } });
}

export default function Crm() {
  useStore(); const [over, setOver] = useState('');
  const drop = async (e, st) => { e.preventDefault(); setOver(''); const l = S.leads.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (!l || !canEdit()) return; l.status = st; notify(); await api.patch('/leads/' + l.id, { status: st }); };
  return (
    <div>
      <PageHead title="Sales CRM" sub={`${S.leads.length} leads · drag cards between columns to update status`}><Button v="gold" disabled={!canEdit()} onClick={() => leadModal(null)}><Icon n="plus" s={15} />New lead</Button></PageHead>
      <div className="flex gap-3 overflow-x-auto pb-3">{LEAD_ST.map((st) => { const ls = S.leads.filter((l) => l.status === st); return (
        <div key={st} onDragOver={(e) => { e.preventDefault(); setOver(st); }} onDragLeave={() => setOver('')} onDrop={(e) => drop(e, st)} className={cx('w-64 shrink-0 rounded-2xl border bg-slate-100/70 p-2.5 transition', over === st ? 'border-brand-400 bg-brand-50' : 'border-slate-200')}>
          <h4 className="mb-2 flex items-center px-1 text-sm font-bold" style={{ color: COL[st] }}>● {st}<span className="ml-auto text-xs text-slate-400">{ls.length}</span></h4>
          <div className="space-y-2">{ls.map((l) => { const p = plotById(l.interestedPlot); return (
            <div key={l.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)} onClick={() => leadModal(l)} className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md">
              <div className="flex items-center gap-2"><Avatar name={l.name} size={28} /><b className="text-sm text-slate-900">{l.name}</b></div><div className="mt-1 text-xs text-slate-400">{l.phone} · {l.source}</div>
              <div className="mt-2 flex items-center justify-between">{p ? <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{p.plotNumber}</span> : <span className="text-xs text-slate-400">No plot</span>}<b className="text-sm">{short(l.budget)}</b></div><div className="mt-1 text-[11px] text-slate-400">Follow-up {fdate(l.followUp)}</div></div>); })}</div></div>); })}</div>
    </div>
  );
}
