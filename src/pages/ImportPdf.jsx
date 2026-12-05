import React, { useEffect, useRef, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, loadProject, emit, isAdmin } from '../lib/store.js';
import { layoutDocs } from '../lib/pricing.js';
import { Button, Card, Icon, PageHead, Field, Input, Empty } from '../components/ui.jsx';
import { go } from '../lib/router.js';
import { loadImage, loadPdfAsImage, detectCells, buildPlots, readNumbers } from '../lib/imageLayout.js';
import { aiOn } from '../lib/aiContext.js';
import { finishLayout } from '../lib/layoutFinish.js';

// draw every detected plot, so the user can check the PDF was read correctly before creating the land
function paint(cv, R) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
  const xs = R.boundary.map((p) => p.x), ys = R.boundary.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), s = Math.min((W - 24) / (x1 - x0), (H - 24) / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = H - (H - (y1 - y0) * s) / 2, P = (p) => [ox + (p.x - x0) * s, oy - (p.y - y0) * s];
  c.beginPath(); R.boundary.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#eef2ea'; c.fill(); cv.__t = { x0, y0, s, ox, oy }; c.strokeStyle = '#c9962c'; c.lineWidth = 1.5; c.stroke();
  for (const p of R.plots) { c.beginPath(); E.plotCorners(p).forEach((q, i) => { const [x, y] = P(q); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#34a853'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 0.4; c.stroke(); }
}

// "Invalid JSON" = the page is new but the server still runs the old code (it tries to parse the picture/PDF as JSON)
const friendly = (m) => (/invalid json/i.test(m || '') ? 'Your server is still running the old version. Close it, start it again (node server.js / start.bat) and press Ctrl+F5 in the browser.' : m);

export default function ImportPdf() {
  useStore();
  const [st, setSt] = useState('idle'), [R, setR] = useState(null), [file, setFile] = useState(null), [f, setF] = useState({ name: '', address: '', basePrice: 1850 }), [busy, setBusy] = useState(false), [img, setImg] = useState(null), [opt, setOpt] = useState({ plotW: 30, plotD: 60, unit: 'ft', ai: true }), [prog, setProg] = useState(''), [drag, setDrag] = useState(false), cv = useRef(null), inp = useRef(null);
  useEffect(() => { if (R && cv.current) { paint(cv.current, R); const on = () => paint(cv.current, R); addEventListener('resize', on); return () => removeEventListener('resize', on); } }, [R]);
  if (!isAdmin()) return <Card><Empty>Only Admin can import a layout. Switch the user (top right) to “Admin”.</Empty></Card>;

  // click a wrongly detected shape (legend box, road piece …) to remove it
  const inPoly = (x, y, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].y > y) !== (q[j].y > y) && x < ((q[j].x - q[i].x) * (y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) c = !c; return c; };
  const removeAt = (e) => {
    const t = cv.current?.__t; if (!t || !R) return; const b = cv.current.getBoundingClientRect(), x = t.x0 + (e.clientX - b.left - t.ox) / t.s, y = t.y0 + (t.oy - (e.clientY - b.top)) / t.s;
    const hit = R.plots.find((p) => inPoly(x, y, E.plotCorners(p))); if (!hit) return;
    const plots = R.plots.filter((p) => p !== hit), F = img ? finishLayout(plots, { grow: 1.5 }) : null;
    setR({ ...R, plots, ...(F ? { boundary: F.boundary, sizes: F.sizes, blocks: F.blocks } : {}) }); toast(`Removed ${hit.plotNumber}`);
  };
  const hdr = { 'x-user-id': S.user?.id || '' };
  const nameOf = (fl) => (fl.name || 'Pasted image').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim();
  const fromImage = async (im, o) => {      // picture -> plots (runs in the browser)
    setSt('reading'); setProg('Finding plots in the picture…'); await new Promise((r) => setTimeout(r, 30));
    try {
      const { cells, note } = detectCells(im); if (!cells.length) throw new Error(note);
      let labels = null, read = 0;
      if (o.ai && aiOn()) { try { setProg('Reading plot numbers with AI…'); labels = await readNumbers(im, cells, hdr, (d, n) => setProg(`Reading plot numbers with AI… ${d}/${n}`)); read = labels.size; } catch (e) { toast('AI could not read the numbers: ' + friendly(e.message), true); } }
      const out = buildPlots(cells, im.h, { plotW: +o.plotW || 30, plotD: +o.plotD || 60, unit: o.unit, labels, labelsRead: read }); setR(out); setSt('ready');
    } catch (e) { toast(friendly(e.message), true); setSt(R ? 'ready' : 'idle'); }
  };
  const read = async (fl) => {
    if (!fl) return; const isPdf = fl.type === 'application/pdf' || /\.pdf$/i.test(fl.name || '');
    setFile(fl); setR(null); setF((v) => ({ ...v, name: v.name || nameOf(fl) }));
    if (!isPdf) { try { setSt('reading'); setProg('Opening picture…'); const im = await loadImage(fl); setImg(im); await fromImage(im, opt); } catch (e) { toast(friendly(e.message), true); setSt('idle'); } return; }
    setImg(null); setSt('reading'); setProg('Finding plot numbers, sizes and boundaries. Large layouts take up to a minute.');
    try {
      const r = await fetch('/api/import/pdf', { method: 'POST', headers: { ...hdr, 'content-type': 'application/pdf' }, body: fl, signal: AbortSignal.timeout(300000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 422) {      // no readable plot numbers in the PDF → draw the page and read it as a picture
        toast('No plot-number text in this PDF — reading the page as a picture instead (approximate).'); setProg('Drawing the PDF page…');
        const im = await loadPdfAsImage(fl); setImg(im); return await fromImage(im, opt);
      }
      if (!r.ok) throw new Error(j.error || r.statusText);
      setR(j); setSt('ready');
    } catch (e) { toast(friendly(e.message), true); setSt('idle'); }
  };
  // Ctrl+V anywhere on this page: copied picture (screenshot, from WhatsApp / browser / PDF viewer) or copied file
  const readRef = useRef(); readRef.current = read;
  useEffect(() => {
    const on = (e) => { if (/input|textarea/i.test(e.target?.tagName || '')) return; const it = [...(e.clipboardData?.items || [])].find((x) => x.kind === 'file' && (x.type.startsWith('image/') || x.type === 'application/pdf')); if (!it) return; e.preventDefault(); const fl = it.getAsFile(); if (fl) readRef.current(fl.name && fl.name !== 'image.png' ? fl : new File([fl], 'Pasted image.png', { type: fl.type })); };
    addEventListener('paste', on); return () => removeEventListener('paste', on);
  }, []);
  const pasteBtn = async () => {
    try { for (const it of await navigator.clipboard.read()) { const t = it.types.find((x) => x.startsWith('image/')); if (t) return read(new File([await it.getType(t)], 'Pasted image.png', { type: t })); } toast('No picture on the clipboard. Copy a picture first, or press Ctrl+V here.', true); }
    catch { toast('Press Ctrl+V on this page to paste the picture (the browser blocked button paste).', true); }
  };

  const create = async () => {
    if (!R) return; setBusy(true);
    try {
      const base = +f.basePrice || 1850, plots = R.plots.map((p) => ({ ...p, id: E.uid('plt') })), total = Math.round(plots.reduce((a, p) => a + p.area, 0));
      const L = { plots, roads: [], amenities: [], gates: [], score: 0, breakdown: {}, stats: { plots: plots.length, plotArea: total }, summary: `Imported from ${file?.name || 'file'}` };
      const doc = { name: f.name || 'Imported layout', unit: 'sqft', customFactor: 1, owner: S.user.name, location: { address: f.address, lat: null, lng: null, geo: null }, totalArea: total, boundary: R.boundary, northDirection: 0, surroundings: { north: '', south: '', east: '', west: '' }, settings: { ...E.DEFAULTS, wall: false, showHouses: false, basePrice: base, trees: false, shareNeighbours: true, imported: true }, layout: null };
      const np = await api.post('/projects', doc);
      await api.post(`/projects/${np.id}/layout`, { ...layoutDocs(L, np.id, base, S.user.name), backupName: img ? 'Imported from picture' : 'Imported from PDF' });
      await loadProject(np.id); emit('layout'); toast(`${doc.name}: ${plots.length} plots created from the import`); go('workspace');
    } catch { setBusy(false); }
  };

  return (
    <div>
      <PageHead title="Import layout" sub="Upload a layout PDF or picture — or paste a copied picture (Ctrl+V). Plots are read automatically and become a 2D and 3D plan you can manage"><Button onClick={() => go('lands')}>← Lands</Button></PageHead>
      {st !== 'ready' && (
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); read(e.dataTransfer.files[0]); }} tabIndex={0}
          className={'grid place-items-center rounded-2xl border-2 border-dashed bg-white px-6 py-16 text-center transition ' + (drag ? 'border-brand-500 bg-brand-50' : 'border-slate-300')}>
          {st === 'reading' ? (
            <div><div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-brand-600" /><div className="font-display text-lg">Reading {file?.name}…</div><div className="mt-1 text-sm text-slate-500">{prog}</div></div>
          ) : (
            <div>
              <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon n="file" s={26} /></div>
              <div className="font-display text-xl">Drop a layout PDF or picture here</div>
              <div className="mx-auto mt-1 max-w-lg text-sm text-slate-500"><b>Paste:</b> copy any layout picture (screenshot, WhatsApp, browser, PDF viewer) and press <kbd className="rounded border bg-slate-50 px-1">Ctrl</kbd>+<kbd className="rounded border bg-slate-50 px-1">V</kbd> on this page. <b>Pictures:</b> PNG, JPG, WebP, GIF, BMP, AVIF… <b>PDF:</b> CAD / architect PDFs are read exactly; pictures are read approximately.</div>
              <div className="mx-auto mt-4 flex max-w-lg flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-600">
                <span className="font-semibold">For pictures — typical plot size</span>
                <Input className="!w-16" type="number" value={opt.plotW} onChange={(e) => setOpt({ ...opt, plotW: e.target.value })} /><span>×</span><Input className="!w-16" type="number" value={opt.plotD} onChange={(e) => setOpt({ ...opt, plotD: e.target.value })} /><select className="rounded-lg border border-slate-200 bg-white px-1.5 py-1" value={opt.unit} onChange={(e) => setOpt({ ...opt, unit: e.target.value })}><option value="ft">ft</option><option value="m">m</option></select>
                <label className={'flex items-center gap-1.5 ' + (aiOn() ? '' : 'opacity-50')}><input type="checkbox" disabled={!aiOn()} checked={opt.ai && aiOn()} onChange={(e) => setOpt({ ...opt, ai: e.target.checked })} />Read plot numbers with AI{aiOn() ? '' : ' (add AI_API_KEY)'}</label>
              </div>
              <input ref={inp} type="file" accept="application/pdf,.pdf,image/*,.avif,.webp,.bmp,.gif" hidden onChange={(e) => { read(e.target.files[0]); e.target.value = ''; }} />
              <div className="mt-5 flex flex-wrap justify-center gap-2"><Button v="pri" onClick={() => inp.current.click()}><Icon n="plus" s={15} />Choose PDF / picture</Button><Button onClick={pasteBtn}>Paste picture</Button></div>
            </div>
          )}
        </div>
      )}
      {st === 'ready' && R && (
        <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
          <Card title="Detected plan" sub={`${num(R.plots.length)} plots · click any wrong shape to remove it`} pad={false}><canvas ref={cv} onClick={removeAt} title="Click a shape to remove it" className="block h-[calc(100vh-15rem)] min-h-[360px] w-full cursor-pointer" /></Card>
          <div className="space-y-3">
            <Card title="Create land">
              <div className="space-y-2.5">
                <Field label="Land / project name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="Address (optional)"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Agra – Fatehabad Road" /></Field>
                <Field label="Base price ₹ / sq ft"><Input type="number" value={f.basePrice} onChange={(e) => setF({ ...f, basePrice: e.target.value })} /></Field>
                <Button v="pri" className="w-full justify-center" disabled={busy} onClick={create}>{busy ? 'Creating…' : `Create ${num(R.plots.length)} plots`}</Button>
                {img && <div className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-600"><div className="mb-1.5 font-semibold">Typical plot size</div><div className="flex flex-wrap items-center gap-1.5"><Input className="!w-16" type="number" value={opt.plotW} onChange={(e) => setOpt({ ...opt, plotW: e.target.value })} />×<Input className="!w-16" type="number" value={opt.plotD} onChange={(e) => setOpt({ ...opt, plotD: e.target.value })} /><select className="rounded-lg border border-slate-200 bg-white px-1.5 py-1" value={opt.unit} onChange={(e) => setOpt({ ...opt, unit: e.target.value })}><option value="ft">ft</option><option value="m">m</option></select><Button onClick={() => fromImage(img, { ...opt, ai: false })}>Recalculate</Button></div></div>}
                <Button className="w-full justify-center" onClick={() => { setSt('idle'); setR(null); setImg(null); }}>Choose another file</Button>
              </div>
            </Card>
            <Card title="What was read">
              <div className="space-y-1 text-sm text-slate-600">
                <div className="flex justify-between"><span>Plots found</span><b>{num(R.plots.length)}</b></div>
                <div className="flex justify-between"><span>Total plot area</span><b>{num(Math.round(R.plots.reduce((a, p) => a + p.area, 0)))} sq ft</b></div>
                <div className="flex justify-between"><span>Drawing scale</span><b>{R.scale.toFixed(3)} {img ? 'px' : 'pt'} / ft</b></div>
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
