import React, { useEffect, useRef, useState } from 'react';
import { loadLeaflet, addBaseLayers, mapsErrorText } from '../lib/maps.js';

// Free Leaflet map (satellite by default). Calls onMap(L, map, base) once ready.
export default function MapCanvas({ onMap, center = [26.8467, 80.9462], zoom = 17, className = '' }) {
  const el = useRef(null), [st, setSt] = useState('loading'), cb = useRef(onMap); cb.current = onMap;
  useEffect(() => {
    let dead = false, map = null;
    loadLeaflet().then((L) => {
      if (dead || !el.current) return;
      map = L.map(el.current, { center, zoom, maxZoom: 21, preferCanvas: true, zoomControl: true, attributionControl: true });
      const base = addBaseLayers(L, map); setSt('ok'); cb.current?.(L, map, base);
      setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => !dead && setSt('err'));
    return () => { dead = true; map?.remove(); };
  }, []);
  return (
    <div className={'relative isolate overflow-hidden bg-slate-200 ' + className}>
      <div ref={el} className="absolute inset-0" />
      {st !== 'ok' && <div className="absolute inset-0 z-[500] grid place-items-center bg-gradient-to-br from-brand-50 to-slate-100 p-6 text-center text-sm text-slate-500">{st === 'loading' ? 'Loading map…' : mapsErrorText()}</div>}
    </div>
  );
}
