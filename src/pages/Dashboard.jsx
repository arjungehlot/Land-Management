import React from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, short, derive, stats } from '../lib/store.js';
import { Icon, cx } from '../components/ui.jsx';
import { Donut, FitBars, FitArea, HBars, UtilBar, utilization } from '../components/Charts.jsx';
import { go } from '../lib/router.js';
import { AskAi } from '../components/AskAi.jsx';

const months = () => { const a = [], d = new Date(); d.setDate(1); for (let i = 11; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); a.push({ k: x.getFullYear() * 12 + x.getMonth(), l: x.toLocaleString('en', { month: 'short' }) }); } return a; };
const mk = (s) => { if (!s) return -1; const d = new Date(s); return d.getFullYear() * 12 + d.getMonth(); };

const Tile = ({ label, value, sub, color, icon }) => (
  <div className="relative flex min-w-0 items-center gap-2 overflow-hidden rounded-xl border border-slate-200/70 bg-white px-2.5 py-1.5 shadow-[0_1px_2px_rgba(16,40,24,.04)] transition hover:shadow-[0_4px_14px_-6px_rgba(16,40,24,.18)]">
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: color + '1f', color }}>{icon ? <Icon n={icon} s={14} /> : <i className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}</span>
    <div className="min-w-0 leading-tight"><div className="truncate text-[9.5px] font-semibold uppercase tracking-wider text-slate-400">{label}</div><div className="truncate text-[17px] font-bold tracking-tight text-slate-900 tabular-nums">{value}</div><div className="truncate text-[10px] text-slate-400">{sub}</div></div>
  </div>
);
const Panel = ({ title, sub, action, className = '', children }) => (
  <section className={cx('flex min-h-[200px] min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200/70 bg-white px-3 pb-2 pt-2.5 shadow-[0_1px_2px_rgba(16,40,24,.04),0_6px_18px_-12px_rgba(16,40,24,.14)] lg:min-h-0', className)}>
    <header className="mb-1 flex shrink-0 items-center gap-2"><h3 className="text-[13px] font-semibold tracking-tight text-slate-900">{title}</h3>{sub && <span className="rounded-full bg-slate-50 px-1.5 py-px text-[10px] font-medium text-slate-400">{sub}</span>}<span className="flex-1" />{action}</header>
    <div className="min-h-0 flex-1">{children}</div>
  </section>
);
const Legend = ({ items }) => <div className="flex gap-3 text-[10.5px] font-medium text-slate-500">{items.map(([l, c]) => <span key={l} className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</div>;

export default function Dashboard() {
  useStore();
  const st = stats(), M = months(), p = S.project, sb = (x) => ['Sold', 'Booked'].includes(x.status);
  const cnt = M.map((m) => S.plots.filter((x) => sb(x) && mk(x.sales?.bookingDate) === m.k).length);
  const rev = M.map((m) => S.plots.filter((x) => sb(x) && mk(x.sales?.bookingDate) === m.k).reduce((a, x) => a + derive(x).final, 0) / 1e5);
  const col = M.map((m) => S.payments.filter((x) => mk(x.paymentDate) === m.k).reduce((a, x) => a + x.amount, 0) / 1e5);
  const byFace = ['North', 'South', 'East', 'West'].map((f) => S.plots.filter((x) => x.facing === f && x.status === 'Available').length);
  const out = S.plots.filter((x) => sb(x) && derive(x).remaining > 0).sort((a, b) => derive(b).remaining - derive(a).remaining).slice(0, 8);
  const u = utilization(p.layout?.stats || { roads: 0, park: 0, club: 0, utility: 0 }, S.plots, st.land || p.totalArea);
  const open = (id) => { S.sel = id; S.tool = 'select'; go('workspace'); };
  const pct = (s) => ((st.counts[s] / (st.total || 1)) * 100).toFixed(0) + '% of plots';
  return (
    <div className="flex flex-col gap-2 lg:h-[calc(100vh-5.4rem)] lg:min-h-[600px]">
      <div className="flex shrink-0 items-baseline gap-2"><h1 className="text-lg font-bold tracking-tight text-slate-900">Dashboard</h1><span className="hidden truncate text-xs text-slate-400 md:inline">{p.name} · {p.location?.address}</span><AskAi /></div>
      <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
        <Tile label="Total land" icon="map" color="#c9962c" value={<>{(st.land / 43560).toFixed(2)}<small className="ml-1 text-[10px] font-medium text-slate-400">acre</small></>} sub={`${num(st.land)} ft²`} />
        <Tile label="Total plots" icon="grid" color="#3b82f6" value={st.total} sub={`avg ${num(S.plots.reduce((a, x) => a + x.area, 0) / (st.total || 1))} ft²`} />
        <Tile label="Sales value" icon="tag" color="#8b5cf6" value={short(st.sales)} sub="sold + booked" />
        <Tile label="Collected" icon="chart" color="#22c55e" value={short(st.collected)} sub={`${st.sales ? ((st.collected / st.sales) * 100).toFixed(0) : 0}% of sales`} />
        <Tile label="Outstanding" icon="file" color="#ef4444" value={short(st.outstanding)} sub="yet to collect" />
        {['Available', 'Reserved', 'Booked', 'Sold'].map((s) => <Tile key={s} label={s} color={E.STATUS[s].c} value={st.counts[s]} sub={pct(s)} />)}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Plot status" sub="live inventory" className="lg:col-span-3">
          <div className="flex h-full items-center gap-3"><div className="shrink-0"><Donut size={128} items={E.STATUS_LIST.map((s) => ({ label: s, value: st.counts[s], color: E.STATUS[s].c }))} /></div>
            <div className="grid min-w-0 flex-1 gap-y-0.5 text-[11.5px]">{E.STATUS_LIST.map((s) => <div key={s} className="flex items-center gap-1.5"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: E.STATUS[s].c }} /><span className="truncate text-slate-500">{s}</span><b className="ml-auto tabular-nums text-slate-800">{st.counts[s]}</b></div>)}</div></div>
        </Panel>
        <Panel title="Monthly sales" sub="plots per month" className="lg:col-span-4"><FitBars labels={M.map((m) => m.l)} series={[{ name: 'Plots', data: cnt, color: '#2f8a4c' }]} /></Panel>
        <Panel title="Revenue vs collections" sub="₹ lakh" className="lg:col-span-5" action={<Legend items={[['Sales', '#c9962c'], ['Collected', '#16a34a']]} />}><FitArea labels={M.map((m) => m.l)} series={[{ name: 'Sales value', data: rev, color: '#c9962c' }, { name: 'Collected', data: col, color: '#16a34a' }]} /></Panel>
        <Panel title="Outstanding payments" sub="top dues" className="lg:col-span-5">
          <div className="h-full overflow-auto"><table className="w-full text-[11.5px]"><thead><tr className="text-left text-[10px] uppercase tracking-wide text-slate-400"><th className="py-0.5 pr-2 font-semibold">Plot</th><th className="font-semibold">Buyer</th><th className="text-right font-semibold">Total</th><th className="text-right font-semibold">Paid</th><th className="pl-2 text-right font-semibold">Due</th></tr></thead>
            <tbody>{out.map((x) => { const d = derive(x); return <tr key={x.id} onClick={() => open(x.id)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50"><td className="py-1 pr-2 font-semibold">{x.plotNumber}</td><td className="max-w-[120px] truncate text-slate-600">{x.buyer?.name || '—'}</td><td className="text-right">{short(d.final)}</td><td className="text-right text-emerald-600">{short(d.paid)}</td><td className="pl-2 text-right font-semibold text-red-600">{short(d.remaining)}</td></tr>; })}{!out.length && <tr><td colSpan="5" className="py-6 text-center text-slate-400">No dues</td></tr>}</tbody></table></div>
        </Panel>
        <Panel title="Inventory & land use" className="lg:col-span-3">
          <div className="flex h-full min-h-0 flex-col gap-2"><div className="flex min-h-0 flex-1 flex-col"><div className="mb-0.5 shrink-0 text-[10.5px] font-medium text-slate-400">Available plots by facing</div><div className="min-h-0 flex-1"><HBars items={['North', 'South', 'East', 'West'].map((f, i) => ({ label: f, value: byFace[i], color: ['#3b82f6', '#f59e0b', '#22c55e', '#8b5cf6'][i] }))} /></div></div>
            <div className="shrink-0"><div className="mb-1 text-[10.5px] font-medium text-slate-400">Land utilization · {num(u.total)} ft²</div><UtilBar u={u} compact /></div></div>
        </Panel>
        <Panel title="Recent activity" className="lg:col-span-4">
          <div className="h-full overflow-auto">{S.audit.slice(0, 14).map((a, i) => <div key={i} className="flex items-start gap-2 border-t border-slate-100 py-1 first:border-0"><i className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" /><div className="min-w-0 text-xs"><div className="truncate"><b className="text-slate-800">{a.action}</b> <span className="text-slate-400">{a.label}</span></div><div className="text-[10px] text-slate-400">{a.user} · {new Date(a.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div></div></div>)}</div>
        </Panel>
      </div>
    </div>
  );
}
