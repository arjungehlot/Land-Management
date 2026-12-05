import React, { useState } from 'react';
import { useStore, S, inr, short, num, derive, stats, exportRows, fdate } from '../lib/store.js';
import { Button, Icon, Card, Tabs, StatusBadge, cx } from '../components/ui.jsx';
import { UtilBar, UT, utilization } from '../components/Charts.jsx';
import { invRows } from './Plots.jsx';

export default function Reports() {
  useStore(); const [tab, setTab] = useState('inventory');
  const st = stats(), u = utilization(S.project.layout?.stats || { total: S.project.totalArea, roads: 0, park: 0, club: 0, utility: 0 }, S.plots);
  const sales = [['Plot No', 'Status', 'Buyer', 'Occupation', 'Phone', 'Booking date', 'Sale date', 'Sales person', 'Final price', 'Paid', 'Remaining'], ...S.plots.filter((p) => ['Sold', 'Booked', 'Reserved'].includes(p.status)).map((p) => { const d = derive(p); return [p.plotNumber, p.status, p.buyer?.name, p.buyer?.occupation, p.buyer?.phone, p.sales?.bookingDate || '', p.sales?.saleDate || '', p.sales?.salesPerson || '', d.final, d.paid, d.remaining]; })];
  const summary = [['Metric', 'Value'], ['Total plots', st.total], ['Sold', st.counts.Sold], ['Booked', st.counts.Booked], ['Reserved', st.counts.Reserved], ['Available', st.counts.Available], ['Revenue (Sold + Booked)', inr(st.sales)], ['Collected', inr(st.collected)], ['Outstanding', inr(st.outstanding)]];
  const util = [['Component', 'Area (sq ft)', '% of land'], ...UT.map(([k, l]) => [l, Math.round(u[k]), ((u[k] / u.total) * 100).toFixed(1) + '%']), ['Total land', Math.round(u.total), '100%']];
  const T = { inventory: ['Plot Inventory', invRows()], sales: ['Sales Report', [...summary, [], ...sales]], util: ['Land Utilization', util] }, [title, rows] = T[tab], data = rows.filter((r) => r.length);
  const MONEY = new Set(['Final Price', 'Final price', 'Paid', 'Remaining', 'Rate']), NUM = new Set(['Area (sq ft)', '% of land']);
  const Tile = ({ label, value, color, icon, sub }) => (
    <div className="flex items-center gap-2.5 rounded-xl px-3 py-2 ring-1 ring-inset" style={{ background: color + '14', '--tw-ring-color': color + '26' }}>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white shadow-sm" style={{ background: color }}><Icon n={icon} s={15} /></span>
      <div className="min-w-0"><div className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</div><div className="font-display text-[17px] font-semibold leading-tight text-slate-900">{value}</div>{sub && <div className="truncate text-[10.5px] text-slate-500">{sub}</div>}</div>
    </div>
  );
  const cell = (h, c) => {
    if (c === '' || c == null) return <span className="text-slate-300">—</span>;
    if (h === 'Status') return <StatusBadge s={String(c)} />;
    if (h === 'Plot No') return <b className="text-brand-800">{c}</b>;
    if (MONEY.has(h)) return <span className={cx('tabular-nums', h === 'Remaining' && +c > 0 && 'font-semibold text-rose-600', h === 'Paid' && +c > 0 && 'text-emerald-700', h.startsWith('Final') && 'font-semibold text-slate-900')}>{inr(+c)}</span>;
    if (NUM.has(h)) return <span className="tabular-nums">{typeof c === 'number' ? c.toLocaleString('en-IN') : c}</span>;
    if (h === 'Corner') return c === 'Yes' ? <span className="font-semibold text-amber-600">◆ Yes</span> : <span className="text-slate-400">No</span>;
    if (h === 'Phone') return <span className="tabular-nums text-slate-500">{c}</span>;
    if (h === 'Booking date' || h === 'Sale date') return <span className="whitespace-nowrap text-slate-600">{fdate(c)}</span>;
    return String(c);
  };
  const Table = ({ rows, name }) => {
    const head = rows[0], body = rows.slice(1), right = (h) => MONEY.has(h) || NUM.has(h);
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-3 py-1.5"><b className="font-display text-[13px] text-slate-800">{name}</b><span className="rounded-full bg-brand-50 px-2 py-px text-[10.5px] font-semibold text-brand-700">{body.length} rows</span></div>
        <div className="thin-scroll max-h-[calc(100vh-18rem)] overflow-auto"><table className="w-full min-w-[640px] text-[12.5px]">
          <thead className="sticky top-0 z-10"><tr className="bg-slate-50/95 backdrop-blur">{head.map((h, i) => <th key={i} className={cx('whitespace-nowrap border-b border-slate-200 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500', right(h) ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
          <tbody>{body.map((r, i) => <tr key={i} className="border-b border-slate-100 transition-colors last:border-0 odd:bg-white even:bg-slate-50/50 hover:bg-brand-50/60">{r.map((c, j) => <td key={j} className={cx('whitespace-nowrap px-3 py-1.5 text-slate-700', right(head[j]) && 'text-right')}>{cell(head[j], c)}</td>)}</tr>)}</tbody>
        </table></div>
      </div>
    );
  };
  const sumRows = tab === 'sales' ? data.slice(1, summary.length) : [], detail = tab === 'sales' ? data.slice(summary.length) : data;
  const cnt = st.counts;
  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-3 flex flex-wrap items-center gap-2 [&_button]:!h-8 [&_button]:!py-0">
        <div className="mr-auto"><h1 className="font-display text-xl font-semibold leading-tight text-slate-900">Reports</h1><p className="text-xs text-slate-500">Professional exports for owners, banks and partners</p></div>
        <Tabs value={tab} onChange={setTab} className="!p-0.5" items={[['inventory', 'Plot inventory'], ['sales', 'Sales'], ['util', 'Land utilization']]} />
        <div className="flex items-center gap-1.5 [&_button]:!px-3 [&_button]:!text-xs">
          <Button onClick={() => exportRows('csv', title, data)}><Icon n="down" s={13} />CSV</Button><Button onClick={() => exportRows('xls', title, data)}>Excel</Button><Button v="pri" onClick={() => exportRows('pdf', title, data)}>PDF</Button>
        </div>
      </div>
      {tab === 'util' && (() => { const tot = u.total || 1, R = 52, C = 2 * Math.PI * R; let off = 0; return (
        <div className="mb-3 grid items-center gap-4 rounded-xl border border-slate-200 bg-gradient-to-br from-white via-white to-brand-50/60 p-4 shadow-sm md:grid-cols-[170px_1fr]">
          <div className="relative mx-auto h-[150px] w-[150px]"><svg viewBox="0 0 130 130" className="h-full w-full -rotate-90"><circle cx="65" cy="65" r={R} fill="none" stroke="#eef1ee" strokeWidth="14" />
            {UT.map(([k, l, c]) => { const len = (u[k] / tot) * C, el = u[k] > 0 && <circle key={k} cx="65" cy="65" r={R} fill="none" stroke={c} strokeWidth="14" strokeDasharray={`${Math.max(1, len - 2)} ${C}`} strokeDashoffset={-off}><title>{l}</title></circle>; off += len; return el; })}</svg>
            <div className="absolute inset-0 grid place-content-center text-center"><div className="font-display text-xl font-semibold leading-none text-slate-900">{(tot / 43560).toFixed(2)}</div><div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">acres</div><div className="mt-0.5 text-[10px] text-slate-400">{num(tot)} sq ft</div></div></div>
          <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 xl:grid-cols-3">{UT.map(([k, l, c]) => { const pc = (u[k] / tot) * 100; return (
            <div key={k}><div className="flex items-center gap-1.5 text-[12px]"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} /><span className="font-medium text-slate-600">{l}</span><b className="ml-auto tabular-nums text-slate-900">{pc.toFixed(1)}%</b></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><i className="block h-full rounded-full" style={{ width: pc + '%', background: c }} /></div><div className="mt-0.5 text-[10.5px] tabular-nums text-slate-400">{num(u[k])} sq ft</div></div>); })}</div>
        </div>); })()}
      {tab === 'sales' && <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Tile label="Revenue" value={short(st.sales)} sub="Sold + booked" color="#8b5cf6" icon="chart" />
        <Tile label="Collected" value={short(st.collected)} sub={st.sales ? Math.round((st.collected / st.sales) * 100) + '% of revenue' : ''} color="#16a34a" icon="check" />
        <Tile label="Outstanding" value={short(st.outstanding)} sub="Yet to collect" color="#ef4444" icon="cal" />
        <Tile label="Sold / Booked" value={`${cnt.Sold} / ${cnt.Booked}`} sub={`${cnt.Reserved} reserved · ${cnt.Available} available`} color="#3b82f6" icon="tag" />
      </div>}
      {tab === 'inventory' && <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[['Total plots', st.total, '#64748b', 'grid'], ['Available', cnt.Available, '#16a34a', 'tag'], ['Reserved', cnt.Reserved, '#f59e0b', 'cal'], ['Booked', cnt.Booked, '#3b82f6', 'tag'], ['Sold', cnt.Sold, '#ef4444', 'tag'], ['Sales value', short(st.sales), '#8b5cf6', 'chart']].map(([l, v, c, i]) => <Tile key={l} label={l} value={v} color={c} icon={i} />)}
      </div>}
      <Table rows={detail} name={tab === 'inventory' ? 'Plot inventory' : tab === 'sales' ? 'Booked & sold plots' : 'Land utilization'} />
    </div>
  );
}
