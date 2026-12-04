import React, { useEffect, useRef, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, loadProject, emit, isAdmin } from '../lib/store.js';
import { layoutDocs } from '../lib/pricing.js';
import { Button, Card, Icon, PageHead, Field, Input, Empty } from '../components/ui.jsx';
import { go } from '../lib/router.js';

// draw every detected plot, so the user can check the PDF was read correctly before creating the land
function paint(cv, R) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
  const xs = R.boundary.map((p) => p.x), ys = R.boundary.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((W - 24) / (x1 - x0), (H - 24) / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = H - (H - (y1 - y0) * s) / 2, P = (p) => [ox + (p.x - x0) * s, oy - (p.y - y0) * s];
  c.beginPath(); R.boundary.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#eef2ea'; c.fill(); c.strokeStyle = '#c9962c'; c.lineWidth = 1.5; c.stroke();
  for (const p of R.plots) { c.beginPath(); E.plotCorners(p).forEach((q, i) => { const [x, y] = P(q); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#34a853'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.4; c.stroke(); }
}

export default function ImportPdf() {
  useStore();
  const [st, setSt] = useState('idle'), [R, setR] = useState(null), [file, setFile] = useState(null), [f, setF] = useState({ name: '', address: '', basePrice: 1850 }), [busy, setBusy] = useState(false), [drag, setDrag] = useState(false), cv = useRef(null), inp = useRef(null);
  useEffect(() => { if (R && cv.current) { paint(cv.current, R); const on = () => paint(cv.current, R); addEventListener('resize', on); return () => removeEventListener('resize', on); } }, [R]);
  if (!isAdmin()) return <Card><Empty>Only Admin can import a layout. Switch the user (top right) to “Admin”.</Empty></Card>;

  const read = async (fl) => {
    if (!fl) return; if (!/\.pdf$/i.test(fl.name)) return toast('Please choose a PDF file', true);
    setFile(fl); setSt('reading'); setR(null); setF((v) => ({ ...v, name: v.name || fl.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() }));
    try {
      const r = await fetch('/api/import/pdf', { method: 'POST', headers: { 'content-type': 'application/pdf', 'x-user-id': S.user?.id || '' }, body: fl, signal: AbortSignal.timeout(300000) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText);
      setR(j); setSt('ready');
    } catch (e) { toast(e.message, true); setSt('idle'); }
  };

  const create = async () => {
    if (!R) return; setBusy(true);
    try {
      const base = +f.basePrice || 1850, plots = R.plots.map((p) => ({ ...p, id: E.uid('plt') })), total = Math.round(plots.reduce((a, p) => a + p.area, 0));
      const L = { plots, roads: [], amenities: [], gates: [], score: 0, breakdown: {}, stats: { plots: plots.length, plotArea: total }, summary: `Imported from ${file?.name || 'PDF'}` };
      const doc = { name: f.name || 'Imported layout', unit: 'sqft', customFactor: 1, owner: S.user.name, location: { address: f.address, lat: null, lng: null, geo: null }, totalArea: total, boundary: R.boundary, northDirection: 0, surroundings: { north: '', south: '', east: '', west: '' }, settings: { ...E.DEFAULTS, wall: false, showHouses: false, basePrice: base, trees: false, shareNeighbours: true, imported: true }, layout: null };
      const np = await api.post('/projects', doc);
      await api.post(`/projects/${np.id}/layout`, { ...layoutDocs(L, np.id, base, S.user.name), backupName: 'Imported from PDF' });
      await loadProject(np.id); emit('layout'); toast(`${doc.name}: ${plots.length} plots created from the PDF`); go('workspace');
    } catch { setBusy(false); }
  };

  return (
    <div>
      <PageHead title="Import layout from PDF" sub="Upload your architect’s layout PDF — plots are read automatically and become a 2D and 3D plan you can manage"><Button onClick={() => go('lands')}>← Lands</Button></PageHead>
      {st !== 'ready' && (
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); read(e.dataTransfer.files[0]); }}
          className={'grid place-items-center rounded-2xl border-2 border-dashed bg-white px-6 py-16 text-center transition ' + (drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300')}>
          {st === 'reading' ? (
            <div><div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-brand-600" /><div className="font-display text-lg">Reading {file?.name}…</div><div className="mt-1 text-sm text-slate-500">Finding plot numbers, sizes and boundaries. Large layouts take up to a minute.</div></div>
          ) : (
            <div>
              <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon n="file" s={26} /></div>
              <div className="font-display text-xl">Drop the layout PDF here</div>
              <div className="mx-auto mt-1 max-w-md text-sm text-slate-500">Works with CAD / architect PDFs where plot numbers and sizes are real text and plot lines are vector drawings. Scanned images can’t be read.</div>
              <input ref={inp} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => read(e.target.files[0])} />
              <Button v="pri" className="mt-5" onClick={() => inp.current.click()}><Icon n="plus" s={15} />Choose PDF</Button>
            </div>
          )}
        </div>
      )}
      {st === 'ready' && R && (
        <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
          <Card title="Detected plan" sub={`${num(R.plots.length)} plots · ${R.blocks} blocks`} pad={false}><canvas ref={cv} className="block h-[calc(100vh-15rem)] min-h-[360px] w-full" /></Card>
          <div className="space-y-3">
            <Card title="Create land">
              <div className="space-y-2.5">
                <Field label="Land / project name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Address (optional)"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Agra – Fatehabad Road" /></Field>
                <Field label="Base price ₹ / sq ft"><Input type="number" value={f.basePrice} onChange={(e) => setF({ ...f, basePrice: e.target.value })} /></Field>
                <Button v="pri" className="w-full justify-center" disabled={busy} onClick={create}>{busy ? 'Creating…' : `Create ${num(R.plots.length)} plots`}</Button>
                <Button className="w-full justify-center" onClick={() => { setSt('idle'); setR(null); }}>Choose another PDF</Button>
              </div>
            </Card>
            <Card title="What was read">
              <div className="space-y-1 text-sm text-slate-600">
                <div className="flex justify-between"><span>Plots found</span><b>{num(R.plots.length)}</b></div>
                <div className="flex justify-between"><span>Total plot area</span><b>{num(Math.round(R.plots.reduce((a, p) => a + p.area, 0)))} sq ft</b></div>
                <div className="flex justify-between"><span>Drawing scale</span><b>{R.scale.toFixed(3)} pt / ft</b></div>
                <div className="pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Most common sizes</div>
                <div className="flex flex-wrap gap-1.5">{R.sizes.map(([k, n]) => <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{k} ft <b>×{n}</b></span>)}</div>
              </div>
            </Card>
            <Card title="Please check">
              <ul className="space-y-1.5 text-xs text-amber-800">{R.warnings.map((w, i) => <li key={i} className="rounded-lg bg-amber-50 p-2">⚠ {w}</li>)}</ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
