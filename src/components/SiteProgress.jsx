import React, { useState } from 'react';
import { S, api, notify, toast, num, savePlot, isAdmin, canEdit } from '../lib/store.js';
import { Button, Icon, cx } from './ui.jsx';

// What is already built on site. Saved in the project, shown in the 3D model.
const ITEMS = [
  ['wall', 'Boundary wall', 'Wall around the land (3D)'],
  ['lights', 'Street lighting', 'Poles along the lanes (3D)'],
  ['drain', 'Drainage / nali', 'Drains along every lane (3D)'],
  ['road', 'Roads & paving', 'Grey roads + dividers (2D)'],
  ['water', 'Water supply line', 'Tracked here'],
  ['power', 'Electricity / transformer', 'Tracked here'],
];
const ST = [['no', 'Planned'], ['building', 'Under construction'], ['done', 'Completed']];
const FAC = [['club', 'Club house', '🏛'], ['tank', 'Water tank', '💧'], ['garden', 'Garden / park', '🌳'], ['parking', 'Parking', 'P']];

export default function SiteProgress({ onClose, onPlace }) {
  const [, force] = useState(0), p = S.project, site = p.settings?.site || {}, adm = isAdmin(), [txt, setTxt] = useState(''), [style, setStyle] = useState('modern');
  const patch = async (key, val) => {
    if (!adm) return toast('Only Admin can update site progress', true);
    const next = { ...site, [key]: val }, settings = { ...(p.settings || {}), site: next }; if (key === 'wall') settings.wall = val !== 'no';
    Object.assign(S.project, await api.patch('/projects/' + p.id, { settings })); notify(); force((x) => x + 1);
  };
  const built = S.plots.filter((x) => x.houseBuilt).length;
  const markHouses = async (on) => {
    if (!canEdit()) return toast('You do not have permission to edit plots', true);
    const want = txt.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean), list = S.plots.filter((x) => want.includes(String(x.plotNumber).toLowerCase()));
    if (!list.length) return toast('No plot with these numbers was found', true);
    for (const x of list) await savePlot(x.id, on ? { house: style, houseBuilt: true } : { house: null, houseBuilt: false }, { undo: false });
    toast(`${on ? 'House built on' : 'House removed from'} ${list.length} plot(s)${list.length < want.length ? ` · ${want.length - list.length} number(s) not found` : ''}`); notify(); force((x) => x + 1);
  };
  const markSold = async () => {
    const list = S.plots.filter((x) => x.status === 'Sold' && !x.houseBuilt); if (!list.length) return toast('No sold plot without a house');
    if (list.length > 60 && !confirm(`Mark ${list.length} sold plots as "house built"?`)) return;
    for (const x of list) await savePlot(x.id, { house: style, houseBuilt: true }, { undo: false }); toast(`House built on ${list.length} sold plot(s)`); notify(); force((x) => x + 1);
  };
  const delFac = async (a) => { await api.del('/amenities/' + a.id); S.amenities = S.amenities.filter((x) => x.id !== a.id); notify(); force((x) => x + 1); };

  return (
    <div className="absolute right-3 top-16 z-[30] max-h-[calc(100%-5rem)] w-[360px] overflow-auto rounded-2xl border border-slate-200 bg-white/98 p-4 shadow-2xl backdrop-blur">
      <div className="mb-3 flex items-center justify-between"><b className="font-display text-base">Site progress</b><button onClick={onClose} className="text-slate-400 hover:text-slate-700"><Icon n="x" s={16} /></button></div>
      <p className="mb-3 text-xs text-slate-500">Tell the system what is built. Open <b>3D Model</b> to see it.</p>

      <div className="space-y-2.5">
        {ITEMS.map(([k, l, h]) => (
          <div key={k}>
            <div className="mb-1 flex items-baseline justify-between"><b className="text-[13px] text-slate-800">{l}</b><span className="text-[10.5px] text-slate-400">{h}</span></div>
            <div className="grid grid-cols-3 gap-1">{ST.map(([v, t]) => { const on = (site[k] || 'no') === v; return <button key={v} disabled={!adm} onClick={() => patch(k, v)} className={cx('rounded-lg border px-1 py-1.5 text-[11px] font-semibold leading-tight', on ? (v === 'done' ? 'border-emerald-600 bg-emerald-600 text-white' : v === 'building' ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-400 bg-slate-500 text-white') : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>{t}</button>; })}</div>
          </div>
        ))}
      </div>

      <h4 className="mb-1.5 mt-5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Club, water tank, garden, parking</h4>
      <p className="mb-2 text-xs text-slate-500">Choose one, then drag a rectangle on free land in the 2D plan.</p>
      <div className="grid grid-cols-2 gap-1.5">{FAC.map(([k, l, i]) => <Button key={k} disabled={!adm} onClick={() => onPlace(k, l)}>{i} Place {l}</Button>)}</div>
      {S.amenities.length > 0 && <div className="mt-2 space-y-1">{S.amenities.map((a) => <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"><span><b>{a.name}</b> · {num(a.area)} sq ft</span>{adm && <button className="font-semibold text-red-600" onClick={() => delFac(a)}>Remove</button>}</div>)}</div>}

      <h4 className="mb-1.5 mt-5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Houses built · {built} plot(s)</h4>
      <textarea value={txt} onChange={(e) => setTxt(e.target.value)} rows={2} placeholder="Plot numbers, e.g. A-01, A-02, B/14" className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs outline-none focus:border-brand-600" />
      <div className="mt-1.5 flex items-center gap-1.5">
        <select value={style} onChange={(e) => setStyle(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">{[['modern', 'Modern house'], ['villa', 'Villa (2 floors)'], ['bungalow', 'Bungalow']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <Button size="sm" v="pri" onClick={() => markHouses(true)}>House built ✓</Button><Button size="sm" onClick={() => markHouses(false)}>Remove</Button>
      </div>
      <Button size="sm" className="mt-1.5 w-full justify-center" onClick={markSold}>Mark all Sold plots as built</Button>
      <p className="mt-2 text-[11px] text-slate-400">You can also tick one plot at a time: open the plot → “3D features”.</p>
    </div>
  );
}
