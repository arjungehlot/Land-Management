import React, { useEffect, useState } from 'react';
import { fetchNearby, CATS, fmtDist } from '../lib/nearby.js';
import { S, api } from '../lib/store.js';
import { aiOn } from '../lib/aiContext.js';
import { Icon } from './ui.jsx';
import { cx } from './ui.jsx';

const cache = new Map(), done = new Map();
export const peekNearby = () => { const g = S.project?.location?.geo; return g ? done.get(g.lat0.toFixed(4) + g.lng0.toFixed(4)) || [] : []; };
// loads nearby places for the open project (once per location)
export function useNearby(enabled = true) {
  const geo = S.project?.location?.geo, key = geo ? geo.lat0.toFixed(4) + geo.lng0.toFixed(4) : '', [st, setSt] = useState({ status: 'idle', list: [] }), [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled || !geo) return; let dead = false;
    const run = () => { if (!cache.has(key)) cache.set(key, fetchNearby(geo, S.project.boundary).catch((e) => { cache.delete(key); throw e; })); return cache.get(key); };
    setSt((x) => ({ ...x, status: 'loading' })); run().then((list) => { done.set(key, list); !dead && setSt({ status: 'ok', list }); }).catch((e) => !dead && setSt({ status: 'err', list: [], msg: e.message }));
    return () => { dead = true; };
  }, [key, enabled, n]);
  return { ...st, reload: () => { cache.delete(key); try { sessionStorage.removeItem('nearby:' + geo.lat0.toFixed(4) + ',' + geo.lng0.toFixed(4)); } catch {} setN((x) => x + 1); }, has: !!geo };
}
export const withStyle = (list) => list.map((p) => ({ ...p, icon: CATS[p.cat].icon, color: CATS[p.cat].color, distLabel: fmtDist(p.dist) }));

export function LocationSummary({ nb }) {
  const [r, setR] = useState(null), [busy, setBusy] = useState(false);
  if (nb.status !== 'ok' || !nb.list.length || !aiOn()) return null;
  const go = async () => { setBusy(true); try { setR(await api.post('/ai/location', { project: { name: S.project.name, address: S.project.location?.address }, nearby: nb.list.map((x) => ({ name: x.name, type: x.cat, distanceKm: +(x.dist / 1000).toFixed(2), direction: x.dir })) })); } catch {} setBusy(false); };
  if (!r) return <button onClick={go} disabled={busy} className="mb-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-3 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-60"><Icon n="magic" s={13} />{busy ? 'Thinking…' : 'AI location summary'}</button>;
  return <div className="mb-2.5 rounded-xl border border-violet-200 bg-violet-50/70 p-2.5"><div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-600"><Icon n="magic" s={12} />AI summary</div><div className="mt-1 text-[13px] font-semibold text-slate-900">{r.headline}</div><ul className="mt-1 space-y-0.5 text-xs text-slate-700">{(r.bullets || []).map((b, i) => <li key={i}>• {b}</li>)}</ul>{r.watch && <div className="mt-1.5 text-[11px] text-amber-700">⚠ {r.watch}</div>}</div>;
}
export function NearbyList({ nb, onPick, active, compact }) {
  if (!nb.has) return <div className="text-xs text-slate-400">Place this land on the map first to see what is around it.</div>;
  if (nb.status === 'loading' || nb.status === 'idle') return <div className="py-4 text-center text-xs text-slate-400">Finding schools, colleges, hospitals & landmarks around your land… (can take up to a minute)</div>;
  if (nb.status === 'err') return <div className="text-xs text-red-600">Could not load nearby places ({nb.msg}). <button className="underline" onClick={nb.reload}>Try again</button></div>;
  if (!nb.list.length) return <div className="text-xs text-slate-400">No named places found nearby in the map data.</div>;
  return (
    <div className="space-y-2.5">
      <LocationSummary nb={nb} />
      {Object.entries(CATS).map(([k, c]) => { const items = nb.list.filter((x) => x.cat === k); if (!items.length) return null; return (
        <div key={k}>
          <div className="mb-1 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: c.color }}><span>{c.icon}</span>{c.label}</div>
          {items.map((x) => <button key={x.id} onClick={() => onPick?.(x)} className={cx('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50', active === x.id && 'bg-slate-100 ring-1 ring-slate-200')}>
            <span className="min-w-0 flex-1"><span className="block truncate text-[12.5px] font-semibold text-slate-800">{x.name}</span>{!compact && <span className="block text-[10.5px] text-slate-400">{x.dir} · ~{x.mins} min drive</span>}</span>
            <b className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px]" style={{ background: c.color + '18', color: c.color }}>{fmtDist(x.dist)}</b>
          </button>)}
        </div>); })}
      <p className="text-[10px] leading-snug text-slate-400">Distances are straight-line from the nearest corner of your land. Data © OpenStreetMap contributors.</p>
    </div>
  );
}
