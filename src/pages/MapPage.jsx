import React, { useRef, useState, useEffect } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, api, toast, notify, emit, on, num, isAdmin, loadProject, confirmBox, plotById, mergeSelected, splitModal, resizeModal, deleteModal, renumberModal, undoRedo } from '../lib/store.js';
import { fromLatLngRing, centeredGeo, rectToPath, ringArea, nudgeGeo, rotateGeo } from '../lib/geo.js';
import { geocode } from '../lib/maps.js';
import { layoutDocs } from '../lib/pricing.js';
import { go } from '../lib/router.js';
import { drawOthers, drawLayout } from '../lib/mapOverlay.js';
import { Button, Icon, Chip, Field, Input, Select, cx } from '../components/ui.jsx';
import MapCanvas from '../components/MapCanvas.jsx';
import PlotPanel from '../components/PlotPanel.jsx';
import View3DPanel from '../components/View3DPanel.jsx';
import { useNearby, NearbyList, withStyle } from '../components/Nearby.jsx';
import { fmtDist } from '../lib/nearby.js';

const sig = () => S.plots.map((p) => { const r = E.plotRect(p); return `${p.id}:${r.x0},${r.y0},${r.x1},${r.y1}`; }).join('|');
const Side = ({ title, children }) => <div className="absolute left-3 top-[4.2rem] z-20 max-h-[calc(100%-5.2rem)] w-[min(320px,calc(100%-1.5rem))] overflow-auto rounded-xl bg-white p-3.5 shadow-xl ring-1 ring-slate-200"><h3 className="mb-2 font-display text-[15px] font-semibold text-slate-900">{title}</h3>{children}</div>;

export default function MapPage() {
  useStore();
  const p = S.project, geo = p.location?.geo, adm = isAdmin(), M = useRef({ markers: [] });
  const [mode, setMode] = useState('view'), [is3d, setIs3d] = useState(false), [op, setOp] = useState(0.55), [type, setType] = useState('hybrid'), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [, force] = useState(0);
  const [area, setArea] = useState(0), [cand, setCand] = useState(null), [pv, setPv] = useState(null);
  const [f, setF] = useState({ divBy: 'size', divVal: 1000, roadWidth: 20, parkPct: 8, clubPct: 3, mixed: true, basePrice: p.settings?.basePrice || 1850 });
  const setf = (k, v) => { setF((x) => ({ ...x, [k]: v })); setPv(null); };
  M.current.mode = mode;
  const [showNear, setShowNear] = useState(false), [pick, setPick] = useState(null), nb = useNearby(showNear);
  // nearby markers on the map
  useEffect(() => {
    const m = M.current; if (!m.map) return; m.nearLayer?.clearLayers?.(); m.nearLayer && m.map.removeLayer(m.nearLayer); m.nearLayer = null;
    if (!showNear || nb.status !== 'ok' || !geo) return;
    const L = m.L, g = L.layerGroup().addTo(m.map); m.nearLayer = g;
    withStyle(nb.list).forEach((x) => {
      L.marker([x.lat, x.lng], { icon: L.divIcon({ className: 'lf-lbl', iconSize: [0, 0], html: `<span class="np-pin" style="--c:${x.color}">${x.icon}</span><span class="np-name">${String(x.name).replace(/</g, '&lt;')} · ${x.distLabel}</span>` }) }).on('click', () => setPick(x.id)).addTo(g);
    });
    return () => { m.nearLayer && m.map.removeLayer(m.nearLayer); m.nearLayer = null; };
  }, [showNear, nb.status, geo?.lat0]);
  useEffect(() => {
    const m = M.current; m.pickLine?.remove(); m.pickLine = null; if (!pick || !m.map || !geo) return;
    const x = nb.list.find((y) => y.id === pick); if (!x) return;
    m.pickLine = m.L.polyline([[geo.lat0, geo.lng0], [x.lat, x.lng]], { color: '#facc15', weight: 3, dashArray: '8 8' }).addTo(m.map);
    m.map.fitBounds([[geo.lat0, geo.lng0], [x.lat, x.lng]], { padding: [80, 80], maxZoom: 17 });
  }, [pick]);

  // ---- saved layout overlay
  const clearPv = () => { M.current.pvOv?.clear(); M.current.pvOv = null; };
  const draw = () => {
    const m = M.current; if (!m.map) return; m.ov?.clear(); m.ov = null; m.oth?.clear(); m.oth = drawOthers(m.L, m.map, S.project.id, (q) => loadProject(q.id).then(() => { M.current.fitted = null; notify(); }));
    const g = S.project.location?.geo; if (!g || m.mode === 'mark' || m.mode === 'divide') return;
    m.ov = drawLayout(m.L, m.map, g, { boundary: S.project.boundary, plots: S.plots, roads: S.roads, amenities: S.amenities, gates: S.project.layout?.gates || [] }, { opacity: m.op ?? 0.55, onPlot: (pl) => { if (M.current.mode === 'edit') { S.multi.has(pl.id) ? S.multi.delete(pl.id) : S.multi.add(pl.id); S.sel = null; } else S.sel = pl.id; notify(); } });
    if (!m.fitted) { m.ov.fit(); m.fitted = p.id; }
  };
  M.current.op = op;
  const onMap = (L, map, base) => {
    Object.assign(M.current, { L, map, base, fitted: null });
    map.on('click', (e) => { const m = M.current; if (m.mode === 'mark') m.addPt(e.latlng); else if (m.placing) place(e.latlng.lat, e.latlng.lng); });
    const loc = S.project.location, g = loc?.geo; if (g) map.setView([g.lat0, g.lng0], 18); else if (loc?.lat) map.setView([loc.lat, loc.lng], 17);
    draw(); force((x) => x + 1);
  };
  const s = sig();
  useEffect(() => { draw(); }, [s, p.id, geo?.lat0,geo?.lng0,geo?.rot, S.project.layout?.gates, mode === 'mark' || mode === 'divide']);
  useEffect(() => { M.current.ov?.setOpacity(op); M.current.pvOv && M.current.pvOv.setOpacity(op); }, [op]);
  useEffect(() => { M.current.base?.setType(type); }, [type]);
  useEffect(() => on('layout', () => { M.current.fitted = null; draw(); }), []);
  useEffect(() => { M.current.ov?.recolor(S.plots); M.current.ov?.highlight(S.multi); });

  // ---- place an existing (un-located) plan
  const [placing, setPlacing] = useState(false);
  M.current.placing = placing;
  useEffect(() => { if (M.current.map) M.current.map.getContainer().style.cursor = placing || mode === 'mark' ? 'crosshair' : ''; }, [placing, mode]);
  const place = async (lat, lng) => {
    const g = centeredGeo(S.project.boundary, lat, lng);
    Object.assign(S.project, await api.patch('/projects/' + S.project.id, { location: { ...S.project.location, lat: +lat.toFixed(6), lng: +lng.toFixed(6), geo: g } }));
    setPlacing(false); M.current.fitted = null; draw(); notify(); toast('Plan placed on the map');
  };

  // ---- step 1: mark land corners on the map
  const upd = () => { const m = M.current, pts = m.markers.map((k) => k.getLatLng()); m.poly.setLatLngs(pts); setArea(pts.length >= 3 ? ringArea(pts.map((c) => ({ lat: c.lat, lng: c.lng }))) : 0); setPv(null); clearPv(); };
  const enterMark = () => {
    const m = M.current; if (!m.map) return toast('Map is still loading', true); setIs3d(false); S.multi.clear(); S.sel = null; setPlacing(false); clearPv();
    m.mode = 'mark'; setMode('mark'); m.ov?.clear(); m.ov = null;
    m.poly?.remove(); m.markers.splice(0).forEach((k) => m.map.removeLayer(k));
    m.poly = m.L.polygon([], { color: '#facc15', weight: 3, fillColor: '#facc15', fillOpacity: 0.25 }).addTo(m.map);
    m.addPt = (latlng) => { const mk = m.L.marker(latlng, { draggable: true, icon: m.L.divIcon({ className: 'lf-lbl', iconSize: [0, 0], html: '<span class="lf-dot"></span>' }) }).addTo(m.map); mk.on('drag', upd); m.markers.push(mk); upd(); };
    setArea(0); setCand(null); notify();
  };
  const leaveMark = () => { const m = M.current; m.markers.splice(0).forEach((k) => m.map.removeLayer(k)); m.poly?.remove(); m.poly = null; clearPv(); m.mode = 'view'; setMode('view'); setCand(null); setPv(null); setArea(0); m.fitted = null; draw(); };
  const undoPt = () => { const m = M.current; if (m.markers.length) { m.map.removeLayer(m.markers.pop()); upd(); } };
  const clearPts = () => { const m = M.current; m.markers.splice(0).forEach((k) => m.map.removeLayer(k)); upd(); };

  // ---- step 2: divide
  const params = (B) => { const A = E.polyArea(B), byCount = f.divBy === 'count', req = byCount ? Math.max(2, Math.round(+f.divVal)) : Math.max(2, Math.round((A * 0.5) / Math.max(150, +f.divVal))); return { requiredPlots: req, plotArea: byCount ? Math.round((A * 0.5) / req) : +f.divVal, roadWidth: +f.roadWidth || 20, parkPct: +f.parkPct || 0, clubPct: +f.clubPct || 0, mixed: f.mixed }; };
  const toDivide = () => {
    const m = M.current, pts = m.markers.map((k) => k.getLatLng()); if (pts.length < 3) return toast('Mark at least 3 corners', true);
    const x = fromLatLngRing(pts.map((c) => ({ lat: c.lat, lng: c.lng }))); setCand(x); m.mode = 'divide'; setMode('divide'); m.markers.forEach((k) => k.dragging.disable()); setTimeout(() => preview(x), 30);
  };
  const preview = (x = cand) => {
    if (!x) return; setBusy(true);
    setTimeout(() => {
      try {
        const P = params(x.boundary), L = E.generateLayout(x.boundary, P); setPv({ ...x, P, L }); clearPv();
        const m = M.current; m.poly?.setStyle({ fillOpacity: 0 });
        m.pvOv = drawLayout(m.L, m.map, x.geo, { boundary: x.boundary, plots: L.plots, roads: L.roads, amenities: L.amenities, gates: L.gates }, { opacity: m.op ?? 0.55 });
      } catch (e) { toast(e.message, true); }
      setBusy(false);
    }, 20);
  };
  const backToMark = () => { const m = M.current; clearPv(); m.mode = 'mark'; setMode('mark'); setPv(null); m.poly?.setStyle({ fillOpacity: 0.25 }); m.markers.forEach((k) => k.dragging.enable()); };
  const apply = () => {
    if (!pv) return;
    const soldN = S.plots.filter((x) => x.status !== 'Available').length;
    confirmBox(soldN ? '⚠ Sold / booked plots will be reset' : 'Use this land and replace the layout?', `${soldN ? `<b style="color:#dc2626">${soldN} plot(s) with sales activity</b> will go back to Available. ` : ''}The ${S.plots.length} current plots are replaced by <b>${pv.L.plots.length}</b> new plots on the land you marked (${num(E.polyArea(pv.boundary))} sq ft). The old layout is saved under <b>Layout versions</b>.`, 'Apply & save', async () => {
      const { boundary: B, geo: g, L, P } = pv, base = +f.basePrice || 1850;
      await api.patch('/projects/' + p.id, { boundary: B, totalArea: Math.round(E.polyArea(B)), location: { ...p.location, lat: +g.lat0.toFixed(6), lng: +g.lng0.toFixed(6), geo: g }, settings: { ...S.project.settings, ...P, basePrice: base } });
      await api.post(`/projects/${p.id}/layout`, { ...layoutDocs(L, p.id, base, p.owner || ''), confirmReplace: true, backupName: 'Layout before map redesign ' + new Date().toLocaleString('en-IN') });
      leaveMark(); await loadProject(p.id); emit('layout'); toast(`${L.plots.length} plots created on your land`);
    });
  };

  // ---- adjust position / swap gates
  const [adj, setAdj] = useState(false), [stp, setStp] = useState(2);
  const saveGeo = (g) => { S.project.location = { ...S.project.location, geo: g }; draw(); notify(); clearTimeout(M.current.sv); M.current.sv = setTimeout(() => api.patch('/projects/' + S.project.id, { location: { ...S.project.location, geo: g } }).catch(() => toast('Could not save position', true)), 500); };
  const nudge = (dx, dy) => geo && saveGeo(nudgeGeo(geo, dx * stp * 3.28084, dy * stp * 3.28084));
  const turn = (d) => geo && saveGeo(rotateGeo(geo, S.project.boundary, d));
  const resetRot = () => geo && saveGeo({ ...geo, rot: 0 });
  const swapGates = async () => {
    const gs = S.project.layout?.gates || []; if (gs.length < 2) return toast('This layout has no entry/exit gates to swap', true);
    const en = gs.find((x) => x.type === 'entry'), ex = gs.find((x) => x.type === 'exit'); if (!en || !ex) return toast('Need both an Entry and an Exit gate', true);
    const ng = gs.map((x) => (x === en ? { ...x, x: ex.x, y: ex.y, dir: ex.dir } : x === ex ? { ...x, x: en.x, y: en.y, dir: en.dir } : x));
    Object.assign(S.project, await api.patch('/projects/' + S.project.id, { layout: { ...S.project.layout, gates: ng } })); draw(); notify(); toast('Entry and Exit swapped');
  };
  const unplace = () => confirmBox('Remove this plan from the map?', 'Only the map position is removed. Plots, sales and all data stay safe in the project; you can place it again anytime.', 'Remove from map', async () => {
    Object.assign(S.project, await api.patch('/projects/' + S.project.id, { location: { ...S.project.location, geo: null } }));
    M.current.ov?.clear(); M.current.ov = null; S.sel = null; setIs3d(false); notify(); toast('Plan removed from the map');
  });

  // ---- search / find
  const find = async () => {
    const t = q.trim(), m = M.current; if (!t || !m.map) return;
    const pl = geo && mode !== 'mark' && mode !== 'divide' && S.plots.find((x) => x.plotNumber.toLowerCase() === t.toLowerCase());
    if (pl) { m.map.fitBounds(rectToPath(geo, E.plotRect(pl)).map((c) => [c.lat, c.lng]), { maxZoom: 21, padding: [80, 80] }); S.sel = pl.id; notify(); return; }
    setBusy(true);
    try { const r = await geocode(t); if (!r) toast('Nothing found for “' + t + '”', true); else m.map.fitBounds(r.bounds, { maxZoom: 19 }); } catch { toast('Search failed – check internet', true); }
    setBusy(false);
  };
  const locate = () => navigator.geolocation?.getCurrentPosition((g) => M.current.map.setView([g.coords.latitude, g.coords.longitude], 18), () => toast('Location permission denied', true));

  // ---- edit mode helpers
  const list = [...S.multi].map(plotById).filter(Boolean), ids = () => [...S.multi];
  const toEdit = () => { setIs3d(false); S.sel = null; M.current.mode = 'edit'; setMode('edit'); notify(); };
  const doneEdit = () => { S.multi.clear(); M.current.mode = 'view'; setMode('view'); notify(); };
  const busyMode = mode === 'mark' || mode === 'divide';
  const L = pv?.L, ar = L ? L.plots.map((x) => x.area) : [];

  return (
    <div className="flex h-[calc(100vh-5.4rem)] min-h-[520px] flex-col gap-2">
      <div className="flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap [&_button]:!gap-1 [&_button]:!px-2 [&_button]:!py-1 [&_button]:!text-[11px] [&_svg]:!h-3 [&_svg]:!w-3">
        <div className="mr-auto pr-1"><h1 className="font-display text-base font-semibold text-slate-900">Land studio <span className="text-xs font-normal text-slate-400">· {p.name}</span></h1></div>
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-500">Plots<input type="range" min="0.1" max="0.9" step="0.05" value={op} onChange={(e) => setOp(+e.target.value)} className="w-14 accent-brand-600" /></div>
        <Button size="sm" onClick={() => setType(type === 'hybrid' ? 'roadmap' : 'hybrid')}><Icon n="layers" s={14} />{type === 'hybrid' ? 'Satellite' : 'Street map'}</Button>
        {adm && <Button size="sm" v={busyMode ? 'gold' : 'soft'} onClick={busyMode ? leaveMark : enterMark}><Icon n="edit" s={14} />{busyMode ? 'Cancel marking' : 'Mark land'}</Button>}
        {adm && !busyMode && geo && <Button size="sm" v={mode === 'edit' ? 'pri' : 'soft'} onClick={mode === 'edit' ? doneEdit : toEdit}><Icon n="layers" s={14} />Edit plots</Button>}
        {!busyMode && geo && <Button size="sm" v={is3d ? 'pri' : 'soft'} onClick={() => { if (mode === 'edit') doneEdit(); setIs3d(!is3d); }}><Icon n="cube" s={14} />3D model</Button>}
        {adm && !busyMode && <Button size="sm" v="gold" onClick={() => { const m = M.current, c = m.map?.getCenter(); if (c) sessionStorage.setItem('newLandAt', JSON.stringify({ lat: c.lat, lng: c.lng, z: m.map.getZoom() })); go('lands/new'); }}><Icon n="plus" s={14} />Add land</Button>}
        {!busyMode && geo && <Button size="sm" v={showNear ? 'pri' : 'soft'} onClick={() => { setShowNear(!showNear); setPick(null); }}><Icon n="pin" s={14} />Nearby</Button>}
        {adm && !busyMode && geo && <Button size="sm" v={adj ? 'pri' : 'soft'} onClick={() => setAdj(!adj)}><Icon n="pin" s={14} />Adjust</Button>}
        {adm && !busyMode && geo && <Button size="sm" onClick={swapGates} title="Swap Entry and Exit gates">⇄ Entry/Exit</Button>}
        {adm && !busyMode && geo && <Button size="sm" v="danger" onClick={unplace}><Icon n="trash" s={14} />Remove</Button>}
        {adm && !busyMode && !geo && <Button size="sm" v={placing ? 'gold' : 'soft'} onClick={() => setPlacing(!placing)}><Icon n="pin" s={14} />Place existing plan</Button>}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        <div className="absolute inset-0"><MapCanvas onMap={onMap} className="h-full w-full" /></div>
        {is3d && <View3DPanel onClose={() => setIs3d(false)} />}
        {!is3d && <div className="absolute left-3 top-3 z-20 flex w-[min(300px,calc(100%-1.5rem))] items-center gap-1 rounded-lg bg-white p-1 text-xs [&_button]:!px-2 [&_button]:!py-1 [&_button]:!text-[11px] shadow-lg ring-1 ring-slate-200">
          <Icon n="search" s={16} className="ml-2 shrink-0 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} placeholder={busyMode ? 'Search a place to find your land…' : 'Find plot (A-05) or place…'} className="min-w-0 flex-1 bg-transparent px-1 py-1 text-xs outline-none placeholder:text-slate-400" />
          <Button size="sm" v="pri" onClick={find} disabled={busy}>Find</Button><Button size="sm" onClick={locate} title="My location"><Icon n="pin" s={14} /></Button>
        </div>}

        {adj && geo && mode === 'view' && !is3d && <div className="absolute right-3 top-3 z-20 w-[230px] rounded-xl bg-white p-3 shadow-xl ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between"><b className="font-display text-sm text-slate-900">Adjust position</b><button className="text-slate-400 hover:text-slate-700" onClick={() => setAdj(false)}>✕</button></div>
          <div className="mb-2 flex items-center gap-1 text-[11px] text-slate-500">Step {[0.5, 1, 2, 5, 10].map((v) => <button key={v} onClick={() => setStp(v)} className={'rounded px-1.5 py-0.5 ' + (stp === v ? 'bg-brand-700 text-white' : 'bg-slate-100')}>{v}m</button>)}</div>
          <div className="mx-auto grid w-[132px] grid-cols-3 gap-1">
            <span /><Button size="sm" onClick={() => nudge(0, 1)} title="Move up (north)">▲</Button><span />
            <Button size="sm" onClick={() => nudge(-1, 0)} title="Move left">◀</Button><span className="grid place-items-center text-[10px] text-slate-400">move</span><Button size="sm" onClick={() => nudge(1, 0)} title="Move right">▶</Button>
            <span /><Button size="sm" onClick={() => nudge(0, -1)} title="Move down (south)">▼</Button><span />
          </div>
          <div className="mt-3 text-[11px] text-slate-500">Rotate · now <b>{(geo.rot || 0).toFixed(1)}°</b></div>
          <div className="mt-1 grid grid-cols-6 gap-1">{[[-5, '↺5'], [-1, '↺1'], [-0.2, '↺.2'], [0.2, '↻.2'], [1, '↻1'], [5, '↻5']].map(([d, t]) => <Button key={t} size="sm" onClick={() => turn(d)} title={(d < 0 ? 'Rotate clockwise ' : 'Rotate anticlockwise ') + Math.abs(d) + '°'}>{t}</Button>)}</div>
          <div className="mt-2 flex gap-1.5"><Button size="sm" onClick={resetRot}>Reset rotation</Button><Button size="sm" v="pri" className="ml-auto" onClick={() => setAdj(false)}>Done</Button></div>
          <p className="mt-2 text-[10px] leading-snug text-slate-400">Saved automatically. ↺ = clockwise, ↻ = anticlockwise.</p>
        </div>}
        {showNear && mode === 'view' && !is3d && <div className="absolute left-3 top-[4.2rem] z-20 max-h-[calc(100%-5.2rem)] w-[min(320px,calc(100%-1.5rem))] overflow-auto rounded-xl bg-white p-3.5 shadow-xl ring-1 ring-slate-200"><div className="mb-2 flex items-center"><h3 className="font-display text-[15px] font-semibold">Around your land</h3><button className="ml-auto text-xs text-slate-400" onClick={() => setShowNear(false)}>✕</button></div><NearbyList nb={nb} active={pick} onPick={(x) => setPick(x.id)} /></div>}
        {mode === 'mark' && <Side title="1 · Mark your land">
          <p className="text-xs leading-relaxed text-slate-500">Search the place, zoom in, then <b>click each corner</b> of your land on the satellite image. Drag a yellow dot to fine-tune.</p>
          <div className="mt-3 rounded-lg bg-brand-50 p-2.5 text-center"><div className="text-[10px] font-semibold uppercase tracking-wide text-brand-700">Marked area</div><div className="font-display text-xl font-semibold text-brand-900">{area ? num(area) + ' sq ft' : '—'}</div>{area > 0 && <div className="text-[11px] text-brand-700">{num(area / 43560, 2)} acre · {num(area / 9, 0)} sq yd</div>}</div>
          <div className="mt-3 flex gap-1.5"><Button size="sm" onClick={undoPt}>Undo point</Button><Button size="sm" onClick={clearPts}>Clear</Button><Button size="sm" v="gold" className="ml-auto" disabled={area <= 0} onClick={toDivide}>Next: divide →</Button></div>
        </Side>}
        {mode === 'divide' && <Side title="2 · Cut into plots">
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Divide by"><Select value={f.divBy} onChange={(e) => setf('divBy', e.target.value)}><option value="size">Plot size</option><option value="count">No. of plots</option></Select></Field>
            <Field label={f.divBy === 'size' ? 'Size (sq ft)' : 'Plots'}><Input type="number" value={f.divVal} onChange={(e) => setf('divVal', e.target.value)} /></Field>
            <Field label="Road width (ft)"><Input type="number" value={f.roadWidth} onChange={(e) => setf('roadWidth', e.target.value)} /></Field>
            <Field label="Rate ₹/sq ft"><Input type="number" value={f.basePrice} onChange={(e) => setf('basePrice', e.target.value)} /></Field>
            <Field label="Garden %"><Input type="number" value={f.parkPct} onChange={(e) => setf('parkPct', e.target.value)} /></Field>
            <Field label="Club house %"><Input type="number" value={f.clubPct} onChange={(e) => setf('clubPct', e.target.value)} /></Field>
            <label className="col-span-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={f.mixed} onChange={(e) => setf('mixed', e.target.checked)} />Mix of plot sizes</label>
          </div>
          <Button size="sm" v="gold" className="mt-3 w-full" disabled={busy} onClick={() => preview()}>{busy ? 'Working…' : 'Preview on map'}</Button>
          {L && <div className="mt-2.5 flex flex-wrap gap-1.5"><Chip><b className="mr-1">{L.plots.length}</b>plots</Chip><Chip>avg <b className="mx-1">{num(ar.reduce((a, b) => a + b, 0) / ar.length)}</b>ft²</Chip><Chip>land <b className="mx-1">{num(E.polyArea(pv.boundary))}</b>ft²</Chip></div>}
          {L && (L.warnings || []).map((w) => <div key={w} className="mt-1.5 text-[11px] text-amber-600">⚠ {w}</div>)}
          <div className="mt-3 flex gap-1.5"><Button size="sm" onClick={backToMark}>← Re-mark land</Button><Button size="sm" v="pri" className="ml-auto" disabled={!pv} onClick={apply}>Apply & save</Button></div>
          <p className="mt-2 text-[11px] text-slate-400">After saving, use <b>Edit plots</b> to merge, split or resize, and <b>3D model</b> to view it.</p>
        </Side>}

        {mode === 'edit' && <div className="absolute left-3 top-[4.2rem] z-20 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-1.5 rounded-xl bg-white/95 p-2 shadow-xl ring-1 ring-slate-200">
          <b className="px-1 font-display text-sm text-slate-900">✎ Edit plots</b>
          <Chip className="border-gold-400/40 bg-gold-50 text-gold-600">{list.length} selected{list.length ? ` · ${num(list.reduce((a, x) => a + x.area, 0), 1)} sq ft` : ' — click plots on the map'}</Chip>
          <Button size="sm" v="gold" disabled={list.length < 2} onClick={() => mergeSelected(ids())}>Merge</Button>
          <Button size="sm" disabled={list.length !== 1} onClick={() => splitModal(ids()[0])}>Split</Button>
          <Button size="sm" disabled={list.length !== 1} onClick={() => resizeModal(ids()[0])}>Resize…</Button>
          <Button size="sm" disabled={list.length !== 1} onClick={() => { S.sel = ids()[0]; S.ptab = 'details'; notify(); }}>Details</Button>
          <Button size="sm" v="danger" disabled={!list.length} onClick={() => deleteModal(ids())}>Remove</Button>
          <span className="mx-0.5 h-5 w-px bg-slate-200" /><Button size="sm" onClick={renumberModal}>Renumber</Button><Button size="sm" onClick={() => undoRedo('undo')}>Undo</Button><Button size="sm" onClick={() => undoRedo('redo')}>Redo</Button>
          <Button size="sm" v="ghost" onClick={() => { S.multi.clear(); notify(); }}>Clear</Button><Button size="sm" v="pri" onClick={doneEdit}>Done</Button>
        </div>}

        {!geo && mode === 'view' && !placing && <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-xl bg-white p-3 text-center text-sm shadow-lg">This land has no map position yet.{adm && <Button size="sm" v="gold" className="ml-2" onClick={enterMark}>Mark land on map</Button>}</div>}
        {placing && <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full bg-slate-900/90 px-4 py-1.5 text-xs font-medium text-white shadow">Click on the map where the centre of the land should be</div>}
        {!is3d && <div className="absolute bottom-3 left-3 z-20 flex flex-wrap gap-x-2 gap-y-0.5 rounded-xl bg-white/90 p-2 text-[11px] shadow">{Object.entries(E.STATUS).map(([k, v]) => <span key={k} className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: v.c }} />{k}</span>)}</div>}
        {S.sel && mode !== 'mark' && mode !== 'divide' && <PlotPanel fixed onClose={() => { S.sel = null; notify(); }} />}
      </div>
    </div>
  );
}
