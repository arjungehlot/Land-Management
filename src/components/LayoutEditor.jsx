import React, { useEffect, useRef, useState } from 'react';
import * as E from '../lib/engine.js';
import { toast, num } from '../lib/store.js';
import { Button, Input } from './ui.jsx';

const AMC = { garden: ['#c5e8b9', '#2f7d32'], club: ['#e6d9f5', '#6d4aa8'], tank: ['#cfe3f7', '#2f78c4'], parking: ['#d5d9df', '#556070'] };
const W = 900, H = 540, HK = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const hp = (r, k) => ({ x: k.includes('w') ? r.x0 : k.includes('e') ? r.x1 : (r.x0 + r.x1) / 2, y: k.includes('s') ? r.y0 : k.includes('n') ? r.y1 : (r.y0 + r.y1) / 2 });
const CUR = { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' };
const DEF_AREA = { club: 4500, parking: 3500, garden: 6000, tank: 900 };

// Interactive preview of a generated layout: drag / resize / add / remove club, parking, garden and water tank.
export default function LayoutEditor({ L, boundary, onChange, onUndo, canUndo, onReset }) {
  const cv = useRef(null), S = useRef({ ghost: null, drag: null }), [sel, setSel] = useState(null), [, bump] = useState(0), [wh, setWh] = useState({ w: '', h: '' });
  const A = E.polyArea(boundary), b = E.bbox(boundary), m = 30, bw = b.maxX - b.minX, bh = b.maxY - b.minY, s = Math.min((W - 2 * m) / bw, (H - 2 * m) / bh), ox = (W - bw * s) / 2 - b.minX * s, oy = (H + bh * s) / 2 + b.minY * s;
  const P = (x, y) => [ox + x * s, oy - y * s], inv = (px, py) => ({ x: (px - ox) / s, y: (oy - py) / s });
  const amen = (id) => L.amenities.find((a) => a.id === id), selA = sel && amen(sel);

  useEffect(() => { if (sel && !amen(sel)) setSel(null); }, [L]);
  useEffect(() => { const a = sel && amen(sel); setWh(a ? { w: String(Math.round(a.rect.x1 - a.rect.x0)), h: String(Math.round(a.rect.y1 - a.rect.y0)) } : { w: '', h: '' }); }, [sel, L]);

  const draw = () => {
    const c = cv.current; if (!c) return; const dpr = window.devicePixelRatio || 1; c.width = W * dpr; c.height = H * dpr;
    const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = '#e9eef3'; x.fillRect(0, 0, W, H);
    const path = () => { x.beginPath(); boundary.forEach((p, i) => { const [a, bb] = P(p.x, p.y); i ? x.lineTo(a, bb) : x.moveTo(a, bb); }); x.closePath(); };
    path(); x.fillStyle = '#f7f4ea'; x.fill(); x.save(); path(); x.clip();
    const rect = (r, f, st, lw = 0.7) => { const [x0, y0] = P(r.x0, r.y1), [x1, y1] = P(r.x1, r.y0); x.fillStyle = f; x.fillRect(x0, y0, x1 - x0, y1 - y0); if (st) { x.strokeStyle = st; x.lineWidth = lw; x.strokeRect(x0 + lw / 2, y0 + lw / 2, x1 - x0 - lw, y1 - y0 - lw); } };
    for (const r of L.roads) rect(r.rect || E.roadRect(r), '#6d7683');
    const g = S.current.ghost, gr = g && g.rect;
    const hit = new Set(gr && !g.bad ? L.plots.filter((p) => E.rectOverlap(gr, p.rect || E.plotRect(p), 1)).map((p) => p.id) : []);
    for (const p of L.plots) rect(p.rect || E.plotRect(p), hit.has(p.id) ? '#f59e0b' : '#34c25f', '#ffffff', 0.7);
    for (const a of L.amenities) { const r = g && g.id === a.id ? gr : a.rect, [fill, st] = AMC[a.type] || AMC.garden; rect(r, fill + 'ee', st, a.id === sel ? 2.2 : 1.2); }
    x.restore(); path(); x.strokeStyle = '#0d1b33'; x.lineWidth = 2; x.stroke();
    // amenity labels
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const a of L.amenities) {
      const r = g && g.id === a.id ? gr : a.rect, [x0, y0] = P(r.x0, r.y1), [x1, y1] = P(r.x1, r.y0), wpx = x1 - x0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, st = (AMC[a.type] || AMC.garden)[1];
      x.fillStyle = st; x.font = '700 11px Inter, sans-serif'; const nm = a.name, tw = x.measureText(nm).width;
      if (wpx > 30) { if (tw > wpx - 6 && wpx > 50) { const words = nm.split(' '); words.forEach((wd, i) => x.fillText(wd, cx, cy - ((words.length - 1) * 6) + i * 12)); } else x.fillText(nm, cx, cy - 6); x.font = '600 10px Inter, sans-serif'; x.fillText(`${Math.round(r.x1 - r.x0)}×${Math.round(r.y1 - r.y0)} ft`, cx, cy + (tw > wpx - 6 && wpx > 50 ? 22 : 7)); }
    }
    if (g && g.bad) { const [x0, y0] = P(gr.x0, gr.y1), [x1, y1] = P(gr.x1, gr.y0); x.strokeStyle = '#dc2626'; x.lineWidth = 2.5; x.setLineDash([6, 4]); x.strokeRect(x0, y0, x1 - x0, y1 - y0); x.setLineDash([]); x.fillStyle = '#dc2626'; x.font = '700 11px Inter, sans-serif'; x.fillText('✕ ' + g.bad, (x0 + x1) / 2, y0 - 10); }
    const a = sel && amen(sel); if (a) { const r = g && g.id === a.id ? gr : a.rect; for (const k of HK) { const q = hp(r, k), [hx, hy] = P(q.x, q.y); x.fillStyle = '#fff'; x.strokeStyle = '#b8860b'; x.lineWidth = 2; x.fillRect(hx - 5, hy - 5, 10, 10); x.strokeRect(hx - 5, hy - 5, 10, 10); } }
    for (const q of L.gates || []) { const [gx, gy] = P(q.x, q.y); x.fillStyle = q.type === 'entry' ? '#15803d' : '#b91c1c'; x.font = '700 10px Inter, sans-serif'; x.fillText(q.type === 'entry' ? '▶ ENTRY' : 'EXIT ◀', Math.min(W - 30, Math.max(30, gx)), Math.min(H - 8, Math.max(8, gy))); }
  };
  useEffect(draw, [L, sel, boundary]);

  const pos = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const hitHandle = (px, py) => { const a = sel && amen(sel); if (!a) return null; for (const k of HK) { const q = hp(a.rect, k), [hx, hy] = P(q.x, q.y); if (Math.abs(hx - px) <= 8 && Math.abs(hy - py) <= 8) return k; } return null; };
  const hitAmen = (px, py) => { const w = inv(px, py); for (let i = L.amenities.length - 1; i >= 0; i--) { const r = L.amenities[i].rect; if (w.x >= r.x0 && w.x <= r.x1 && w.y >= r.y0 && w.y <= r.y1) return L.amenities[i]; } return null; };
  const problem = (id, r) => {
    if (r.x1 - r.x0 < 12 || r.y1 - r.y0 < 12) return 'too small (min 12 ft)';
    if (!E.rectInPoly(r, boundary, 0)) return 'must stay inside the land';
    const o = L.amenities.find((a) => a.id !== id && E.rectOverlap(r, a.rect, 1)); return o ? 'overlaps ' + o.name : null;
  };
  const apply = (id, r, note) => {
    const a = amen(id), plots = L.plots.filter((p) => !E.rectOverlap(r, p.rect || E.plotRect(p), 1)), removed = L.plots.length - plots.length;
    const amenities = L.amenities.map((q) => (q.id === id ? { ...q, rect: r, area: Math.round(E.rectArea(r)) } : q));
    onChange({ ...L, plots, amenities, stats: E.computeStats(boundary, plots, L.roads, amenities, A) });
    if (removed) toast(`${removed} plot${removed > 1 ? 's' : ''} replaced by ${a.name}${note ? '' : ' · Undo to bring back'}`);
  };
  const down = (e) => {
    if (e.button !== 0) return; const [px, py] = pos(e); cv.current.focus(); const hk = hitHandle(px, py), w = inv(px, py);
    if (hk) { S.current.drag = { type: 'resize', k: hk, id: sel, r0: { ...amen(sel).rect } }; cv.current.setPointerCapture(e.pointerId); return; }
    const a = hitAmen(px, py); if (a) { setSel(a.id); S.current.drag = { type: 'move', id: a.id, r0: { ...a.rect }, w0: w }; cv.current.setPointerCapture(e.pointerId); } else setSel(null);
  };
  const move = (e) => {
    const [px, py] = pos(e), d = S.current.drag;
    if (!d) { const hk = hitHandle(px, py); cv.current.style.cursor = hk ? CUR[hk] : hitAmen(px, py) ? 'move' : 'default'; return; }
    const w = inv(px, py), r = { ...d.r0 };
    if (d.type === 'move') { const dx = Math.round(w.x - d.w0.x), dy = Math.round(w.y - d.w0.y); r.x0 += dx; r.x1 += dx; r.y0 += dy; r.y1 += dy; }
    else { if (d.k.includes('w')) r.x0 = Math.round(w.x); if (d.k.includes('e')) r.x1 = Math.round(w.x); if (d.k.includes('s')) r.y0 = Math.round(w.y); if (d.k.includes('n')) r.y1 = Math.round(w.y); if (r.x0 > r.x1 - 1) [r.x0, r.x1] = [r.x1 - 1, r.x1]; if (r.y0 > r.y1 - 1) [r.y0, r.y1] = [r.y1 - 1, r.y1]; }
    S.current.ghost = { id: d.id, rect: r, bad: problem(d.id, r) }; draw();
  };
  const up = () => {
    const d = S.current.drag, g = S.current.ghost; S.current.drag = null; S.current.ghost = null;
    if (d && g) { const same = ['x0', 'x1', 'y0', 'y1'].every((k) => g.rect[k] === d.r0[k]); if (g.bad) toast(`Not placed – ${g.bad}`, true); else if (!same) { apply(d.id, g.rect); return; } }
    draw();
  };
  const add = (type, name) => {
    const n = L.amenities.filter((a) => a.type === type).length, nm = n ? `${name} ${n + 1}` : name, area = Math.min(DEF_AREA[type], A * 0.08);
    const r = E.placeAmenity(L, boundary, type, nm, area); if (!r) return toast('No free space for it – make another amenity smaller first', true);
    const plots = L.plots.filter((p) => !r.removed.includes(p.id)), amenities = [...L.amenities, r.amenity];
    onChange({ ...L, plots, amenities, stats: E.computeStats(boundary, plots, L.roads, amenities, A) }); setSel(r.amenity.id);
    toast(`${nm} added – drag it where you want${r.removed.length ? ` (${r.removed.length} plots replaced)` : ''}`);
  };
  const remove = () => { if (!selA) return; const amenities = L.amenities.filter((a) => a.id !== selA.id); onChange({ ...L, amenities, stats: E.computeStats(boundary, L.plots, L.roads, amenities, A) }); setSel(null); };
  const setSize = () => {
    if (!selA) return; const w = +wh.w, h = +wh.h; if (!(w >= 12 && h >= 12)) return toast('Size must be at least 12 ft', true);
    const c = E.rectCenter(selA.rect), r = { x0: Math.round(c.x - w / 2), x1: Math.round(c.x - w / 2) + Math.round(w), y0: Math.round(c.y - h / 2), y1: Math.round(c.y - h / 2) + Math.round(h) }, bad = problem(selA.id, r);
    if (bad) return toast(`Not resized – ${bad}`, true); apply(selA.id, r);
  };
  const key = (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && selA) { e.preventDefault(); remove(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); onUndo(); } else if (e.key === 'Escape') setSel(null); };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-semibold text-slate-500">Add:</span>
        {E.AMEN_TYPES.map(([t, n]) => <button key={t} onClick={() => add(t, n)} className="rounded-lg border px-2 py-1 font-semibold hover:bg-slate-50" style={{ borderColor: AMC[t][1] + '88', color: AMC[t][1], background: AMC[t][0] + '88' }}>+ {n.replace(' & Utility', '')}</button>)}
        <span className="flex-1" />
        <Button size="sm" disabled={!canUndo} onClick={onUndo}>Undo</Button><Button size="sm" onClick={onReset}>Reset format</Button>
      </div>
      <div className="relative">
        <canvas ref={cv} tabIndex={0} onKeyDown={key} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="w-full touch-none rounded-xl outline-none focus:ring-2 focus:ring-brand-200" style={{ aspectRatio: `${W}/${H}` }} />
      </div>
      <div className="mt-2 flex min-h-[34px] flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
        {selA ? <>
          <b className="text-slate-800">{selA.name}</b><span>{num(Math.round(E.rectArea(selA.rect)))} sq ft</span><span className="text-slate-300">|</span>
          <label className="flex items-center gap-1">W<Input type="number" value={wh.w} onChange={(e) => setWh((x) => ({ ...x, w: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && setSize()} className="!w-16 !py-1 text-xs" /></label>
          <label className="flex items-center gap-1">H<Input type="number" value={wh.h} onChange={(e) => setWh((x) => ({ ...x, h: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && setSize()} className="!w-16 !py-1 text-xs" /></label>
          <Button size="sm" onClick={setSize}>Set size</Button><Button size="sm" onClick={remove}>Remove</Button>
        </> : <span>Click a club / parking / garden / tank to select it · drag to move · drag the square handles to resize · plots under it are replaced (Undo brings them back).</span>}
      </div>
    </div>
  );
}
