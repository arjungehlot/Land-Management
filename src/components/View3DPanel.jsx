import React, { useEffect, useRef, useState } from 'react';
import { S, notify, useStore } from '../lib/store.js';
import { Button, Icon } from './ui.jsx';
import { useNearby, NearbyList, withStyle } from './Nearby.jsx';

// 3D model of the current layout (Three.js, loaded only when opened).
export default function View3DPanel({ onClose }) {
  useStore();
  const el = useRef(null), v = useRef(null), [err, setErr] = useState(''), [sat, setSat] = useState(false), [walk, setWalk] = useState(false), [showNear, setShowNear] = useState(true), nb = useNearby(true), listRef = useRef([]);
  listRef.current = nb.status === 'ok' ? withStyle(nb.list) : [];
  useEffect(() => { v.current?.setPlaces(showNear ? listRef.current : []); }, [nb.status, showNear]);
  const sig = JSON.stringify([S.project?.settings?.site, S.project?.settings?.wall, S.amenities.map((a) => a.id), S.plots.filter((x) => x.houseBuilt || x.wall).map((x) => x.id + x.house)]);
  useEffect(() => { v.current?.rebuild(); }, [sig]);
  useEffect(() => {
    let dead = false;
    import('../lib/view3d.js').then((m) => {
      if (dead || !el.current) return;
      const host = { data: () => ({ project: S.project, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: S.project.layout?.gates || [] }), onSelect: (id) => { S.sel = id || null; notify(); }, onHover() {}, onFeatureAdd() {}, onFeatureDelete() {}, onMeasure() {}, onWalkEnd: () => setWalk(false) };
      v.current = m.createView3D(el.current, host); v.current.rebuild(); v.current.setPlaces(listRef.current); v.current.setActive(true); setTimeout(() => v.current?.resize(), 60);
    }).catch((e) => !dead && setErr('3D view could not start (' + (e.message || 'WebGL / internet needed') + ').'));
    return () => { dead = true; v.current?.dispose?.(); v.current = null; };
  }, []);
  return (
    <div className="absolute inset-0 z-[15] bg-sky-100">
      <div ref={el} className="absolute inset-0" />
      <div className="absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-xl bg-white/95 p-1.5 shadow-lg ring-1 ring-slate-200">
        <b className="px-2 font-display text-sm">3D model</b>
        <Button size="sm" v={sat ? 'pri' : 'soft'} onClick={() => { v.current?.setSatellite(!sat); setSat(!sat); }}><Icon n="sat" s={14} />Land texture</Button>
        <Button size="sm" v={walk ? 'pri' : 'soft'} onClick={() => { if (!v.current) return; if (walk) { v.current.stopWalk(); setWalk(false); } else { S.sel = null; notify(); v.current.startWalk(); setWalk(true); } }}><Icon n="walk" s={14} />Walk</Button>
        <Button size="sm" onClick={() => v.current?.setView?.('iso')}><Icon n="map" s={14} />Center</Button>
        <Button size="sm" onClick={() => v.current?.setView?.('top')}><Icon n="top" s={14} />Top</Button>
        <Button size="sm" v={showNear ? 'pri' : 'soft'} onClick={() => setShowNear(!showNear)}><Icon n="pin" s={14} />Nearby</Button>
        <Button size="sm" v="ghost" onClick={onClose}>✕ Close 3D</Button>
      </div>
      {showNear && <div className="absolute right-3 top-16 z-20 max-h-[calc(100%-5rem)] w-[300px] overflow-auto rounded-xl bg-white/95 p-3 shadow-xl ring-1 ring-slate-200 backdrop-blur"><h3 className="mb-2 font-display text-sm font-semibold">Around your land</h3><NearbyList nb={nb} compact /></div>}
      <div className="absolute bottom-3 left-3 z-20 rounded-lg bg-white/90 px-3 py-1.5 text-[11px] text-slate-500 shadow">Drag = rotate · Right-drag = pan · Scroll = zoom · Click a plot for details</div>
      {err && <div className="absolute inset-0 z-10 grid place-items-center bg-white/90 p-6 text-center text-sm text-slate-600">{err}</div>}
    </div>
  );
}
