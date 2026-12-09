import React, { useRef, useState } from 'react';
import * as E from '../lib/engine.js';
import { useStore, S, num, api, toast, modal, confirmBox, isAdmin, notify, emit } from '../lib/store.js';
import { priceFor, layoutDocs } from '../lib/pricing.js';
import { parseGeoFile } from '../lib/geo.js';
import Plan2D from '../components/Plan2D.jsx';
import { Card, PageHead, Button, Icon, Field, Input, Select, THead, cx } from '../components/ui.jsx';
import { UtilBar, utilization } from '../components/Charts.jsx';
import { go } from '../lib/router.js';
import { aiOn } from '../lib/aiContext.js';

const PL = { params: null, pid: null, ai: '', notes: [], cmp: new Set() };
const NUM = [['requiredPlots', 'Required plots'], ['plotArea', 'Preferred plot (sq ft)', 50], ['roadWidth', 'Internal road (ft)'], ['mainRoadWidth', 'Main road (ft)'], ['secondaryRoadWidth', 'Cross road (ft)'], ['parkPct', 'Park / green %', 0.5], ['utilityPct', 'Parking & utility %', 0.5], ['clubPct', 'Club house %', 0.5], ['setback', 'Boundary setback (ft)', 0.5], ['blockSize', 'Plots per block']];

const Fld = ({ l, children, className = '', style }) => <label className={'block min-w-0 ' + className} style={style}><span className="mb-0.5 block truncate text-[10.5px] font-semibold text-slate-500">{l}</span>{children}</label>;
const INP = 'h-8 w-full min-w-0 rounded-md border border-slate-200 bg-slate-50/60 px-2 text-[13px] text-slate-800 placeholder:text-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20';
const I = (p) => <input {...p} className={INP + ' ' + (p.className || '')} />;
const Sel = ({ children, ...p }) => <select {...p} className={INP + ' pr-1'}>{children}</select>;

export default function Planner() {
  useStore();
  const p = S.project, s = p.settings || {};
  if (!PL.params || PL.pid !== p.id) { PL.params = { ...E.DEFAULTS, ...Object.fromEntries(Object.keys(E.DEFAULTS).filter((k) => k in s).map((k) => [k, s[k]])) }; PL.pid = p.id; PL.preview = null; }
  const [, force] = useState(0), re = () => force((x) => x + 1), P = PL.params, adm = isAdmin();
  const u = p.unit || 'sqft', area = E.polyArea(p.boundary);
  const [land, setLand] = useState(() => ({ area: +E.fromSqft(area, u, p.customFactor).toFixed(3), unit: u, cf: p.customFactor || 1, north: p.northDirection || 0, asp: 1.6, lat: p.location?.lat ?? '', lng: p.location?.lng ?? '', addr: p.location?.address || '', sv: { ...(p.surroundings || {}) }, wall: s.wall !== false, house: s.showHouses !== false, trees: s.trees !== false, pts: p.boundary.map((q) => ({ ...q })), share: !!s.shareNeighbours }));
  const L = (k, v) => setLand((x) => ({ ...x, [k]: v }));
  const saveLand = async (extra = {}) => {
    const boundary = extra.boundary || land.pts.map((q) => ({ x: +q.x, y: +q.y }));
    const patch = { boundary, totalArea: Math.round(E.polyArea(boundary)), unit: land.unit, customFactor: +land.cf || 1, northDirection: +land.north, location: { ...p.location, lat: +land.lat || null, lng: +land.lng || null, address: land.addr }, surroundings: land.sv, settings: { ...s, wall: land.wall, showHouses: land.house, trees: land.trees, shareNeighbours: land.share }, ...extra };
    Object.assign(S.project, await api.patch('/projects/' + p.id, patch)); setLand((x) => ({ ...x, pts: S.project.boundary.map((q) => ({ ...q })), area: +E.fromSqft(E.polyArea(S.project.boundary), land.unit, +land.cf || 1).toFixed(3) })); notify(); toast('Land saved');
  };
  const gen = () => { PL.preview = E.generateLayout(p.boundary, P); re(); };
  const ai = async () => {
    if (!(PL.ai || '').trim()) return toast('Write what you want first', true);
    const num = (v) => (Number.isFinite(+v) && +v > 0 ? +v : undefined), ok = ['block', 'row', 'sequential'];
    if (aiOn()) {
      try {
        PL.busyAi = true; re(); const r = await api.post('/ai/layout', { prompt: PL.ai, area: E.polyArea(p.boundary) }), x = r.params || {}, clean = {};
        for (const k of ['requiredPlots', 'plotArea', 'mainRoadWidth', 'roadWidth', 'parkPct', 'clubPct', 'utilityPct']) if (num(x[k]) !== undefined) clean[k] = num(x[k]);
        if (ok.includes(x.numbering)) clean.numbering = x.numbering; if (typeof x.mixed === 'boolean') clean.mixed = x.mixed;
        if (Object.keys(clean).length) { Object.assign(P, clean); PL.notes = r.notes?.length ? r.notes : Object.entries(clean).map(([k, v]) => k + ' → ' + v); PL.busyAi = false; return gen(); }
      } catch { /* fall back to the built-in parser below */ }
      PL.busyAi = false;
    }
    const r = E.parsePrompt(PL.ai); if (!r.notes.length) { re(); return toast('Could not find planning parameters in that sentence', true); } Object.assign(P, r.params); PL.notes = r.notes; gen();
  };
  const apply = () => {
    const pv = PL.preview, sold = S.plots.filter((x) => x.status !== 'Available').length;
    confirmBox(sold ? '⚠ Sold / booked plots will be reset' : 'Apply this layout?', `The ${S.plots.length} current plots${sold ? ` (including <b style="color:#dc2626">${sold} with sales activity</b> – sold, booked, reserved…)` : ''} are replaced by ${pv.plots.length} new plots${sold ? ', and <b>all of them start as Available again</b>. Their buyers stay only inside the saved version; payments, leads and visits that point to them are detached' : ''}. The old layout is saved automatically under <b>Layout versions</b> and can be restored any time.${sold ? ' <br><br>To keep selling on the same plots, use <b>Plan Workspace → ✎ Layout</b> (move / resize / split) instead of generating a new layout.' : ''}`, sold ? 'Reset & apply layout' : 'Apply layout', async () => {
      const docs = layoutDocs(pv, p.id, P.basePrice || s.basePrice || 1850, p.owner || '');
      const d = await api.post(`/projects/${p.id}/layout`, { ...docs, confirmReplace: true, backupName: `Layout before ${new Date().toLocaleString('en-IN')}` });
      Object.assign(S, { plots: d.plots, roads: d.roads, amenities: d.amenities, layouts: d.layouts, project: { ...d.project, settings: { ...d.project.settings, ...P } } }); await api.patch('/projects/' + p.id, { settings: S.project.settings }); S.sel = null; PL.preview = null; emit('layout'); toast(`Layout applied: ${docs.plots.length} plots`); go('workspace');
    });
  };
  const pv = PL.preview, step = pv ? 3 : 2;
  const pts = (i, k) => (e) => setLand((x) => ({ ...x, pts: x.pts.map((z, n) => (n === i ? { ...z, [k]: e.target.value } : z)) }));
  const EX = ['Generate 60 plots with 20 ft internal roads and keep 10% area for parks', '50 plots of ~1000 sq ft with 30 ft main road', '40 प्लॉट काटो, 25 feet की road रखो'];
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"><h1 className="font-display text-lg font-bold leading-tight text-slate-900">Land & auto plotting</h1><div className="flex flex-wrap items-center gap-1">{['Land', 'Parameters', 'Preview', 'Apply'].map((t, i) => <React.Fragment key={t}>{i > 0 && <span className="text-slate-300">›</span>}<span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', i + 1 < step ? 'bg-brand-50 text-brand-700' : i + 1 === step ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-400')}><b className="font-bold">{i + 1 < step ? '✓' : i + 1}</b>{t}</span></React.Fragment>)}</div></div>
        <span className="flex-1" />
        <Button size="sm" onClick={() => go('lands/new')}><Icon n="globe" s={13} />Pick another land on map</Button>
      </div>

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon n="map" s={14} /></span>
          <h3 className="font-display text-sm font-semibold text-slate-900">Land information</h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{num(area)} sq ft · {land.pts.length} pts</span>
          <span className="flex-1" />
          {[['wall', 'Wall'], ['house', 'Houses'], ['trees', 'Trees'], ['share', 'Neighbours on public link']].map(([k, l]) => <label key={k} className={cx('inline-flex cursor-pointer select-none items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition', land[k] ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-400')}><input type="checkbox" hidden checked={land[k]} onChange={(e) => L(k, e.target.checked)} />{land[k] ? '✓' : '+'} {l}</label>)}
          <span className="mx-1 h-4 w-px bg-slate-200" />
            <Button size="sm" disabled={!adm} onClick={() => saveLand({ boundary: E.rectBoundary(E.toSqft(+land.area, land.unit, +land.cf), +land.asp || 1.6) })}>Rectangle from area</Button>
            <Button size="sm" disabled={!adm} onClick={() => { const b = land.pts.map((q) => ({ x: +q.x, y: +q.y })), a = b[b.length - 1], c = b[0]; b.push({ x: E.r1((a.x + c.x) / 2 + 10), y: E.r1((a.y + c.y) / 2 + 10) }); saveLand({ boundary: b }); }}>+ Point</Button>
            <label className={cx('inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold shadow-sm hover:bg-slate-50', !adm && 'pointer-events-none opacity-40')}><Icon n="down" s={12} />Import GeoJSON / KML<input type="file" hidden accept=".json,.geojson,.kml" onChange={async (e) => { const f = e.target.files[0]; if (!f) return; try { const g = parseGeoFile(await f.text(), f.name); await saveLand({ boundary: g.boundary, geo: g.geo, location: { ...p.location, lat: g.lat, lng: g.lng, address: land.addr } }); toast(`Imported boundary · ${num(E.polyArea(g.boundary))} sq ft`); } catch (err) { toast(err.message, true); } }} /></label>
            <Button v="gold" size="sm" disabled={!adm} onClick={() => saveLand()}>Save land</Button>
        </div>
        <div className="space-y-2 px-4 py-3">
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'minmax(0,1.1fr) minmax(0,1fr) minmax(0,.7fr) minmax(0,.7fr) minmax(0,1fr) minmax(0,1fr) minmax(0,2fr) repeat(4,minmax(0,1.2fr))' }}>
            <Fld l="Total area"><I type="number" step="any" value={land.area} onChange={(e) => L('area', e.target.value)} onBlur={() => { const t = E.toSqft(+land.area, land.unit, +land.cf); if (t > 0 && Math.abs(t - area) > 1) saveLand({ boundary: E.scalePolyToArea(land.pts.map((q) => ({ x: +q.x, y: +q.y })), t) }); }} /></Fld>
            <Fld l="Unit"><Sel value={land.unit} onChange={(e) => { L('unit', e.target.value); L('area', +E.fromSqft(area, e.target.value, +land.cf).toFixed(3)); }}>{Object.entries(E.UNITS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Sel></Fld>
            {land.unit === 'custom' && <Fld l="1 unit = ? sq ft"><I type="number" step="any" value={land.cf} onChange={(e) => L('cf', e.target.value)} /></Fld>}
            <Fld l="North (°)"><I type="number" value={land.north} onChange={(e) => L('north', e.target.value)} /></Fld>
            <Fld l="Aspect (L:W)"><I type="number" step="0.1" value={land.asp} onChange={(e) => L('asp', e.target.value)} /></Fld>
            <Fld l="Latitude"><I type="number" step="any" value={land.lat} onChange={(e) => L('lat', e.target.value)} /></Fld>
            <Fld l="Longitude"><I type="number" step="any" value={land.lng} onChange={(e) => L('lng', e.target.value)} /></Fld>
            <Fld l="Address"><I value={land.addr} onChange={(e) => L('addr', e.target.value)} /></Fld>
            {[['north', '↑ North side'], ['south', '↓ South side'], ['east', '→ East side'], ['west', '← West side']].map(([d, l]) => <Fld key={d} l={l}><I value={land.sv[d] || ''} placeholder="School, Highway…" onChange={(e) => setLand((x) => ({ ...x, sv: { ...x.sv, [d]: e.target.value } }))} /></Fld>)}
          </div>
            <details className="group min-w-0">
              <summary className="inline-flex cursor-pointer select-none list-none items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600"><span className="inline-block transition-transform group-open:rotate-90">›</span>Boundary points (ft) · {land.pts.length}<span className="font-medium normal-case tracking-normal text-slate-300"> — also draggable in the plan</span></summary>
              <div className="thin-scroll mt-1.5 flex max-h-36 flex-wrap gap-x-3 gap-y-1.5 overflow-auto pr-1">{land.pts.map((q, i) => <div key={i} className="flex min-w-[170px] flex-1 items-center gap-1"><span className="w-5 text-right text-[11px] text-slate-400">{i + 1}</span><I type="number" step="any" value={q.x} onChange={pts(i, 'x')} /><I type="number" step="any" value={q.y} onChange={pts(i, 'y')} /><button className="px-1 text-slate-300 hover:text-red-500" onClick={() => { if (land.pts.length <= 3) return toast('A boundary needs at least 3 points', true); saveLand({ boundary: land.pts.filter((_, k) => k !== i).map((z) => ({ x: +z.x, y: +z.y })) }); }}>✕</button></div>)}</div>
            </details>
        </div>
      </Card>

      <div className="grid items-stretch gap-2.5" style={{ gridTemplateColumns: 'minmax(0,4fr) minmax(0,8fr)' }}>
        <Card pad={false}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-gold-500/15 text-gold-600"><Icon n="magic" s={14} /></span><h3 className="whitespace-nowrap font-display text-sm font-semibold text-slate-900">AI assistant</h3><span className="flex-1" /><span title={aiOn() ? 'AI · English / हिन्दी / Hinglish' : 'Basic parser — add AI_API_KEY for full AI'} className={cx('whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold', aiOn() ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>{aiOn() ? '● AI on' : 'Basic'}</span><Button v="pri" size="sm" className="whitespace-nowrap" disabled={PL.busyAi} onClick={ai}><Icon n="magic" s={13} />{PL.busyAi ? 'AI is reading…' : aiOn() ? 'Ask AI' : 'Interpret'}</Button></div>
          <div className="p-3">
            <textarea rows={2} className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-[13px] focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20" placeholder="इस जमीन में 50 प्लॉट काटो, हर प्लॉट लगभग 1000 square feet का हो और बीच में 30 feet की main road रखो।" value={PL.ai} onChange={(e) => { PL.ai = e.target.value; re(); }} />
            <div className="mt-1.5 flex flex-wrap gap-1">{EX.map((x) => <button key={x} className="max-w-full truncate rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-500 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800" onClick={() => { PL.ai = x; re(); }}>{x}</button>)}</div>
            {PL.notes.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{PL.notes.map((n, i) => <span key={i} className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-800">{n}</span>)}</div>}
          </div>
        </Card>
        <Card pad={false}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon n="settings" s={14} /></span><h3 className="font-display text-sm font-semibold text-slate-900">Planning parameters</h3><span className="flex-1" /><label className={cx('inline-flex cursor-pointer select-none items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition', P.mixed ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-400')}><input type="checkbox" hidden checked={!!P.mixed} onChange={(e) => { P.mixed = e.target.checked; re(); }} />{P.mixed ? '✓' : '+'} Mixed orientation</label><Button v="gold" size="sm" onClick={gen}><Icon n="layers" s={13} />Generate preview</Button></div>
          <div className="p-3">
            <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(104px,1fr))' }}>{NUM.map(([k, l, st = 1]) => <Fld key={k} l={l}><I type="number" step={st} value={P[k]} onChange={(e) => { P[k] = +e.target.value; re(); }} /></Fld>)}
              <Fld l="Numbering"><Sel value={P.numbering} onChange={(e) => { P.numbering = e.target.value; re(); }}>{[['block', 'Block (A-01)'], ['sequential', 'Sequential'], ['row', 'Row-wise'], ['custom', 'Custom']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Sel></Fld>
              <Fld l="Prefix / start"><div className="flex gap-1"><I value={P.prefix} onChange={(e) => { P.prefix = e.target.value; re(); }} /><I type="number" value={P.startNumber} onChange={(e) => { P.startNumber = +e.target.value; re(); }} /></div></Fld><div className="self-end rounded-md bg-slate-50 px-2 py-1.5 text-[11px] leading-snug text-slate-400" style={{ gridColumn: 'span 3' }}>Plot size is auto-adjusted so the requested count fits the boundary.</div></div>
          </div>
        </Card>
      </div>

      {pv && <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon n="grid" s={14} /></span><h3 className="font-display text-sm font-semibold text-slate-900">Preview</h3><span className="text-[11px] text-slate-400">nothing is changed until you confirm</span><span className="flex-1" /><span className="text-[11px] text-slate-400">{adm ? 'Current layout is saved as a version first.' : 'Only Admin can apply layouts.'}</span><Button v="gold" size="sm" disabled={!adm} onClick={apply}>Confirm & apply layout</Button></div>
        <div className="grid gap-4 p-4" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
          <div className="h-72 overflow-hidden rounded-xl border border-slate-200"><Plan2D fitKey={pv} host={{ data: () => ({ boundary: p.boundary, plots: pv.plots, roads: pv.roads, amenities: pv.amenities, gates: pv.gates, project: p }), filterSet: () => null, selected: () => null }} /></div>
          <div className="min-w-0">
            <div className="flex items-center gap-3"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-full font-display text-sm font-bold text-brand-800" style={{ background: `conic-gradient(#1c6334 ${pv.score * 3.6}deg,#e5ece6 0)` }}><span className="grid h-10 w-10 place-items-center rounded-full bg-white">{pv.score}%</span></div><div><b className="text-sm">Optimization score</b><div className="text-xs text-slate-500">{pv.plots.length} plots · {pv.roads.length} roads</div></div></div>
            <div className="mt-2.5 space-y-1">{Object.entries(pv.breakdown).map(([k, v]) => <div key={k} className="flex items-center gap-2 text-[11px]"><span className="w-24 shrink-0 truncate text-slate-500">{k}</span><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><i className="block h-full" style={{ width: v * 100 + '%', background: v > 0.8 ? '#22c55e' : v > 0.5 ? '#f59e0b' : '#ef4444' }} /></div></div>)}</div>
            <ul className="mt-2.5 list-disc pl-4 text-xs text-slate-600">{pv.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>{pv.warnings.map((w, i) => <p key={i} className="mt-1 text-xs text-amber-700">⚠ {w}</p>)}
            <div className="mt-3"><UtilBar u={utilization(pv.stats)} /></div>
          </div>
        </div>
      </Card>}
      <Versions />
    </div>
  );
}

function Versions() {
  const p = S.project, [, force] = useState(0), re = () => force((x) => x + 1), ls = [...S.layouts].reverse();
  const get = (id) => { if (id === 'current') return { name: 'Current (live)', n: S.plots.length, avg: S.plots.reduce((a, x) => a + x.area, 0) / (S.plots.length || 1), score: p.layout?.score, roads: p.layout?.stats?.roads, plots: S.plots.reduce((a, x) => a + x.area, 0), total: p.totalArea }; const v = S.layouts.find((x) => x.id === id); return { name: v.name, n: v.plotCount, avg: (v.stats?.plots || 0) / (v.plotCount || 1), score: v.score, roads: v.stats?.roads, plots: v.stats?.plots, total: v.stats?.total }; };
  const ids = [...PL.cmp].slice(-2), a = ids.length === 2 && get(ids[0]), b = ids.length === 2 && get(ids[1]);
  const row = (l, f, hi = 1) => { const x = f(a), y = f(b); return <tr key={l} className="border-b border-slate-100"><td className="px-3 py-1.5">{l}</td><td className={cx('px-3 text-right', x * hi > y * hi && 'font-bold text-emerald-600')}>{num(x, 1)}</td><td className={cx('px-3 text-right', y * hi > x * hi && 'font-bold text-emerald-600')}>{num(y, 1)}</td></tr>; };
  const tick = (id) => (e) => { e.target.checked ? PL.cmp.add(id) : PL.cmp.delete(id); re(); };
  return (
    <Card className="mt-4" title="Layout versions" sub="previous layouts are never destroyed — every apply auto-saves the old one">
      <div className="mb-3 flex items-center gap-3"><Button size="sm" disabled={!isAdmin()} onClick={() => modal({ title: 'Save layout version', fields: [{ name: 'name', label: 'Version name', value: 'Master Plan V' + (S.layouts.length + 1), full: true }], onOk: async (v) => { await api.post(`/projects/${p.id}/save-version`, { name: v.name }); S.layouts = (await api.get('/bootstrap?projectId=' + p.id)).layouts; notify(); toast('Version saved'); } })}>Save current layout as version…</Button><span className="text-xs text-slate-500">Tick two versions (or one + current) to compare.</span></div>
      <div className="overflow-auto"><table className="w-full text-sm"><THead cols={['', 'Name', 'Saved', 'By', { t: 'Plots', num: true }, { t: 'Sold', num: true }, { t: 'Score', num: true }, '']} /><tbody>
        <tr className="border-b border-slate-100"><td className="px-3"><input type="checkbox" className="accent-brand-700" checked={PL.cmp.has('current')} onChange={tick('current')} /></td><td className="px-3 font-semibold">Current (live)</td><td>—</td><td>—</td><td className="px-3 text-right">{S.plots.length}</td><td className="px-3 text-right">{S.plots.filter((x) => x.status === 'Sold').length}</td><td className="px-3 text-right">{p.layout?.score ?? '—'}</td><td /></tr>
        {ls.map((v) => <tr key={v.id} className="border-b border-slate-100"><td className="px-3"><input type="checkbox" className="accent-brand-700" checked={PL.cmp.has(v.id)} onChange={tick(v.id)} /></td><td className="px-3">{v.name}</td><td className="px-3 text-slate-500">{new Date(v.createdAt).toLocaleString('en-IN')}</td><td className="px-3">{v.createdBy}</td><td className="px-3 text-right">{v.plotCount}</td><td className="px-3 text-right">{v.sold}</td><td className="px-3 text-right">{v.score ?? '—'}</td><td className="px-3 text-right"><Button size="sm" disabled={!isAdmin()} onClick={() => confirmBox('Restore version', `The live layout is auto-saved as a new version, then this version becomes live.${S.plots.some((x) => x.status !== 'Available') ? '<br><br><b style="color:#dc2626">Plots sold / booked right now will go back to the status stored in that version.</b> They stay available in the auto-saved copy.' : ''}`, 'Restore', async () => { const d = await api.post(`/layouts/${v.id}/restore`, { confirmReplace: true }); Object.assign(S, { plots: d.plots, roads: d.roads, amenities: d.amenities, layouts: d.layouts, project: d.project }); emit('layout'); toast('Layout restored'); })}>Restore</Button></td></tr>)}</tbody></table></div>
      {a && <table className="mt-4 w-full max-w-lg text-sm"><THead cols={['Compare', { t: a.name, num: true }, { t: b.name, num: true }]} /><tbody>{row('Plots', (z) => z.n)}{row('Avg plot (sq ft)', (z) => z.avg)}{row('Score %', (z) => z.score || 0)}{row('Plot area %', (z) => ((z.plots || 0) / (z.total || 1)) * 100)}{row('Road area %', (z) => ((z.roads || 0) / (z.total || 1)) * 100, -1)}</tbody></table>}
    </Card>
  );
}
