import { S, stats, derive, api, toast } from './store.js';

export const aiOn = () => !!S.config?.aiEnabled;
// one AI call through the server (key stays on the server)
export async function ai(task, body) {
  if (!aiOn()) { toast('AI is not set up – add AI_API_KEY to the .env file and restart the server', true); throw new Error('AI off'); }
  return api.post('/ai/' + task, body);
}
const mon = (s) => (s ? String(s).slice(0, 7) : '');
// compact, privacy-light summary of the open project for the AI (no phone numbers / emails)
export function projectContext() {
  const st = stats(), p = S.project, blocks = {}, face = {}, ms = {};
  for (const x of S.plots) {
    const b = (blocks[x.block] ||= { plots: 0, sold: 0, booked: 0, reserved: 0, available: 0, rate: 0 }); b.plots++; b.rate += x.pricePerSqFt;
    if (x.status === 'Sold') b.sold++; else if (x.status === 'Booked') b.booked++; else if (x.status === 'Reserved') b.reserved++; else if (x.status === 'Available') { b.available++; face[x.facing] = (face[x.facing] || 0) + 1; }
    if (['Sold', 'Booked'].includes(x.status)) { const k = mon(x.sales?.bookingDate); if (k) ms[k] = (ms[k] || 0) + 1; }
  }
  for (const b of Object.values(blocks)) b.avgRate = Math.round(b.rate / b.plots), delete b.rate;
  const leads = {}, src = {}; for (const l of S.leads) { leads[l.status] = (leads[l.status] || 0) + 1; src[l.source] = (src[l.source] || 0) + 1; }
  const dues = S.plots.filter((x) => ['Sold', 'Booked'].includes(x.status)).map((x) => ({ plot: x.plotNumber, ...(({ final, paid, remaining }) => ({ total: final, paid, due: remaining }))(derive(x)) })).filter((x) => x.due > 0).sort((a, b) => b.due - a.due).slice(0, 8);
  return { project: p.name, address: p.location?.address, landSqFt: Math.round(st.land), plots: st.total, byStatus: st.counts, salesValueRs: st.sales, collectedRs: st.collected, outstandingRs: st.outstanding, blocks, availableByFacing: face, bookingsByMonth: Object.fromEntries(Object.entries(ms).sort().slice(-8)), leadsByStatus: leads, leadSources: src, topDues: dues, today: new Date().toISOString().slice(0, 10) };
}
export const plotFacts = (x) => { const d = derive(x); return { plotNumber: x.plotNumber, block: x.block, areaSqFt: Math.round(x.area), sizeFt: `${Math.round(x.width)} x ${Math.round(x.length)}`, facing: x.facing, roadFacing: x.roadFacing, cornerPlot: !!x.corner, ratePerSqFt: x.pricePerSqFt, totalPriceRs: d.final, status: x.status }; };
