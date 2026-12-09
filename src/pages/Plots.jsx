import React, { useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, inr, short, num, api, toast, confirmBox, canEdit, isAdmin, derive, plotById, statusFlow, editPlotModal, splitModal, mergeSelected, exportRows, matches, notify } from '../lib/store.js';
import { Button, Icon, Select, StatusBadge, Avatar, BADGE, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

export const invRows = () => [['Plot No', 'Block', 'Area (sq ft)', 'Size (ft)', 'Facing', 'Road', 'Corner', 'Rate', 'Final Price', 'Status', 'Buyer', 'Occupation', 'Phone'], ...S.plots.map((p) => [p.plotNumber, p.block, p.area, `${p.width} x ${p.length}`, p.facing, p.roadFacing, p.corner ? 'Yes' : 'No', p.pricePerSqFt, derive(p).final, p.status, p.buyer?.name || '', p.buyer?.occupation || '', p.buyer?.phone || ''])];
const PF = { status: '', facing: '', block: '', text: '', sel: new Set() };

const FACE = { North: '↑', South: '↓', East: '→', West: '←' };
const TH = [['', ''], ['Plot', ''], ['Block', ''], ['Area', 'r'], ['Size (ft)', ''], ['Facing', ''], ['Road', ''], ['Rate', 'r'], ['Price', 'r'], ['Status', ''], ['Buyer', ''], ['Paid', ''], ['', '']];
const IB = 'grid h-6 w-6 place-items-center rounded-md text-[12px] text-slate-400 transition hover:bg-brand-50 hover:text-brand-700';

export default function Plots() {
  useStore();
  const [, force] = useState(0), rerender = () => force((x) => x + 1), adm = isAdmin(), edit = canEdit();
  const blocks = [...new Set(S.plots.map((p) => p.block))].sort(), list = S.plots.filter((p) => matches(p, PF)).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber, undefined, { numeric: true }));
  const open = (id) => { S.sel = id; S.tool = 'select'; S.ptab = 'details'; go('workspace'); };
  const cnt = {}; S.plots.forEach((p) => { cnt[p.status] = (cnt[p.status] || 0) + 1; });
  const value = list.reduce((a, p) => a + derive(p).final, 0), nSel = PF.sel.size, allOn = list.length > 0 && list.every((p) => PF.sel.has(p.id));
  const fc = 'h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="mr-1 whitespace-nowrap"><h1 className="font-display text-lg font-bold leading-tight text-slate-900">Plots</h1><p className="text-[11px] text-slate-400">{list.length} of {S.plots.length} plots · value <b className="text-slate-600">{short(value)}</b></p></div>
        <div className="flex flex-wrap items-center gap-1">
        <button onClick={() => { PF.status = ''; rerender(); }} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold transition', !PF.status ? 'border-slate-700 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50')}>All <b className="font-bold opacity-70">{S.plots.length}</b></button>
        {E.STATUS_LIST.filter((s) => cnt[s]).map((s) => <button key={s} onClick={() => { PF.status = PF.status === s ? '' : s; rerender(); }} className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold transition', PF.status === s ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')} style={PF.status === s ? { background: E.STATUS[s]?.c } : undefined}><i className="h-2 w-2 rounded-full" style={{ background: PF.status === s ? '#fff' : E.STATUS[s]?.c }} />{s === 'Under Negotiation' ? 'Negotiation' : s} <b className="font-bold opacity-60">{cnt[s]}</b></button>)}
        </div>
        <span className="flex-1" />
        <div className="relative"><span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-300"><Icon n="search" s={13} /></span><input placeholder="Search…" value={PF.text} onChange={(e) => { PF.text = e.target.value; rerender(); }} className={cx(fc, 'w-36 pl-7 placeholder:font-normal placeholder:text-slate-300')} /></div>
        <select value={PF.facing} onChange={(e) => { PF.facing = e.target.value; rerender(); }} className={cx(fc, 'w-[84px]')}><option value="">Facing</option>{['North', 'South', 'East', 'West'].map((s) => <option key={s}>{s}</option>)}</select>
        <select value={PF.block} onChange={(e) => { PF.block = e.target.value; rerender(); }} className={cx(fc, 'w-[68px]')}><option value="">Block</option>{blocks.map((s) => <option key={s}>{s}</option>)}</select>
        {(PF.text || PF.status || PF.facing || PF.block) && <button className="h-8 rounded-lg px-2 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-slate-600" onClick={() => { Object.assign(PF, { text: '', status: '', facing: '', block: '' }); rerender(); }}>Clear ✕</button>}
        <Button size="sm" className="!h-8" disabled={!adm || nSel < 2} onClick={async () => { await mergeSelected([...PF.sel]); PF.sel.clear(); rerender(); }}>Merge{nSel > 1 ? ` (${nSel})` : ''}</Button>
        <Button size="sm" className="!h-8" onClick={() => exportRows('csv', 'Plots', invRows())}><Icon n="down" s={13} />CSV</Button>
      </div>
      <div className="thin-scroll overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm" style={{ maxHeight: 'calc(100vh - 8.2rem)' }}>
        <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-[12.5px]">
          <thead className="sticky top-0 z-10"><tr>{TH.map(([t, a], i) => <th key={i} className={cx('border-b border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400', a === 'r' ? 'text-right' : 'text-left', i === 0 && 'w-8')}>{i === 0 ? <input type="checkbox" className="accent-brand-700" checked={allOn} onChange={(e) => { list.forEach((p) => (e.target.checked ? PF.sel.add(p.id) : PF.sel.delete(p.id))); rerender(); }} /> : t}</th>)}</tr></thead>
          <tbody>{list.map((p, ix) => { const d = derive(p), on = PF.sel.has(p.id), pct = d.final ? Math.min(100, (d.paid / d.final) * 100) : 0; const td = 'border-b border-slate-100 px-2.5 py-1 '; return (
            <tr key={p.id} className={cx('group transition-colors', on ? 'bg-brand-50/70' : ix % 2 ? 'bg-slate-50/40' : 'bg-white', 'hover:bg-brand-50/50')}>
              <td className={td}><input type="checkbox" className="accent-brand-700" checked={on} onChange={(e) => { e.target.checked ? PF.sel.add(p.id) : PF.sel.delete(p.id); rerender(); }} /></td>
              <td className={td + 'whitespace-nowrap'}><button className="font-bold text-brand-800 hover:underline" onClick={() => open(p.id)}>{p.plotNumber}</button>{p.corner && <span title="Corner plot" className="ml-1.5 rounded bg-amber-50 px-1 text-[9px] font-bold text-amber-600 ring-1 ring-inset ring-amber-200">CORNER</span>}</td>
              <td className={td}><span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">{p.block}</span></td>
              <td className={td + 'text-right tabular-nums text-slate-700'}>{num(p.area, 1)}</td>
              <td className={td + 'whitespace-nowrap tabular-nums text-slate-500'}>{p.width} × {p.length}</td>
              <td className={td + 'whitespace-nowrap text-slate-600'}><span className="mr-1 inline-grid h-4 w-4 place-items-center rounded bg-slate-100 text-[10px] font-bold text-slate-500">{FACE[p.facing] || '·'}</span>{p.facing}</td>
              <td className={td + 'capitalize text-slate-500'}>{p.roadFacing}</td>
              <td className={td + 'text-right tabular-nums text-slate-500'}>{inr(p.pricePerSqFt)}</td>
              <td className={td + 'text-right font-semibold tabular-nums text-slate-800'}>{short(d.final)}</td>
              <td className={td}>{edit ? <select value={p.status} onChange={(e) => { const t = e.target.value; e.target.value = p.status; statusFlow(p.id, t); }} className={cx('cursor-pointer rounded-full py-0.5 pl-2 pr-1 text-[11px] font-semibold ring-1 ring-inset focus:outline-none', BADGE[p.status.split(' ')[0]] || BADGE.Blocked)}>{E.STATUS_LIST.map((s) => <option key={s} className="bg-white text-slate-700">{s}</option>)}</select> : <StatusBadge s={p.status} />}</td>
              <td className={td}>{p.buyer?.name ? <div className="flex items-center gap-1.5"><Avatar name={p.buyer.name} size={20} /><span className="max-w-[120px] truncate font-semibold text-slate-700">{p.buyer.name}</span>{p.buyer.occupation && <span className="hidden max-w-[90px] truncate text-[10.5px] text-slate-400 xl:inline">{p.buyer.occupation}</span>}</div> : <span className="text-slate-300">—</span>}</td>
              <td className={td + 'min-w-[84px]'}>{d.paid ? <div><div className="text-[11.5px] font-semibold tabular-nums text-slate-700">{short(d.paid)}</div><div className="mt-0.5 h-1 w-16 overflow-hidden rounded-full bg-slate-100"><i className="block h-full rounded-full bg-emerald-500" style={{ width: pct + '%' }} /></div></div> : <span className="text-slate-300">—</span>}</td>
              <td className={td + 'whitespace-nowrap text-right'}><span className="inline-flex items-center gap-0.5"><button title="View on plan" className={IB} onClick={() => open(p.id)}><Icon n="search" s={13} /></button><button title="Edit" className={IB} onClick={() => editPlotModal(p.id)}><Icon n="edit" s={13} /></button>{adm && <><button title="Split" className={IB} onClick={() => splitModal(p.id)}>✂</button><button title="Delete" className={cx(IB, 'hover:!bg-red-50 hover:!text-red-600')} onClick={() => confirmBox('Delete plot', `Delete plot <b>${p.plotNumber}</b> permanently? Use layout versions for safety.`, 'Delete', async () => { await api.del('/plots/' + p.id); S.plots = S.plots.filter((x) => x.id !== p.id); notify(); toast('Plot deleted'); })}><Icon n="trash" s={13} /></button></>}</span></td>
            </tr>); })}
            {!list.length && <tr><td colSpan={13} className="py-10 text-center text-slate-400">No plots match these filters.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
