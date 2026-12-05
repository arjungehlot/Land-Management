import React, { useEffect, useRef, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, loadProject, emit, isAdmin } from '../lib/store.js';
import { drawThumb } from '../lib/view2d.js';
import { fromLatLngRing, parseGeoFile, ringArea } from '../lib/geo.js';
import { geocode } from '../lib/maps.js';
import { drawOthers } from '../lib/mapOverlay.js';
import { layoutDocs } from '../lib/pricing.js';
import { drawLayout } from '../lib/mapOverlay.js';
import { Button, Card, Icon, PageHead, Field, Input, Select, Chip, Tabs, Empty } from '../components/ui.jsx';
import MapCanvas from '../components/MapCanvas.jsx';
import LayoutEditor from '../components/LayoutEditor.jsx';
import { go } from '../lib/router.js';

const bestId = (vs) => vs.reduce((a, v) => (!a || v.L.score > a.L.score ? v : a), null).id;
function FormatThumb({ v, B, on, onPick, best }) {
  const c = useRef(null);
  useEffect(() => { if (c.current) drawThumb(c.current, { boundary: B, plots: v.L.plots, roads: v.L.roads, amenities: v.L.amenities }, 300, 200); }, [v, B]);
  return (
    <button onClick={onPick} className={'rounded-xl border-2 p-1.5 text-left transition ' + (on ? 'border-brand-700 bg-brand-50 shadow' : 'border-slate-200 hover:border-slate-300')}>
      <canvas ref={c} className="w-full rounded-lg" />
      <div className="mt-1 flex items-center gap-1.5 px-0.5"><b className="text-xs text-slate-800">{v.label}</b>{best && <span className="rounded bg-gold-500/20 px-1 text-[9px] font-bold text-amber-700">BEST FIT</span>}<span className="flex-1" /><span className="text-[11px] font-semibold text-slate-600">{v.L.plots.length} plots</span></div>
      <div className="px-0.5 text-[10px] leading-tight text-slate-400">{v.sub}</div>
    </button>
  );
}

export default function LandWizard() {
  useStore();
  const [f, setF] = useState({ name: 'Sharma Nagar Phase 2', address: '', src: 'map', area: 50000, unit: 'sqft', aspect: 1.5, pts: '0,0\n300,0\n300,170\n150,230\n0,170', basePrice: 1850, divBy: 'size', divVal: 1000, roadWidth: 20, parkPct: 8, clubPct: 3, parkingPct: 3, tankPct: 2, mixed: true });
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setPv(null); };
  const [pv, setPv] = useState(null), [busy, setBusy] = useState(false), [ringArea_, setRingArea] = useState(0), [file, setFile] = useState(null), [q, setQ] = useState('');
  const M = useRef({}), cv = useRef(null), ringRef = useRef([]);

  const ring = () => ringRef.current.map((c) => ({ lat: c.lat, lng: c.lng }));
  const onMap = (L, map) => {
    const poly = L.polygon([], { color: '#facc15', weight: 3, fillColor: '#facc15', fillOpacity: 0.25 }).addTo(map), markers = [];
    M.current = { L, map, poly, markers, overlay: null };
    try { const h = JSON.parse(sessionStorage.getItem('newLandAt') || 'null'); sessionStorage.removeItem('newLandAt'); if (h) map.setView([h.lat, h.lng], Math.min(h.z || 17, 19)); } catch {}
    drawOthers(L, map, null);
    const upd = () => { const pts = markers.map((m) => m.getLatLng()); ringRef.current = pts; poly.setLatLngs(pts); setRingArea(pts.length >= 3 ? ringArea(pts.map((c) => ({ lat: c.lat, lng: c.lng }))) : 0); setPv(null); };
    const addPt = (latlng) => { const mk = L.marker(latlng, { draggable: true, icon: L.divIcon({ className: 'lf-lbl', iconSize: [0, 0], html: '<span class="lf-dot"></span>' }) }).addTo(map); mk.on('drag', upd); markers.push(mk); upd(); };
    M.current.addPt = addPt; M.current.upd = upd;
    map.on('click', (e) => addPt(e.latlng));
  };
  const search = async () => { const m = M.current; if (!q.trim() || !m.map) return; try { const r = await geocode(q); if (!r) return toast('Place not found', true); m.map.fitBounds(r.bounds, { maxZoom: 18 }); if (!f.address) set('address', r.name); } catch { toast('Search failed – check internet', true); } };
  const undoPt = () => { const m = M.current; if (m.markers?.length) { m.map.removeLayer(m.markers.pop()); m.upd(); } };
  const clearPts = () => { const m = M.current; if (!m.markers) return; m.markers.splice(0).forEach((x) => m.map.removeLayer(x)); m.upd(); m.overlay?.clear(); m.overlay = null; };

  const getBoundary = async () => {
    if (f.src === 'map') { const r = ring(); if (r.length < 3) throw new Error('Click at least 3 corners of the land on the map'); const x = fromLatLngRing(r); return { boundary: x.boundary, geo: x.geo, lat: x.geo.lat0, lng: x.geo.lng0 }; }
    if (f.src === 'rect') { const sq = E.toSqft(+f.area, f.unit); if (!(sq > 500)) throw new Error('Enter a valid land area'); return { boundary: E.rectBoundary(sq, +f.aspect || 1.5) }; }
    if (f.src === 'pts') { const pts = f.pts.split(/\n/).map((l) => l.trim().split(/[,\s]+/).map(Number)).filter((a) => a.length >= 2 && a.every(Number.isFinite)).map(([x, y]) => ({ x, y })); if (pts.length < 3) throw new Error('Enter at least 3 corners'); const b = E.bbox(pts); return { boundary: pts.map((p) => ({ x: E.r1(p.x - b.minX), y: E.r1(p.y - b.minY) })) }; }
    if (!file) throw new Error('Choose a GeoJSON or KML file'); return parseGeoFile(await file.text(), file.name);
  };
  const params = (B) => { const A = E.polyArea(B), byCount = f.divBy === 'count', req = byCount ? Math.max(2, Math.round(+f.divVal)) : Math.max(2, Math.round((A * 0.5) / Math.max(150, +f.divVal))); return { requiredPlots: req, plotArea: byCount ? Math.round((A * 0.5) / req) : +f.divVal, roadWidth: +f.roadWidth || 20, parkPct: +f.parkPct || 0, clubPct: +f.clubPct || 0, parkingPct: +f.parkingPct || 0, tankPct: +f.tankPct || 0, mixed: f.mixed }; };

  const showOnMap = (G, L) => { const m = M.current; if (G.geo && m.map && f.src === 'map') { m.overlay?.clear(); m.overlay = drawLayout(m.L, m.map, G.geo, { boundary: G.boundary, plots: L.plots, roads: L.roads, amenities: L.amenities, gates: (L.gates || []).map((g) => ({ ...g })) }); } };
  const preview = async () => {
    setBusy(true); await new Promise((r) => setTimeout(r, 30));
    try {
      const G = await getBoundary(), P = params(G.boundary), variants = [];
      for (const st of E.LAYOUT_STYLES) { variants.push({ ...st, L: E.generateLayout(G.boundary, { ...P, style: st.id }) }); await new Promise((r) => setTimeout(r, 0)); }
      const first = variants.reduce((a, v) => (!a || v.L.score > a.L.score ? v : a), null);   // start on the best scoring format
      setPv({ ...G, P, variants, styleId: first.id, L: clone(first.L), hist: [] });
      showOnMap(G, first.L); if (f.src === 'map' && M.current.overlay) M.current.overlay.fit();
    } catch (e) { toast(e.message, true); }
    setBusy(false);
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const pickStyle = (id) => { const v = pv.variants.find((q) => q.id === id); setPv({ ...pv, styleId: id, L: clone(v.L), hist: [] }); showOnMap(pv, v.L); };
  const editL = (L2) => { setPv((x) => ({ ...x, L: L2, hist: [...x.hist.slice(-29), x.L] })); showOnMap(pv, L2); };
  const undoL = () => { if (!pv?.hist.length) return; const L2 = pv.hist[pv.hist.length - 1]; setPv({ ...pv, L: L2, hist: pv.hist.slice(0, -1) }); showOnMap(pv, L2); };
  const resetL = () => pickStyle(pv.styleId);

  const create = async () => {
    if (!pv) return; setBusy(true);
    try {
      const { boundary: B, P, L, geo } = pv, A = Math.round(E.polyArea(B)), base = +f.basePrice || 1850;
      const g = geo || null, doc = { name: f.name || 'New land', unit: f.unit, customFactor: 1, owner: S.user.name, location: { address: f.address, lat: g ? +g.lat0.toFixed(6) : null, lng: g ? +g.lng0.toFixed(6) : null, geo: g }, totalArea: A, boundary: B, northDirection: 0, surroundings: { north: 'Main Road', south: 'Residential Area', east: 'Open Land', west: 'Market' }, settings: { ...E.DEFAULTS, ...P, wall: true, showHouses: true, basePrice: base, trees: true, shareNeighbours: true }, layout: null };
      const np = await api.post('/projects', doc);
      await api.post(`/projects/${np.id}/layout`, { ...layoutDocs(L, np.id, base, S.user.name), backupName: 'Initial layout' });
      await loadProject(np.id); emit('layout'); toast(`${doc.name}: ${L.plots.length} plots created`); go(g ? 'map' : 'workspace');
    } catch (e) { setBusy(false); }
  };

  if (!isAdmin()) return <Card><Empty>Only Admin can add lands. Switch the user (top right) to “Admin”.</Empty></Card>;
  const L = pv?.L, ar = L ? L.plots.map((p) => p.area) : [];
  const SRC = [['map', 'Satellite map'], ['rect', 'Area'], ['pts', 'Corners'], ['file', 'File']];
  return (
    <div>
      <PageHead title="Add land & divide into plots" sub="Mark the real land on the satellite map, set how it should be divided, preview and create"><Button onClick={() => go('lands')}>← Lands</Button></PageHead>
      <div className="grid gap-4 xl:grid-cols-[400px_1fr]">
        <div className="space-y-4">
          <Card title="1 · Land">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Land / project name" className="col-span-2"><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="Location / address" className="col-span-2"><Input value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Village / sector / city" /></Field>
              <div className="col-span-2"><Tabs value={f.src} onChange={(v) => set('src', v)} items={SRC} /></div>
              {f.src === 'map' && <div className="col-span-2 rounded-lg bg-brand-50 p-2.5 text-xs text-brand-900">Click on the map to mark each corner of the land. Drag a corner dot to adjust it. Zoom in close for accuracy.{ringArea_ > 0 && <div className="mt-1 text-sm font-semibold">Marked area: {num(ringArea_)} sq ft <span className="font-normal text-brand-700">({num(ringArea_ / 43560, 2)} acre)</span></div>}</div>}
              {f.src === 'rect' && <><Field label="Land area"><Input type="number" value={f.area} onChange={(e) => set('area', e.target.value)} /></Field><Field label="Unit"><Select value={f.unit} onChange={(e) => set('unit', e.target.value)}>{Object.entries(E.UNITS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field><Field label="Length : width"><Input type="number" step="0.1" value={f.aspect} onChange={(e) => set('aspect', e.target.value)} /></Field></>}
              {f.src === 'pts' && <Field label="Corners — one “x,y” per line, in feet" className="col-span-2"><textarea rows={5} className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs" value={f.pts} onChange={(e) => set('pts', e.target.value)} /></Field>}
              {f.src === 'file' && <Field label="GeoJSON / KML file" className="col-span-2"><input type="file" accept=".geojson,.json,.kml" onChange={(e) => { setFile(e.target.files[0]); setPv(null); }} className="text-sm" /></Field>}
            </div>
          </Card>
          <Card title="2 · Divide">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Divide by"><Select value={f.divBy} onChange={(e) => set('divBy', e.target.value)}><option value="size">Plot size (sq ft)</option><option value="count">Number of plots</option></Select></Field>
              <Field label="Value"><Input type="number" value={f.divVal} onChange={(e) => set('divVal', e.target.value)} /></Field>
              <Field label="Road width (ft)"><Input type="number" value={f.roadWidth} onChange={(e) => set('roadWidth', e.target.value)} /></Field>
              <Field label="Base rate (₹/sq ft)"><Input type="number" value={f.basePrice} onChange={(e) => set('basePrice', e.target.value)} /></Field>
              <Field label="Garden %"><Input type="number" value={f.parkPct} onChange={(e) => set('parkPct', e.target.value)} /></Field>
              <Field label="Club house %"><Input type="number" value={f.clubPct} onChange={(e) => set('clubPct', e.target.value)} /></Field>
              <Field label="Parking %"><Input type="number" value={f.parkingPct} onChange={(e) => set('parkingPct', e.target.value)} /></Field>
              <Field label="Water tank / utility %"><Input type="number" value={f.tankPct} onChange={(e) => set('tankPct', e.target.value)} /></Field>
              <div className="col-span-2 -mt-1 text-[11px] text-slate-400">Put 0 to leave one out. You get 6 layout formats to choose from, and can move / resize them afterwards.</div>
              <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.mixed} onChange={(e) => set('mixed', e.target.checked)} />Mix of plot sizes</label>
            </div>
          </Card>
          <div className="flex gap-2"><Button v="gold" className="flex-1" disabled={busy} onClick={preview}>{busy ? 'Working…' : 'Preview division'}</Button><Button v="pri" className="flex-1" disabled={!pv || busy} onClick={create}>Create land</Button></div>
        </div>
        <div className="space-y-3">
          {f.src === 'map' ? <Card pad={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-2.5">
              <div className="flex min-w-[220px] flex-1 gap-1.5"><Input placeholder="Search a place, village or address…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} /><Button onClick={search}><Icon n="search" s={14} /></Button></div>
              <Button size="sm" onClick={undoPt}>Undo point</Button><Button size="sm" onClick={clearPts}>Clear</Button>
            </div>
            <MapCanvas onMap={onMap} className="h-[520px]" />
          </Card> : <Card title="Preview"><div className="text-sm text-slate-400">{pv ? 'Plan preview below.' : 'Press “Preview division” to see how the land is cut.'}</div></Card>}
          {pv && <Card title="Choose a layout format" action={<span className="text-xs text-slate-400">same land, {pv.variants.length} ways to arrange it</span>}>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">{pv.variants.map((v) => <FormatThumb key={v.id} v={v} B={pv.boundary} on={v.id === pv.styleId} onPick={() => pickStyle(v.id)} best={v.id === bestId(pv.variants)} />)}</div>
          </Card>}
          {pv && <Card title="Edit the plan" action={<div className="flex flex-wrap gap-1.5"><Chip><b className="mr-1">{L.plots.length}</b>plots</Chip><Chip>avg <b className="mx-1">{num(ar.reduce((a, b) => a + b, 0) / (ar.length || 1))}</b>ft²</Chip><Chip>{num(Math.min(...ar))}–{num(Math.max(...ar))} ft²</Chip><Chip>{L.amenities.length} amenities</Chip><Chip>score <b className="ml-1">{L.score}</b></Chip></div>}>
            <LayoutEditor L={L} boundary={pv.boundary} onChange={editL} onUndo={undoL} canUndo={pv.hist.length > 0} onReset={resetL} />
            {(L.warnings || []).map((w) => <div key={w} className="mt-2 text-xs text-amber-600">⚠ {w}</div>)}
          </Card>}
        </div>
      </div>
    </div>
  );
}
