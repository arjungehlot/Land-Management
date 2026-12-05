import React, { useEffect, useRef } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, inr, short, num, fdate, api, toast, modal, canEdit, isAdmin, derive, plotById, savePlot, statusFlow, editPlotModal, splitModal, resizeModal, addPayment, delPayment, today, notify, confirmBox } from '../lib/store.js';
import { drawMini, surroundings, plotHistory, plotMetrics, printPlot, neighbours } from '../lib/plotinfo.js';
import { aiOn, plotFacts, projectContext } from '../lib/aiContext.js';
import { openAiText, LANGS } from './AiPanel.jsx';
import { Icon, Button, StatusBadge, Chip, Avatar, Empty, Tabs, cx, THead } from './ui.jsx';

const Kv = ({ k, v, className = '' }) => <div className={className}><div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{k}</div><div className="text-[13.5px] font-semibold text-slate-800">{v}</div></div>;
const Sec = ({ children }) => <div className="mb-1.5 mt-3 flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-400"><i className="h-3 w-1 rounded bg-gold-500" />{children}<i className="h-px flex-1 bg-slate-200" /></div>;
const Box = ({ children, className = '' }) => <div className={cx('rounded-lg border border-slate-200 bg-white p-2.5', className)}>{children}</div>;

function MiniMap({ p }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) drawMini(ref.current, p); });
  return <canvas ref={ref} className="w-full rounded-xl border border-slate-200" />;
}

// ----------------------------------------------------------- neighbours ----
export function Neighbours({ p, onOpen, publicView }) {
  const list = neighbours(p), people = list.filter((x) => x.plot.buyer?.name);
  const domains = {}; people.forEach((x) => { const d = x.plot.buyer.domain || 'Other'; domains[d] = (domains[d] || 0) + 1; });
  return (
    <div>
      {people.length > 0 && <div className="mb-2.5 flex flex-wrap gap-1.5">{Object.entries(domains).map(([d, n]) => <Chip key={d} className="border-brand-200 bg-brand-50 text-brand-800">{n} · {d}</Chip>)}</div>}
      <div className="grid gap-1.5 sm:grid-cols-2">
        {list.map((x) => {
          const b = x.plot.buyer, o = x.plot;
          return (
            <button key={o.id} onClick={() => onOpen?.(o.id)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left transition hover:border-brand-300 hover:shadow-sm">
              {b?.name ? <Avatar name={b.name} size={32} /> : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-dashed border-slate-300 text-slate-300"><Icon n="user" s={14} /></span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><b className="truncate text-[13px] text-slate-900">{b?.name || 'Plot not sold yet'}</b><span className="ml-auto text-[11px] font-semibold text-slate-400">{o.plotNumber}</span></div>
                {b?.name ? <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><Icon n="briefcase" s={12} />{b.occupation || 'Occupation not shared'}</span>{b.domain && <span className="rounded bg-slate-100 px-1.5 py-px text-[10.5px] font-semibold text-slate-600">{b.domain}</span>}{b.city && <span className="inline-flex items-center gap-1"><Icon n="pin" s={12} />{b.city}</span>}</div>
                  : <div className="mt-0.5 text-xs text-slate-400">{o.status} · {num(o.area)} sq ft</div>}
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400"><span>{x.side}</span><span>·</span><span>{x.relation}</span>{b?.name && <><span>·</span><StatusBadge s={o.status} /></>}</div>
              </div>
            </button>
          );
        })}
        {!list.length && <Empty>No neighbouring plots found.</Empty>}
      </div>
      {!publicView && people.length > 0 && <p className="mt-2 text-[11px] leading-snug text-slate-400">Share neighbour details with customers only with the owner's consent. Public link shows first name + profession only, and only if enabled in Settings.</p>}
    </div>
  );
}

// -------------------------------------------------------------- tabs -------
function Overview({ p, d, can }) {
  const m = plotMetrics(p), sv = surroundings(p), nb = neighbours(p), ic = { road: 'Road', plot: 'Plot', amenity: 'Amenity', edge: 'Boundary' };
  const open = (id) => { S.sel = id; notify(); };
  return (
    <div>
      <div className="grid grid-cols-3 gap-2">{[['grid', num(p.area, 1), 'sq ft'], ['ruler', `${m.w} × ${m.h}`, 'feet'], ['sat', p.facing, 'facing']].map(([i, v, l]) => (
        <div key={l} className="rounded-lg border border-slate-200 bg-white p-1.5 text-center shadow-sm"><span className="mx-auto mb-0.5 grid h-6 w-6 place-items-center rounded-lg bg-gradient-to-br from-gold-400 to-gold-600 text-white"><Icon n={i} s={15} /></span><b className="block text-[15px] text-slate-900">{v}</b><span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{l}</span></div>))}</div>
      <div className="mt-2 grid items-start gap-x-3 md:grid-cols-2"><div><MiniMap p={p} /><Sec>Size & shape</Sec><Box><div className="grid grid-cols-2 gap-x-3 gap-y-2"><Kv k="Area (sq yd)" v={num(m.sqyd, 1)} /><Kv k="Area (sq m)" v={num(m.sqm, 1)} /><Kv k="Perimeter" v={num(m.perim, 1) + ' ft'} /><Kv k="Shape" v={`${m.shape} · ${m.ratio}:1`} /></div></Box></div><div><div className="-mt-3"><Sec>Location</Sec></div><Box><div className="grid grid-cols-2 gap-x-3 gap-y-2"><Kv k="Plot no" v={p.plotNumber} /><Kv k="Block / row" v={`${p.block} / ${p.row || '—'}`} /><Kv k="Road facing" v={p.roadFacing} /><Kv k="Corner plot" v={p.corner ? 'Yes ◆' : 'No'} /><Kv k="Owner (land)" v={p.owner || '—'} /></div></Box><Sec>Pricing</Sec><Box><div className="grid grid-cols-2 gap-x-3 gap-y-2"><Kv k="Rate" v={inr(p.pricePerSqFt) + ' / sq ft'} /><Kv k="Rate / sq yd" v={inr(p.pricePerSqFt * 9)} /><Kv k="Total price" v={inr(d.total)} /><Kv k="Discount" v={inr(p.discount)} /><Kv k="Final price" v={<span className="text-gold-600">{inr(d.final)}</span>} /><Kv k="Paid / balance" v={`${short(d.paid)} / ${short(d.remaining)}`} /></div></Box></div></div>
      <Sec>Neighbours · who lives around this plot</Sec><Neighbours p={p} onOpen={open} />
      <div className="grid items-start gap-x-3 md:grid-cols-2"><div><Sec>What is around this plot</Sec><div className="space-y-1">{sv.sides.map((x) => <div key={x.name} className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px]"><span className="font-semibold text-slate-400">{x.name} · {ic[x.kind]}</span><b className="text-right font-semibold text-slate-700">{x.text}</b></div>)}</div>
      </div><div><Sec>Distances</Sec><div className="flex flex-wrap gap-1.5">{sv.near.slice(0, 4).map((x) => <Chip key={x.name}>{x.name} · {x.d} ft</Chip>)}{sv.gates.map((x, i) => <Chip key={i}>{x.type === 'entry' ? 'Entry gate' : 'Exit gate'} · {x.d} ft</Chip>)}</div></div></div>
      <Sec>3D features</Sec>
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={!!p.wall} disabled={!can} onChange={(e) => savePlot(p.id, { wall: e.target.checked }).then(() => toast(e.target.checked ? 'Boundary wall added' : 'Wall removed'))} />Boundary wall</label>
        <select disabled={!can} value={p.house || ''} onChange={(e) => savePlot(p.id, { house: e.target.value || null, houseBuilt: !!e.target.value }).then(() => toast(e.target.value ? 'House added' : 'House removed'))} className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm">{[['', 'House not built'], ['villa', 'House built · Villa'], ['bungalow', 'House built · Bungalow'], ['modern', 'House built · Modern']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {p.notes && <><Sec>Notes</Sec><p className="text-sm text-slate-600">{p.notes}</p></>}
    </div>
  );
}
function BuyerTab({ p, d }) {
  if (!p.buyer) return <Empty>Not assigned to a buyer yet.<br />Use <b>Reserve</b> or <b>Book</b> below.</Empty>;
  const b = p.buyer;
  return (
    <div>
      <div className="mb-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"><Avatar name={b.name} size={48} /><div><b className="text-slate-900">{b.name}</b><div className="text-xs text-slate-500">{b.occupation || 'Occupation —'}{b.domain ? ` · ${b.domain}` : ''}</div><div className="text-xs text-slate-400">{b.city || ''}</div></div></div>
      <Box><div className="grid grid-cols-2 gap-3"><Kv k="Phone" v={b.phone} /><Kv k="Email" v={b.email || '—'} /><Kv k="Sales person" v={p.sales?.salesPerson || '—'} /><Kv k="Booking date" v={fdate(p.sales?.bookingDate)} /><Kv k="Agreement date" v={fdate(p.sales?.agreementDate)} /><Kv k="Sale date" v={fdate(p.sales?.saleDate)} /><Kv k="Booking amount" v={inr(p.sales?.bookingAmount)} /></div></Box>
      <Sec>Payment</Sec><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><i className="block h-full bg-emerald-500" style={{ width: Math.min(100, (d.paid / (d.final || 1)) * 100) + '%' }} /></div>
      <Box className="mt-2"><div className="grid grid-cols-2 gap-3"><Kv k="Total" v={inr(d.final)} /><Kv k="Paid" v={inr(d.paid)} /><Kv k="Remaining" v={<span className="text-red-600">{inr(d.remaining)}</span>} /><Kv k="Status" v={d.payStatus} /></div></Box>
    </div>
  );
}
function PayTab({ p, d, can }) {
  const pays = S.payments.filter((x) => x.plotId === p.id).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  const add = () => modal({ title: `Add payment · ${p.plotNumber}`, fields: [{ name: 'amount', label: 'Amount (₹)', type: 'number', value: Math.min(d.remaining, 100000), req: true }, { name: 'paymentDate', label: 'Date', type: 'date', value: today() }, { name: 'paymentMethod', label: 'Method', type: 'select', options: ['UPI', 'Bank Transfer', 'Cheque', 'Cash', 'Card'] }, { name: 'reference', label: 'Reference / Txn id' }, { name: 'notes', label: 'Notes', full: true }], onOk: async (v) => { await addPayment(p.id, v); toast('Payment recorded'); } });
  return (
    <div>
      <Box><div className="grid grid-cols-2 gap-3"><Kv k="Final price" v={inr(d.final)} /><Kv k="Paid" v={inr(d.paid)} /><Kv k="Remaining" v={inr(d.remaining)} /><Kv k="Status" v={d.payStatus} /></div></Box>
      <div className="my-3"><Button v="gold" size="sm" disabled={!can} onClick={add}><Icon n="plus" s={13} />Add payment</Button></div>
      <table className="w-full text-sm"><THead cols={['Date', 'Method', { t: 'Amount', num: true }, '']} /><tbody>{pays.map((x) => <tr key={x.id} className="border-b border-slate-100"><td className="px-3 py-2">{fdate(x.paymentDate)}<div className="text-xs text-slate-400">{x.notes || x.reference}</div></td><td className="px-3">{x.paymentMethod}</td><td className="px-3 text-right font-semibold">{inr(x.amount)}</td><td>{isAdmin() && <button className="text-xs text-red-500" onClick={() => delPayment(x.id, p.id)}>✕</button>}</td></tr>)}{!pays.length && <tr><td colSpan={4}><Empty>No payments</Empty></td></tr>}</tbody></table>
    </div>
  );
}
function DocsTab({ p, can }) {
  const [t, setT] = React.useState('Agreement');
  const up = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { const u = await api.post('/upload', { name: f.name, data: r.result.split(',')[1] }); await savePlot(p.id, { documents: [...(p.documents || []), { name: u.name, url: u.url, size: u.size, type: t, date: new Date().toISOString() }] }, { undo: false }); toast('Document attached'); }; r.readAsDataURL(f); };
  return (
    <div>
      <div className="mb-3 flex gap-2"><select value={t} onChange={(e) => setT(e.target.value)} className="flex-1 rounded-lg border border-slate-200 px-2 py-2 text-sm">{['Agreement', 'Registry document', 'Payment receipt', 'Buyer document'].map((x) => <option key={x}>{x}</option>)}</select><label className={cx('inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold', !can && 'pointer-events-none opacity-40')}><Icon n="plus" s={13} />Upload<input type="file" hidden onChange={up} /></label></div>
      {(p.documents || []).map((x, i) => <div key={i} className="flex items-center gap-3 border-b border-slate-100 py-2"><Icon n="file" s={16} /><div className="flex-1"><a href={x.url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-700">{x.name}</a><div className="text-xs text-slate-400">{x.type} · {fdate(x.date)}</div></div><button className="text-xs text-red-500" onClick={() => savePlot(p.id, { documents: p.documents.filter((_, k) => k !== i) }, { undo: false })}>✕</button></div>)}
      {!(p.documents || []).length && <Empty>No documents attached</Empty>}
    </div>
  );
}
function HistTab({ p }) {
  const hs = plotHistory(p);
  return hs.length ? <div>{hs.map((x, i) => <div key={i} className="border-b border-slate-100 py-2.5"><b className="text-sm">{x.action}</b> <span className="text-xs text-slate-400">· {x.user} · {new Date(x.at).toLocaleString('en-IN')}</span>{x.changes && <div className="mt-0.5 text-xs text-slate-500">{x.changes}</div>}</div>)}</div> : <Empty>No changes recorded yet.</Empty>;
}

// --------------------------------------------------------------- panel ----
export default function PlotPanel({ onClose, onMerge, className = '', fixed = false }) {
  useStore();
  const p = plotById(S.sel); if (!p) return null;
  const d = derive(p), can = canEdit(), st = p.status, adm = isAdmin(), tab = S.ptab;
  const A = (s, t, v = 'soft') => <Button key={s} v={v} size="sm" disabled={!can} className="flex-1" onClick={() => statusFlow(p.id, s)}>{t}</Button>;
  const foot = { Available: [A('Reserved', 'Reserve plot', 'pri'), A('Booked', 'Book plot', 'gold'), A('Sold', 'Mark as sold')], Reserved: [A('Booked', 'Book plot', 'gold'), A('Sold', 'Mark as sold'), A('Available', 'Release')], 'Under Negotiation': [A('Reserved', 'Reserve plot', 'pri'), A('Booked', 'Book plot', 'gold'), A('Available', 'Release')], Booked: [A('Sold', 'Mark as sold', 'pri'), A('Available', 'Release')], Sold: [], Hold: [A('Available', 'Release', 'pri')], Blocked: [A('Available', 'Unblock', 'pri')] }[st] || [];
  return (
    <aside className={cx(fixed ? 'fixed inset-y-0 right-0 z-[60] max-w-[580px]' : 'absolute inset-y-0 right-0 z-20 max-w-[580px]', 'flex w-full flex-col border-l border-slate-200 bg-white shadow-[-12px_0_40px_-12px_rgba(16,40,24,.25)] max-sm:fixed max-sm:z-[60] max-sm:max-w-none', className)}>
      <div className="border-b border-slate-100 bg-gradient-to-br from-brand-50 via-white to-gold-50/40 px-4 pb-2 pt-2">
        <div className="flex items-center gap-2"><h2 className="font-display text-xl font-semibold text-slate-900">{p.plotNumber}</h2><StatusBadge s={st} /><button onClick={onClose} className="ml-auto grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200"><Icon n="x" s={15} /></button></div>
        <div className="mt-1 flex flex-wrap items-center gap-1"><Chip>Block {p.block}</Chip><Chip>{p.roadFacing} road</Chip>{p.corner && <Chip className="border-gold-400/50 bg-gold-50 text-gold-600">◆ Corner plot</Chip>}<span className="ml-auto font-display text-lg font-semibold text-brand-800">{inr(d.final)} <small className="font-sans text-[11px] font-normal text-slate-400">@ {inr(p.pricePerSqFt)}/sq ft</small></span></div>
      </div>
      <div className="flex-1 overflow-auto bg-slate-50/60 px-3 pb-2.5">
        <div className="sticky top-0 z-10 -mx-3 mb-2 border-b border-slate-200 bg-slate-50/95 px-3 py-1 backdrop-blur"><Tabs value={tab} onChange={(k) => { S.ptab = k; notify(); }} items={[['details', 'Overview'], ['sales', 'Buyer'], ['pay', 'Payments'], ['docs', 'Docs'], ['hist', 'History']]} /></div>
        {tab === 'details' && <Overview p={p} d={d} can={can} />}{tab === 'sales' && <BuyerTab p={p} d={d} />}{tab === 'pay' && <PayTab p={p} d={d} can={can} />}{tab === 'docs' && <DocsTab p={p} can={can} />}{tab === 'hist' && <HistTab p={p} />}
      </div>
      <div className="border-t border-slate-200 bg-white px-3 py-2 shadow-[0_-8px_20px_-12px_rgba(16,40,24,.2)]">
        {foot.length > 0 && <div className="flex gap-2">{foot.slice(0, 2)}</div>}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {foot.slice(2)}
          <Button size="sm" disabled={!can} onClick={() => editPlotModal(p.id)}><Icon n="edit" s={13} />Edit</Button>
          {adm && st === 'Available' && <><Button size="sm" onClick={() => splitModal(p.id)}>Split</Button><Button size="sm" onClick={() => resizeModal(p.id)}>Resize</Button><Button size="sm" onClick={() => onMerge?.(p.id)}>Merge</Button></>}
          <Button size="sm" onClick={() => printPlot(p)}><Icon n="file" s={13} />Print</Button>
          {aiOn() && <Button size="sm" onClick={() => openAiText({ title: 'AI listing · Plot ' + p.plotNumber, task: 'listing', langs: LANGS.slice(0, 2), body: { plot: plotFacts(p), project: { name: S.project.name, address: S.project.location?.address } } })}><Icon n="magic" s={13} />AI listing</Button>}
          {can && <select value="" onChange={(e) => e.target.value && statusFlow(p.id, e.target.value)} className="min-w-[110px] flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600"><option value="">Set status…</option>{E.STATUS_LIST.filter((s) => s !== st).map((s) => <option key={s}>{s}</option>)}</select>}
        </div>
      </div>
    </aside>
  );
}
