import React, { useEffect, useRef, useState } from 'react';
import { useStore, S, num, short, api, loadProject, emit, isAdmin } from '../lib/store.js';
import { drawThumb } from '../lib/view2d.js';
import { Button, Icon, PageHead, Chip, Empty, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

const SC = { Sold: '#ef4444', Booked: '#f59e0b', Reserved: '#3b82f6', Available: '#22c55e' };
const sold = (pl) => pl.filter((p) => ['Sold', 'Booked'].includes(p.status));

function Thumb({ p }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) drawThumb(ref.current, { boundary: p.boundary, plots: p.plots, roads: p.roads, amenities: p.amenities }, 340, 190); }, [p]);
  return <canvas ref={ref} className="block w-full cursor-pointer" />;
}

export default function Lands() {
  useStore(); const [all, setAll] = useState(null);
  useEffect(() => { api.get('/portfolio').then((a) => setAll(a.filter((p) => p.status !== 'archived'))); }, []);
  if (!all) return <div className="py-16 text-center text-sm text-slate-400">Loading lands…</div>;
  const T = { n: all.length, area: all.reduce((a, p) => a + (p.totalArea || 0), 0), plots: all.reduce((a, p) => a + p.plots.length, 0), sold: all.reduce((a, p) => a + sold(p.plots).length, 0) };
  const open = async (id, to) => { if (id !== S.project.id) { await loadProject(id); emit('layout'); } if (to === 'design') { S.tool = 'design'; go('workspace'); } else go(to); };
  return (
    <div>
      <PageHead title="Lands" sub="All your lands — pick real land on the map, divide it into plots and edit the design">
        <div className="flex flex-wrap items-center gap-1.5">
          {[[T.n, T.n === 1 ? 'land' : 'lands'], [num(T.area) + ' sq ft', 'total area'], [T.plots, 'plots'], [T.sold, 'sold / booked']].map(([v, l]) => <Chip key={l}><b className="mr-1 text-slate-800">{v}</b>{l}</Chip>)}
          {isAdmin() && <Button onClick={() => go('lands/import')}><Icon n="file" s={15} />Import PDF</Button>}
          {isAdmin() && <Button v="gold" onClick={() => go('lands/new')}><Icon n="plus" s={15} />Add land</Button>}
        </div>
      </PageHead>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {all.map((p) => {
          const n = p.plots.length, cnt = {}; p.plots.forEach((x) => (cnt[x.status] = (cnt[x.status] || 0) + 1));
          const val = p.plots.filter((x) => x.status === 'Sold').reduce((a, x) => a + (x.finalPrice || 0), 0), avg = n ? p.plots.reduce((a, x) => a + x.area, 0) / n : 0, cur = p.id === S.project.id;
          return (
            <div key={p.id} className={cx('overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md', cur ? 'border-brand-400 ring-1 ring-brand-200' : 'border-slate-200')}>
              <div onClick={() => open(p.id, 'workspace')}><Thumb p={p} /></div>
              <div className="space-y-2.5 p-4">
                <div className="flex items-center gap-2"><h3 className="font-display text-base font-semibold text-slate-900">{p.name}</h3>{cur && <Chip className="border-brand-200 bg-brand-50 text-brand-700">open</Chip>}</div>
                <div className="flex items-center gap-1 text-xs text-slate-500"><Icon n="pin" s={12} />{p.location?.address || '—'}</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {[['Land', num(p.totalArea) + ' ft²'], ['Plots', n || '—'], ['Avg plot', n ? num(avg) + ' ft²' : '—']].map(([l, v]) => <div key={l} className="rounded-lg bg-slate-50 p-2"><div className="text-[10px] uppercase tracking-wide text-slate-400">{l}</div><b className="text-sm text-slate-800">{v}</b></div>)}
                </div>
                {n ? <>
                  <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">{Object.keys(SC).map((k) => <i key={k} style={{ width: ((cnt[k] || 0) / n) * 100 + '%', background: SC[k] }} />)}</div>
                  <div className="text-xs text-slate-500">{sold(p.plots).length} of {n} sold / booked · revenue <b className="text-slate-800">{short(val)}</b></div>
                </> : <div className="text-xs text-amber-600">Not divided into plots yet</div>}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Button size="sm" v="pri" onClick={() => open(p.id, 'workspace')}>Open plan</Button>
                  <Button size="sm" onClick={() => open(p.id, 'map')}><Icon n="globe" s={13} />On map</Button>
                  {isAdmin() && <><Button size="sm" onClick={() => open(p.id, 'design')}>Edit design</Button><Button size="sm" v="gold" onClick={() => open(p.id, 'planner')}>{n ? 'Re-divide' : 'Divide'}</Button></>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!all.length && <Empty>No lands yet. Click “Add land”.</Empty>}
    </div>
  );
}
