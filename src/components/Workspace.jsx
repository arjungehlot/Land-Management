import React, { useRef, useState, useEffect, useCallback } from 'react';
import * as E from '../lib/engine.js';
import { SHOW_3D } from '../config.js';
import { useStore, S, num, inr, short, api, toast, isAdmin, canEdit, derive, stats, filterSet, plotById, undoRedo, notify, mergeSelected, splitModal, resizeModal, deleteModal, addPlotModal, renumberModal, setPlotRect, rectProblem } from '../lib/store.js';
import Plan2D from './Plan2D.jsx';
import PlotPanel from './PlotPanel.jsx';
import { Icon, Button, cx, Chip, Select, Input } from './ui.jsx';

const TOOLS = [['select', 'cursor', 'Select (S)'], ['boundary', 'edit', 'Edit land boundary'], ['measure', 'ruler', 'Measure distance'], ['design', 'layers', 'Edit layout – merge / split / resize / move plots'], ['addplot', 'plus', 'Draw a new plot (drag on free land)']];
const HUD = { design: 'Click plots to select · drag a selected plot to move · drag its square handles to resize · Shift+drag to box-select', addplot: 'Drag on free land inside the boundary to draw a new plot (green = valid, red = overlaps something)', boundary: 'Drag the gold points to reshape the land · double-click an edge to add a point · right-click a point to remove', measure: 'Click two points to measure the distance (feet)' };

export default function Workspace() {
  useStore();
  const plan = useRef(null), [hud, setHud] = useState(''), [tip, setTip] = useState(null), [fitKey, setFitKey] = useState(0);
  const p = S.project, editing = S.tool === 'design' || S.tool === 'addplot';
  useEffect(() => setFitKey((k) => k + 1), [p.id]);

  const setTool = (t) => { if (t !== 'design' && t !== 'addplot') S.multi.clear(); S.tool = t; if (t === 'design' || t === 'addplot') S.sel = null; plan.current?.clearMeasure(); setHud(HUD[t] || ''); notify(); };
  const select = (id) => { S.sel = id || null; notify(); };
  const onBoundary = async (poly) => {
    if (!isAdmin()) { notify(); return toast('Only Admin can edit the land boundary', true); }
    const area = Math.round(E.polyArea(poly)); Object.assign(S.project, await api.patch('/projects/' + S.project.id, { boundary: poly, totalArea: area }));
    const out = S.plots.filter((x) => !E.rectInPoly(E.plotRect(x), poly, 0)).length; setTool('select'); toast(`Boundary updated · ${num(area)} sq ft${out ? ` · ${out} plot(s) now outside – regenerate layout` : ''}`);
  };
  const host = {
    data: () => ({ project: S.project, boundary: S.project.boundary, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: S.project.layout?.gates || [] }),
    filterSet, selected: () => S.sel, tool: () => S.tool, multi: () => S.multi, showHouses: () => S.project.settings?.showHouses !== false, showTrees: () => S.project.settings?.trees !== false,
    check: (r, skip) => rectProblem(r, skip || []),
    onToggle: (id) => { if (!id) S.multi.clear(); else if (S.multi.has(id)) S.multi.delete(id); else S.multi.add(id); notify(); },
    onRect: (id, r) => setPlotRect(id, r), onAddRect: (r) => { if (r.x1 - r.x0 >= 8 && r.y1 - r.y0 >= 8) addPlotModal(r); },
    onMarquee: (ids) => { ids.forEach((i) => S.multi.add(i)); notify(); },
    onSelect: select, onHover: (pl, e) => setTip(pl && e ? { pl, x: e.clientX, y: e.clientY } : null), onBoundary,
    onLive: (a) => setHud(`Land area: <b>${num(a)}</b> sq ft`), onMeasure: (ft) => setHud(`Distance: <b>${ft.toFixed(1)} ft</b> (${(ft * 0.3048).toFixed(1)} m)`),
  };
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undoRedo(e.shiftKey ? 'redo' : 'undo'); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'y') undoRedo('redo');
      else if (e.key === 'Escape') { if (editing) { if (S.multi.size) { S.multi.clear(); notify(); } else setTool('select'); } else if (S.sel) select(null); }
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
      {!editing ? (
        <div className="absolute left-16 top-3 z-10 flex max-w-[calc(100%-22rem)] flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur max-md:max-w-[calc(100%-5rem)]">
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

      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-2xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur">
        <span className="rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-bold text-white">2D Plan</span>
        <button title="Fit to screen" onClick={() => plan.current?.fit()} className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"><Icon n="reset" s={15} /></button>
      </div>

      {hud && <div className="absolute bottom-20 left-16 z-10 max-w-[70%] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-lg" dangerouslySetInnerHTML={{ __html: hud }} />}

      {/* legend */}
      <div className="absolute bottom-3 left-1/2 z-10 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white/95 px-2 py-1.5 shadow-lg backdrop-blur">
        {E.STATUS_LIST.map((s) => <button key={s} onClick={() => setF('status', f.status === s ? '' : s)} className={cx('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100', f.status && f.status !== s && 'opacity-40')}><i className="h-2.5 w-2.5 rounded-sm" style={{ background: E.STATUS[s].c }} />{s}<b className="text-slate-900">{st.counts[s]}</b></button>)}
        <span className="px-2 text-xs text-slate-400">| {num(st.land)} sq ft</span>
      </div>

      {tip && <div className="pointer-events-none fixed z-[70] rounded-xl bg-slate-900/95 px-3 py-2 text-xs text-white shadow-xl" style={{ left: Math.min(innerWidth - 230, tip.x + 14), top: tip.y + 14 }}><b>{tip.pl.plotNumber}</b> · {num(tip.pl.area, 1)} sq ft<br />{tip.pl.width} × {tip.pl.length} ft · {tip.pl.facing} facing<br />{tip.pl.status}{S.user ? ' · ' + short(derive(tip.pl).final) : ''}{tip.pl.buyer?.name ? <><br />{tip.pl.buyer.name}{tip.pl.buyer.occupation ? ' · ' + tip.pl.buyer.occupation : ''}</> : null}</div>}

      {!editing && S.sel && <PlotPanel fixed onClose={() => select(null)} onMerge={mergeWith} />}
    </div>
  );
}

function DesignBar({ onMerge, setTool }) {
  const list = [...S.multi].map(plotById).filter(Boolean), n = list.length, area = list.reduce((a, x) => a + x.area, 0), adm = isAdmin(), ids = () => [...S.multi];
  return (
    <div className="absolute left-16 top-3 z-10 flex max-w-[calc(100%-22rem)] flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur max-md:max-w-[calc(100%-5rem)]">
      <b className="px-1 font-display text-sm text-slate-900">✎ Edit layout</b>
      <Chip className="border-gold-400/40 bg-gold-50 text-gold-600">{n} selected{n ? ` · ${num(area, 1)} sq ft · ${list.map((x) => x.plotNumber).slice(0, 4).join(', ')}${n > 4 ? '…' : ''}` : ''}</Chip>
      <Button size="sm" v="gold" disabled={!adm || n < 2} onClick={onMerge}>Merge</Button>
      <Button size="sm" disabled={!adm || n !== 1} onClick={() => splitModal(ids()[0])}>Split</Button>
      <Button size="sm" disabled={!adm || n !== 1} onClick={() => resizeModal(ids()[0])}>Resize…</Button>
      <Button size="sm" disabled={n !== 1} onClick={() => { const id = ids()[0]; setTool('select'); S.ptab = 'details'; S.sel = id; notify(); }}>Details</Button>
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
