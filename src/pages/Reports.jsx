import React, { useState } from 'react';
import { useStore, S, inr, short, derive, stats, exportRows } from '../lib/store.js';
import { Button, Icon, PageHead, Kpi, Card, Tabs } from '../components/ui.jsx';
import { UtilBar, UT, utilization } from '../components/Charts.jsx';
import { invRows } from './Plots.jsx';

export default function Reports() {
  useStore(); const [tab, setTab] = useState('inventory');
  const st = stats(), u = utilization(S.project.layout?.stats || { total: S.project.totalArea, roads: 0, park: 0, club: 0, utility: 0 }, S.plots);
  const sales = [['Plot No', 'Status', 'Buyer', 'Occupation', 'Phone', 'Booking date', 'Sale date', 'Sales person', 'Final price', 'Paid', 'Remaining'], ...S.plots.filter((p) => ['Sold', 'Booked', 'Reserved'].includes(p.status)).map((p) => { const d = derive(p); return [p.plotNumber, p.status, p.buyer?.name, p.buyer?.occupation, p.buyer?.phone, p.sales?.bookingDate || '', p.sales?.saleDate || '', p.sales?.salesPerson || '', d.final, d.paid, d.remaining]; })];
  const summary = [['Metric', 'Value'], ['Total plots', st.total], ['Sold', st.counts.Sold], ['Booked', st.counts.Booked], ['Reserved', st.counts.Reserved], ['Available', st.counts.Available], ['Revenue (Sold + Booked)', inr(st.sales)], ['Collected', inr(st.collected)], ['Outstanding', inr(st.outstanding)]];
  const util = [['Component', 'Area (sq ft)', '% of land'], ...UT.map(([k, l]) => [l, Math.round(u[k]), ((u[k] / u.total) * 100).toFixed(1) + '%']), ['Total land', Math.round(u.total), '100%']];
  const T = { inventory: ['Plot Inventory', invRows()], sales: ['Sales Report', [...summary, [], ...sales]], util: ['Land Utilization', util] }, [title, rows] = T[tab], data = rows.filter((r) => r.length);
  return (
    <div>
      <PageHead title="Reports" sub="Professional exports for owners, banks and partners">
        <Tabs value={tab} onChange={setTab} items={[['inventory', 'Plot inventory'], ['sales', 'Sales'], ['util', 'Land utilization']]} />
        <Button onClick={() => exportRows('csv', title, data)}><Icon n="down" s={15} />CSV</Button><Button onClick={() => exportRows('xls', title, data)}>Excel</Button><Button v="pri" onClick={() => exportRows('pdf', title, data)}>PDF</Button>
      </PageHead>
      {tab === 'util' && <Card className="mb-3"><UtilBar u={u} /></Card>}
      {tab === 'sales' && <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4"><Kpi label="Revenue" value={short(st.sales)} color="#8b5cf6" /><Kpi label="Collected" value={short(st.collected)} color="#22c55e" /><Kpi label="Outstanding" value={short(st.outstanding)} color="#ef4444" /><Kpi label="Sold / Booked" value={`${st.counts.Sold} / ${st.counts.Booked}`} color="#3b82f6" /></div>}
      <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[700px] text-sm"><thead><tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-400">{data[0].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead><tbody>{data.slice(1).map((r, i) => <tr key={i} className="border-b border-slate-100">{r.map((c, j) => <td key={j} className="px-3 py-1.5">{String(c ?? '')}</td>)}</tr>)}</tbody></table></div>
    </div>
  );
}
