import React, { useEffect, useRef, useState } from 'react';
import { useStore, S, num, short, api, loadProject, emit, isAdmin, confirmBox, toast } from '../lib/store.js';
import { drawThumb } from '../lib/view2d.js';
import { Button, Icon, PageHead, Chip, Empty, cx } from '../components/ui.jsx';
import { go } from '../lib/router.js';

const SC = { Sold: '#ef4444', Booked: '#f59e0b', Reserved: '#3b82f6', Available: '#22c55e' };
const sold = (pl) => pl.filter((p) => ['Sold', 'Booked'].includes(p.status));

function Thumb({ p }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) drawThumb(ref.current, { boundary: p.boundary, plots: p.plots, roads: p.roads, amenities: p.amenities }, 340, 190); }, [p]);
  return <div className="flex h-[118px] cursor-pointer items-center justify-center bg-gradient-to-br from-slate-100 to-slate-50 p-1"><canvas ref={ref} className="block max-h-full max-w-full rounded object-contain" /></div>;
}

const short2 = (a) => (a >= 43560 ? (a / 43560).toFixed(2) + ' ac' : num(a) + ' ft²');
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
      <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(205px,1fr))' }}>
        {all.map((p) => {
          const n = p.plots.length, cnt = {}; p.plots.forEach((x) => (cnt[x.status] = (cnt[x.status] || 0) + 1));
          const val = p.plots.filter((x) => x.status === 'Sold').reduce((a, x) => a + (x.finalPrice || 0), 0), avg = n ? p.plots.reduce((a, x) => a + x.area, 0) / n : 0, cur = p.id === S.project.id;
          const pct = n ? Math.round((sold(p.plots).length / n) * 100) : 0;
          const del = () => {
            if (all.length < 2) return toast('Keep at least one land – add another before deleting this one', true);
            confirmBox('Delete this land?', `<b>${p.name}</b> will be deleted forever with its <b>${n}</b> plots, leads, visits and payments. This cannot be undone.${sold(p.plots).length ? `<br><br><span style="color:#dc2626">⚠ ${sold(p.plots).length} plots are sold / booked.</span>` : ''}`, 'Delete forever', async () => {
              await api.del('/projects/' + p.id); setAll((a) => a.filter((x) => x.id !== p.id));
              await loadProject(p.id === S.project.id ? null : S.project.id); emit('layout'); toast(`${p.name} deleted`);
            });
          };
          return (
            <div key={p.id} className={cx('group relative flex flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg', cur ? 'border-brand-400 ring-1 ring-brand-200' : 'border-slate-200')}>
              <div className="relative" onClick={() => open(p.id, 'workspace')}>
                <Thumb p={p} />
                <span className="absolute left-1.5 top-1.5 rounded-full bg-white/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 shadow-sm">{n ? pct + '% sold' : 'Not divided'}</span>
                {cur && <span className="absolute right-1.5 top-1.5 rounded-full bg-brand-700 px-1.5 py-0.5 text-[9.5px] font-semibold text-white shadow-sm">● Open</span>}
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-2.5">
                <div><h3 className="truncate font-display text-[13px] font-semibold text-slate-900" title={p.name}>{p.name}</h3>
                  <div className="flex items-center gap-1 text-[10.5px] text-slate-400"><Icon n="pin" s={10} /><span className="truncate">{p.location?.address || 'No address'}</span></div></div>
                <div className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg bg-slate-50 py-1.5 text-center">
                  {[['Land', short2(p.totalArea)], ['Plots', n || '—'], ['Avg', n ? num(avg) : '—']].map(([l, v]) => <div key={l} className="px-1"><div className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{l}</div><b className="text-[11.5px] text-slate-800">{v}</b></div>)}
                </div>
                {n ? <div>
                  <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100">{Object.keys(SC).map((k) => <i key={k} style={{ width: ((cnt[k] || 0) / n) * 100 + '%', background: SC[k] }} />)}</div>
                  <div className="mt-1 flex justify-between text-[10.5px] text-slate-500"><span>{sold(p.plots).length}/{n} sold / booked</span><b className="text-slate-800">{short(val)}</b></div>
                </div> : <div className="text-[10.5px] text-amber-600">Divide this land into plots to start selling</div>}
                <div className="mt-auto flex items-center gap-1 pt-1 [&_button]:!px-1.5 [&_button]:!py-1 [&_button]:!text-[10.5px] [&_svg]:!h-3 [&_svg]:!w-3">
                  <Button size="sm" v="pri" className="flex-1" onClick={() => open(p.id, 'workspace')}>Open</Button>
                  <Button size="sm" title="Show on map" onClick={() => open(p.id, 'map')}><Icon n="globe" s={13} /></Button>
                  {isAdmin() && <><Button size="sm" title="Edit design" onClick={() => open(p.id, 'design')}><Icon n="edit" s={13} /></Button>
                    <Button size="sm" v="gold" title={n ? 'Re-divide into plots' : 'Divide into plots'} onClick={() => open(p.id, 'planner')}>{n ? 'Re-divide' : 'Divide'}</Button>
                    <Button size="sm" v="danger" title="Delete this land" onClick={del}><Icon n="trash" s={13} /></Button></>}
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
