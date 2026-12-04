import React, { useEffect, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, inr, api, notify, toast } from '../lib/store.js';
import Plan2D from '../components/Plan2D.jsx';
import { Neighbours } from '../components/PlotPanel.jsx';
import { StatusBadge, Button, Icon, Input, Field, Chip } from '../components/ui.jsx';

// Customer-facing page: /project/<slug>. No login, no private buyer data (neighbours only if the owner allows it).
export default function PublicView({ slug }) {
  useStore(); const [err, setErr] = useState(''), [ready, setReady] = useState(false), [sel, setSel] = useState(null), [form, setForm] = useState({ name: '', phone: '', visitDate: '' }), [sent, setSent] = useState(false);
  useEffect(() => { api.get('/public/' + slug).then((d) => { Object.assign(S, { project: d.project, plots: d.plots, roads: d.roads, amenities: d.amenities, features: d.features || [] }); setReady(true); notify(); }).catch(() => setErr('This project link is not available.')); }, [slug]);
  if (err) return <div className="grid min-h-screen place-items-center text-slate-500">{err}</div>;
  if (!ready) return <div className="grid min-h-screen place-items-center text-slate-400">Loading…</div>;
  const p = S.project, pl = S.plots.find((x) => x.id === sel), av = S.plots.filter((x) => x.status === 'Available').length;
  const host = { data: () => ({ project: p, boundary: p.boundary, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: p.layout?.gates || [] }), filterSet: () => null, selected: () => sel, tool: () => 'select', multi: () => new Set(), showHouses: () => p.settings?.showHouses !== false, showTrees: () => true, onSelect: (id) => { setSel(id); notify(); } };
  const send = async () => { if (!form.name || !form.phone) return toast('Enter your name and phone', true); try { await fetch(`/api/public/${slug}/callback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, plotId: sel }) }); setSent(true); } catch { toast('Could not send', true); } };
  return (
    <div className="min-h-screen bg-paper text-slate-800">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-700 text-white"><Icon n="map" s={18} /></span><div><h1 className="font-display text-xl font-semibold leading-tight">{p.name}</h1><div className="flex items-center gap-1 text-xs text-slate-500"><Icon n="pin" s={12} />{p.location?.address || 'Residential plotted development'}</div></div><div className="ml-auto flex gap-2 text-xs"><Chip><b className="mr-1">{S.plots.length}</b>plots</Chip><Chip className="border-green-200 bg-green-50 text-green-700"><b className="mr-1">{av}</b>available</Chip></div></div></header>
      <main className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-[1fr_380px]">
        <div className="h-[70vh] min-h-[420px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><Plan2D host={host} fitKey={slug} /></div>
        <aside className="space-y-3">
          {pl ? <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2"><h2 className="font-display text-2xl font-semibold">Plot {pl.plotNumber}</h2><StatusBadge s={pl.status} /></div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">{[['Area', num(pl.area) + ' ft²'], ['Size', `${num(pl.width)}×${num(pl.length)} ft`], ['Facing', pl.facing]].map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 p-2"><div className="text-[10px] uppercase text-slate-400">{k}</div><b>{v}</b></div>)}</div>
            <div className="mt-3 font-display text-2xl font-semibold text-brand-800">{inr(pl.finalPrice || pl.totalPrice)}</div>
            {pl.corner && <Chip className="mt-2 border-gold-400/50 bg-gold-50 text-gold-600">◆ Corner plot</Chip>}
            <h3 className="mb-2 mt-4 text-xs font-bold uppercase tracking-wider text-slate-400">Your neighbours</h3>
            {p.settings?.shareNeighbours ? <Neighbours p={pl} publicView onOpen={(id) => setSel(id)} /> : <div className="text-sm text-slate-400">Neighbour details are not shared for this project.</div>}
          </div> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Tap any plot on the plan to see its size, price and who your neighbours would be.</div>}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {sent ? <div className="py-4 text-center text-sm text-brand-700">Thank you! Our team will call you shortly.</div> : <div className="space-y-2.5">
              <h3 className="font-display text-lg font-semibold">Request a call or site visit</h3>
              <Field label="Your name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="Preferred visit date (optional)"><Input type="date" value={form.visitDate} onChange={(e) => setForm({ ...form, visitDate: e.target.value })} /></Field>
              <Button v="pri" className="w-full" onClick={send}>Send request</Button></div>}
          </div>
        </aside>
      </main>
    </div>
  );
}
