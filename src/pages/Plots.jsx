import React, { useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, inr, short, num, api, toast, confirmBox, canEdit, isAdmin, derive, plotById, statusFlow, editPlotModal, splitModal, mergeSelected, exportRows, matches, notify } from '../lib/store.js';
import { Button, Icon, PageHead, Select, Input, StatusBadge, THead, Avatar } from '../components/ui.jsx';
import { go } from '../lib/router.js';

export const invRows = () => [['Plot No', 'Block', 'Area (sq ft)', 'Size (ft)', 'Facing', 'Road', 'Corner', 'Rate', 'Final Price', 'Status', 'Buyer', 'Occupation', 'Phone'], ...S.plots.map((p) => [p.plotNumber, p.block, p.area, `${p.width} x ${p.length}`, p.facing, p.roadFacing, p.corner ? 'Yes' : 'No', p.pricePerSqFt, derive(p).final, p.status, p.buyer?.name || '', p.buyer?.occupation || '', p.buyer?.phone || ''])];
const PF = { status: '', facing: '', block: '', text: '', sel: new Set() };

export default function Plots() {
  useStore();
  const [, force] = useState(0), rerender = () => force((x) => x + 1);
  const blocks = [...new Set(S.plots.map((p) => p.block))].sort(), list = S.plots.filter((p) => matches(p, PF)).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber, undefined, { numeric: true }));
  const open = (id) => { S.sel = id; S.tool = 'select'; S.ptab = 'details'; go('workspace'); };
  return (
    <div>
      <PageHead title="Plots" sub={`${list.length} of ${S.plots.length} plots`}>
        <Input placeholder="Search plot / buyer…" value={PF.text} onChange={(e) => { PF.text = e.target.value; rerender(); }} className="!w-44" />
        <Select value={PF.status} onChange={(e) => { PF.status = e.target.value; rerender(); }} className="!w-36"><option value="">All status</option>{E.STATUS_LIST.map((s) => <option key={s}>{s}</option>)}</Select>
        <Select value={PF.facing} onChange={(e) => { PF.facing = e.target.value; rerender(); }} className="!w-28"><option value="">Facing</option>{['North', 'South', 'East', 'West'].map((s) => <option key={s}>{s}</option>)}</Select>
        <Select value={PF.block} onChange={(e) => { PF.block = e.target.value; rerender(); }} className="!w-24"><option value="">Block</option>{blocks.map((s) => <option key={s}>{s}</option>)}</Select>
        <Button disabled={!isAdmin()} onClick={async () => { await mergeSelected([...PF.sel]); PF.sel.clear(); rerender(); }}>Merge selected</Button>
        <Button onClick={() => exportRows('csv', 'Plots', invRows())}><Icon n="down" s={15} />CSV</Button>
      </PageHead>
      <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[1100px] text-sm"><THead cols={['', 'Plot', 'Block', { t: 'Area', num: true }, 'Size (ft)', 'Facing', 'Road', 'Corner', { t: 'Rate', num: true }, { t: 'Price', num: true }, 'Status', 'Buyer', { t: 'Paid', num: true }, '']} />
          <tbody>{list.map((p) => { const d = derive(p); return (
            <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50/70">
              <td className="px-3"><input type="checkbox" className="accent-brand-700" checked={PF.sel.has(p.id)} onChange={(e) => { e.target.checked ? PF.sel.add(p.id) : PF.sel.delete(p.id); rerender(); }} /></td>
              <td className="cursor-pointer px-3 py-2 font-bold text-brand-800" onClick={() => open(p.id)}>{p.plotNumber}</td><td className="px-3">{p.block}</td><td className="px-3 text-right">{num(p.area, 1)}</td><td className="px-3">{p.width} × {p.length}</td><td className="px-3">{p.facing}</td><td className="px-3">{p.roadFacing}</td><td className="px-3">{p.corner ? '◆' : ''}</td><td className="px-3 text-right">{inr(p.pricePerSqFt)}</td><td className="px-3 text-right">{short(d.final)}</td>
              <td className="px-3">{canEdit() ? <select value={p.status} onChange={(e) => { const t = e.target.value; e.target.value = p.status; statusFlow(p.id, t); }} className="rounded-full border-0 bg-slate-100 px-2 py-1 text-xs font-semibold">{E.STATUS_LIST.map((s) => <option key={s}>{s}</option>)}</select> : <StatusBadge s={p.status} />}</td>
              <td className="px-3">{p.buyer?.name ? <div className="flex items-center gap-2"><Avatar name={p.buyer.name} size={26} /><div className="leading-tight"><div className="text-[13px] font-semibold">{p.buyer.name}</div><div className="text-[11px] text-slate-400">{p.buyer.occupation}</div></div></div> : '—'}</td>
              <td className="px-3 text-right">{d.paid ? short(d.paid) : '—'}</td>
              <td className="whitespace-nowrap px-3 text-right"><Button size="sm" onClick={() => open(p.id)}>View</Button> <Button size="sm" onClick={() => editPlotModal(p.id)}>Edit</Button>{isAdmin() && <> <Button size="sm" onClick={() => splitModal(p.id)}>Split</Button> <Button size="sm" v="danger" onClick={() => confirmBox('Delete plot', `Delete plot <b>${p.plotNumber}</b> permanently? Use layout versions for safety.`, 'Delete', async () => { await api.del('/plots/' + p.id); S.plots = S.plots.filter((x) => x.id !== p.id); notify(); toast('Plot deleted'); })}>✕</Button></>}</td>
            </tr>); })}</tbody></table>
      </div>
    </div>
  );
}
