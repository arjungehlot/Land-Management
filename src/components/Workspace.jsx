import React, { useRef, useState, useEffect, useCallback } from 'react';
import * as E from '../lib/engine.js';
import { SHOW_3D } from '../config.js';
import { useStore, S, num, inr, short, api, toast, isAdmin, canEdit, derive, stats, filterSet, plotById, undoRedo, notify, mergeSelected, splitModal, resizeModal, bulkResizeModal, moveSelected, closeGaps, alignPlots, deleteModal, addPlotModal, renumberModal, setPlotRect, rectProblem } from '../lib/store.js';
import Plan2D from './Plan2D.jsx';
import SiteProgress from './SiteProgress.jsx';
const View3DPanel = React.lazy(() => import('./View3DPanel.jsx'));
import PlotPanel from './PlotPanel.jsx';
import { Icon, Button, cx, Chip, Select, Input } from './ui.jsx';

const TOOLS = [['select', 'cursor', 'Select (S)'], ['boundary', 'edit', 'Edit land boundary'], ['measure', 'ruler', 'Measure distance'], ['design', 'layers', 'Edit layout – merge / split / resize / move plots'], ['addplot', 'plus', 'Draw a new plot (drag on free land)']];
const HUD = { design: 'Drag a box to select many plots · click plots to toggle (Shift+drag adds) · then <b>Set size…</b> / <b>Remove gaps</b> · drag selected plots to move them together (or use ▲▼◀▶) · right-button drag pans', addplot: 'Drag on free land inside the boundary to draw a new plot (green = valid, red = overlaps something)', boundary: 'Drag the gold points to reshape the land · double-click an edge to add a point · right-click a point to remove', measure: 'Click two points to measure the distance (feet)' };

export default function Workspace() {
  useStore();
  const plan = useRef(null), [hud, setHud] = useState(''), [tip, setTip] = useState(null), [fitKey, setFitKey] = useState(0), [is3d, setIs3d] = useState(false), [siteOpen, setSiteOpen] = useState(false);
  const p = S.project, editing = S.tool === 'design' || S.tool === 'addplot';
  useEffect(() => setFitKey((k) => k + 1), [p.id]);

  const setTool = (t) => { if (t !== 'addplot') S.pendingAmenity = null; if (t !== 'design' && t !== 'addplot') S.multi.clear(); S.tool = t; if (t === 'design' || t === 'addplot') S.sel = null; plan.current?.clearMeasure(); setHud(HUD[t] || ''); notify(); };
  const select = (id) => { S.sel = id || null; notify(); };
  const onBoundary = async (poly) => {
    if (!isAdmin()) { notify(); return toast('Only Admin can edit the land boundary', true); }
    const area = Math.round(E.polyArea(poly)); Object.assign(S.project, await api.patch('/projects/' + S.project.id, { boundary: poly, totalArea: area }));
    const out = S.plots.filter((x) => !E.rectInPoly(E.plotRect(x), poly, 0)).length; toast(`Boundary updated · ${num(area)} sq ft${out ? ` · ${out} plot(s) now outside – regenerate layout` : ''}`);
  };
  const host = {
    data: () => ({ project: S.project, boundary: S.project.boundary, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: S.project.layout?.gates || [] }),
    filterSet, selected: () => S.sel, tool: () => S.tool, multi: () => S.multi, showHouses: () => S.project.settings?.showHouses !== false, showTrees: () => S.project.settings?.trees !== false,
    check: (r, skip) => rectProblem(r, skip || []),
    onToggle: (id) => { if (!id) S.multi.clear(); else if (S.multi.has(id)) S.multi.delete(id); else S.multi.add(id); notify(); },
    onRect: (id, r) => setPlotRect(id, r), onAddRect: async (r) => {
      if (r.x1 - r.x0 < 8 || r.y1 - r.y0 < 8) return;
      const pa = S.pendingAmenity; if (!pa) return addPlotModal(r);
      S.pendingAmenity = null; const d = await api.post('/amenities', { projectId: S.project.id, type: pa.type, name: pa.name, rect: r, area: Math.round((r.x1 - r.x0) * (r.y1 - r.y0)) }); S.amenities.push(d); setTool('select'); setSiteOpen(true); toast(`${pa.name} placed – open 3D Model to see it`);
    },
    onMoveMany: (ids, dx, dy) => moveSelected(ids, dx, dy), checkMany: (ids, dx, dy) => { const bad = ids.map(plotById).filter(Boolean).find((p) => { const r = E.plotRect(p); return p.status !== 'Available' || rectProblem({ x0: r.x0 + dx + 0.1, x1: r.x1 + dx - 0.1, y0: r.y0 + dy + 0.1, y1: r.y1 + dy - 0.1 }, ids); }); return !!bad; },
    onMarquee: (ids, add) => { if (!add) S.multi.clear(); ids.forEach((i) => S.multi.add(i)); notify(); },
    onSelect: select, onHover: (pl, e) => setTip(pl && e ? { pl, x: e.clientX, y: e.clientY } : null), onBoundary,
    onLive: (a) => setHud(`Land area: <b>${num(a)}</b> sq ft`), onMeasure: (ft) => setHud(`Distance: <b>${ft.toFixed(1)} ft</b> (${(ft * 0.3048).toFixed(1)} m)`),
  };
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undoRedo(e.shiftKey ? 'redo' : 'undo'); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'y') undoRedo('redo');
      else if (e.key === 'Escape') { if (S.tool === 'boundary') setTool('select'); else if (editing) { if (S.multi.size) { S.multi.clear(); notify(); } else setTool('select'); } else if (S.sel) select(null); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && S.tool === 'design' && S.multi.size) deleteModal([...S.multi]);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  const mergeWith = (id) => { S.multi = new Set([id]); setTool('design'); setHud('Click the plot(s) to merge with <b>' + plotById(id)?.plotNumber + '</b>, then press <b>Merge</b>'); };
  const st = stats(), fs = filterSet(), f = S.filter;
  const blocks = [...new Set(S.plots.map((x) => x.block))].sort();
  const setF = (k, v) => { S.filter = { ...S.filter, [k]: v }; notify(); };

  return (
    <div className="relative h-[calc(100vh-4rem)] overflow-hidden bg-[#e6ece0]">
      <Plan2D ref={plan} host={host} fitKey={fitKey} />

      {/* tools */}
      <div className="absolute left-3 top-3 z-10 flex flex-col gap-1 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur">
        {TOOLS.map(([k, i, t]) => <button key={k} title={t} onClick={() => setTool(k)} className={cx('grid h-9 w-9 place-items-center rounded-xl transition', S.tool === k ? 'bg-brand-700 text-white shadow' : 'text-slate-600 hover:bg-slate-100')}><Icon n={i} s={17} /></button>)}
        <hr className="my-1 border-slate-200" />
        <button title="Undo (Ctrl+Z)" onClick={() => undoRedo('undo')} className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><Icon n="undo" /></button>
        <button title="Redo" onClick={() => undoRedo('redo')} className="grid h-9 w-9 place-items-center rounded-xl text-slate-600 hover:bg-slate-100"><Icon n="redo" /></button>
        <button title="Houses on / off" onClick={async () => { const v = !(S.project.settings?.showHouses !== false); Object.assign(S.project, await api.patch('/projects/' + p.id, { settings: { ...S.project.settings, showHouses: v } })); notify(); }} className={cx('grid h-9 w-9 place-items-center rounded-xl', S.project.settings?.showHouses !== false ? 'text-brand-700' : 'text-slate-400', 'hover:bg-slate-100')}><Icon n="home" s={16} /></button>
      </div>

      {/* filters or design bar */}
      {S.tool === 'boundary' ? (
        <div className="absolute left-16 top-3 z-10 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur">
          <b className="px-1 text-sm text-slate-800">✎ Editing boundary</b><span className="text-xs text-slate-500">{(p.boundary || []).length} points · {num(Math.round(E.polyArea(p.boundary || [])))} sq ft</span>
          <Button size="sm" v="pri" onClick={() => setTool('select')}>Done</Button>
        </div>
      ) : !editing ? (
        <div className="absolute left-16 top-3 z-10 flex max-w-[calc(100%-26rem)] flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur max-md:max-w-[calc(100%-5rem)] [&_button]:!px-2 [&_button]:!py-1 [&_button]:!text-[11px]">
          <Select value={f.status || ''} onChange={(e) => setF('status', e.target.value)} className="!w-auto !py-1.5 text-xs"><option value="">Status</option>{E.STATUS_LIST.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select value={f.facing || ''} onChange={(e) => setF('facing', e.target.value)} className="!w-auto !py-1.5 text-xs"><option value="">Facing</option>{['North', 'South', 'East', 'West'].map((s) => <option key={s}>{s}</option>)}</Select>
          <Select value={f.block || ''} onChange={(e) => setF('block', e.target.value)} className="!w-auto !py-1.5 text-xs"><option value="">Block</option>{blocks.map((s) => <option key={s}>{s}</option>)}</Select>
          <Input type="number" placeholder="min ft²" value={f.minArea || ''} onChange={(e) => setF('minArea', +e.target.value || '')} className="!w-20 !py-1.5 text-xs" />
          <Input type="number" placeholder="max ft²" value={f.maxArea || ''} onChange={(e) => setF('maxArea', +e.target.value || '')} className="!w-20 !py-1.5 text-xs" />
          <Input type="number" placeholder="≤ ₹ lakh" value={f.maxPrice ? f.maxPrice / 1e5 : ''} onChange={(e) => setF('maxPrice', (+e.target.value || 0) * 1e5 || '')} className="!w-24 !py-1.5 text-xs" />
          <label className="flex items-center gap-1 text-xs font-semibold text-slate-600"><input type="checkbox" className="accent-brand-700" checked={!!f.corner} onChange={(e) => setF('corner', e.target.checked)} />Corner</label>
          <button className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => { S.filter = {}; notify(); }}>Clear</button>
          <b className="px-1 text-xs text-slate-400">{fs ? `${fs.size} match` : `${S.plots.length} plots`}</b>
        </div>
      ) : <DesignBar onMerge={() => mergeSelected([...S.multi])} setTool={setTool} />}

      <div className="absolute right-3 top-3 z-[25] flex items-center gap-1 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur">
        <button onClick={() => setIs3d(false)} className={cx('rounded-xl px-3 py-1.5 text-xs font-bold', !is3d ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>2D Plan</button>
        {/* 3D Model button hidden for now – set SHOW_3D = true in src/config.js to bring it back */}
        {SHOW_3D && (<button onClick={() => setIs3d(true)} className={cx('rounded-xl px-3 py-1.5 text-xs font-bold', is3d ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>3D Model</button>)}
        <button onClick={() => setSiteOpen((v) => !v)} className={cx('rounded-xl px-3 py-1.5 text-xs font-bold', siteOpen ? 'bg-gold-500 text-white' : 'text-slate-600 hover:bg-slate-100')}>Site progress</button>
        <button title="Fit to screen" onClick={() => plan.current?.fit()} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><Icon n="reset" s={15} /></button>
      </div>

      {hud && <div className="absolute bottom-20 left-16 z-10 max-w-[70%] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-lg" dangerouslySetInnerHTML={{ __html: hud }} />}

      {/* legend */}
      <div className="absolute bottom-3 left-1/2 z-10 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-lg backdrop-blur">
        {E.STATUS_LIST.map((s) => <button key={s} onClick={() => setF('status', f.status === s ? '' : s)} className={cx('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100', f.status && f.status !== s && 'opacity-40')}><i className="h-2.5 w-2.5 rounded-sm" style={{ background: E.STATUS[s].c }} />{s}<b className="text-slate-900">{st.counts[s]}</b></button>)}
        <span className="px-2 text-xs text-slate-400">| {num(st.land)} sq ft</span>
      </div>

      {tip && <div className="pointer-events-none fixed z-[70] rounded-xl bg-slate-900/95 px-3 py-2 text-xs text-white shadow-xl" style={{ left: Math.min(innerWidth - 230, tip.x + 14), top: tip.y + 14 }}><b>{tip.pl.plotNumber}</b> · {num(tip.pl.area, 1)} sq ft<br />{tip.pl.width} × {tip.pl.length} ft · {tip.pl.facing} facing<br />{tip.pl.status}{S.user ? ' · ' + short(derive(tip.pl).final) : ''}{tip.pl.buyer?.name ? <><br />{tip.pl.buyer.name}{tip.pl.buyer.occupation ? ' · ' + tip.pl.buyer.occupation : ''}</> : null}</div>}

      {SHOW_3D && is3d && <React.Suspense fallback={<div className="absolute inset-0 z-[15] grid place-items-center bg-sky-100 text-sm text-slate-500">Loading 3D model…</div>}><View3DPanel onClose={() => setIs3d(false)} /></React.Suspense>}

      {siteOpen && <SiteProgress onClose={() => setSiteOpen(false)} onPlace={(type, name) => { S.pendingAmenity = { type, name }; setIs3d(false); setSiteOpen(false); setTool('addplot'); setHud(`Drag a rectangle on free land for the <b>${name}</b> · Esc to cancel`); }} />}

      {!editing && S.sel && <PlotPanel fixed onClose={() => select(null)} onMerge={mergeWith} />}
    </div>
  );
}

function DesignBar({ onMerge, setTool }) {
  const [gapDir, setGapDir] = React.useState('sw'), [mvStep, setMvStep] = React.useState(1);
  const list = [...S.multi].map(plotById).filter(Boolean), n = list.length, area = list.reduce((a, x) => a + x.area, 0), adm = isAdmin(), ids = () => [...S.multi];
  return (
    <div className="absolute left-16 top-3 z-10 flex max-w-[calc(100%-22rem)] flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur max-md:max-w-[calc(100%-5rem)] [&_button]:!px-2 [&_button]:!py-1 [&_button]:!text-[11px]">
      <b className="px-1 font-display text-[13px] text-slate-900">✎ Layout</b>
      <Chip className="border-gold-400/40 bg-gold-50 text-gold-600">{n} selected{n ? ` · ${num(area, 0)} ft²` : ''}</Chip>
      <Button size="sm" v="gold" disabled={!adm || n < 2} onClick={onMerge}>Merge</Button>
      <Button size="sm" v="pri" disabled={!adm || n < 2} title="Straighten the selected plots into neat, touching rows / columns" onClick={() => alignPlots(ids())}>Align</Button>
      <Button size="sm" disabled={!adm || n < 2} title="Close the gaps between the selected plots" onClick={() => closeGaps(ids(), gapDir)}>Remove gaps</Button>
      <select value={gapDir} onChange={(e) => setGapDir(e.target.value)} title="Plots move towards…" className="rounded-lg border border-slate-200 bg-white px-1 py-1 text-xs"><option value="sw">↙</option><option value="nw">↖</option><option value="se">↘</option><option value="ne">↗</option></select>
      <span className="mx-0.5 inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5" title="Move all selected plots together">
        <select value={mvStep} onChange={(e) => setMvStep(+e.target.value)} className="rounded bg-slate-50 px-0.5 py-0.5 text-[11px]">{[0.5, 1, 2, 5, 10].map((v) => <option key={v} value={v}>{v} ft</option>)}</select>
        {[['◀', -1, 0], ['▲', 0, 1], ['▼', 0, -1], ['▶', 1, 0]].map(([t, x, y]) => <button key={t} disabled={!adm || !n} onClick={() => moveSelected(ids(), x * mvStep, y * mvStep)} className="grid h-6 w-6 place-items-center rounded text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t}</button>)}
      </span>
      <Button size="sm" disabled={!adm || n !== 1} onClick={() => splitModal(ids()[0])}>Split</Button>
      <Button size="sm" v="soft" disabled={!adm || !n} onClick={() => (n === 1 ? resizeModal(ids()[0]) : bulkResizeModal(ids()))}>Set size…</Button>
      <Button size="sm" v="danger" disabled={!adm || !n} onClick={() => deleteModal(ids())}>Remove</Button>
      <span className="mx-1 h-5 w-px bg-slate-200" />
      <Button size="sm" v={S.tool === 'addplot' ? 'pri' : 'soft'} disabled={!adm} onClick={() => setTool(S.tool === 'addplot' ? 'design' : 'addplot')}>+ Draw plot</Button>
      <Button size="sm" disabled={!adm} onClick={renumberModal}>Renumber</Button>
      <Button size="sm" v="ghost" onClick={() => { S.multi.clear(); notify(); }}>Clear</Button>
      <Button size="sm" v="pri" onClick={() => setTool('select')}>Done</Button>
      {!adm && <span className="text-[11px] text-slate-400">Admin only</span>}
    </div>
  );
}
