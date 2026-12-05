// Draw a generated / saved layout on top of a Leaflet map (plots, roads, amenities, boundary, labels).
import * as E from './engine.js';
import { rectToPath, polyToPath, toLatLng } from './geo.js';

const AMC = { garden: '#4caf50', club: '#9575cd', tank: '#4aa3df', parking: '#9aa5b1' };
const ll = (p) => [p.lat, p.lng];
export function drawLayout(L, map, geo, data, opts = {}) {
  const layers = [], labels = L.layerGroup(), plotPolys = new Map();
  let hl = new Set();
  const sty = (id) => (hl.has(id) ? { color: '#facc15', weight: 3.5 } : { color: '#ffffff', weight: 1.2 });
  const add = (latlngs, o) => { const pg = L.polygon(latlngs.map(ll), o).addTo(map); layers.push(pg); return pg; };
  const label = (pt, text, cls, raw) => L.marker(ll(pt), { interactive: false, icon: L.divIcon({ className: 'lf-lbl', iconSize: [0, 0], html: `<span class="gm-label ${cls}">${raw || String(text).replace(/</g, '&lt;')}</span>` }) }).addTo(labels);
  for (const a of data.amenities || []) add(rectToPath(geo, a.rect), { fillColor: AMC[a.type] || '#4caf50', fillOpacity: 0.55, color: '#ffffff', opacity: 0.7, weight: 1, interactive: false });
  for (const r of data.roads || []) add(rectToPath(geo, r.rect || E.roadRect(r)), { fillColor: '#2f343c', fillOpacity: 0.82, stroke: false, interactive: false });
  for (const p of data.plots || []) {
    const base = { fillColor: (E.STATUS[p.status] || E.STATUS.Available).c, fillOpacity: opts.opacity ?? 0.55, color: '#ffffff', opacity: 0.95, weight: 1.2, interactive: !!opts.onPlot };
    const pg = add((p.rot || p.poly) ? polyToPath(geo, E.plotCorners(p)) : rectToPath(geo, E.plotRect(p)), base); plotPolys.set(p.id, pg);
    if (opts.onPlot) { pg.on('click', (e) => { L.DomEvent.stopPropagation(e); opts.onPlot(p); }); pg.on('mouseover', () => pg.setStyle({ color: '#fde047', weight: 2.5 })); pg.on('mouseout', () => pg.setStyle(sty(p.id))); }
    const c = E.rectCenter(E.plotRect(p)); label(toLatLng(geo, c.x, c.y), p.plotNumber, 'gm-plot', `<b class="f">${p.plotNumber}</b><b class="s">${String(p.plotNumber).split(/[-\s]/).pop()}</b>`);
  }
  for (const a of data.amenities || []) { const c = E.rectCenter(a.rect); label(toLatLng(geo, c.x, c.y), a.name, 'gm-amen'); }
  for (const g of data.gates || []) label(toLatLng(geo, g.x, g.y), g.type === 'entry' ? '▶ ENTRY' : 'EXIT ◀', g.type === 'entry' ? 'gm-gate gm-in' : 'gm-gate gm-out');
  add(polyToPath(geo, data.boundary), { fill: false, color: '#facc15', weight: 3, interactive: false });
  const zoomFn = () => { const z = map.getZoom(); if (z >= 19) labels.addTo(map); else map.removeLayer(labels); map.getContainer().classList?.toggle('lf-z20', z >= 20); }; map.on('zoomend', zoomFn); zoomFn();
  return {
    clear() { layers.forEach((l) => map.removeLayer(l)); map.removeLayer(labels); map.off('zoomend', zoomFn); },
    highlight(ids) { hl = new Set(ids); plotPolys.forEach((pg, id) => { pg.setStyle(sty(id)); if (hl.has(id)) pg.bringToFront(); }); },
    setOpacity(o) { plotPolys.forEach((pg) => pg.setStyle({ fillOpacity: o })); },
    recolor(plots) { plots.forEach((p) => plotPolys.get(p.id)?.setStyle({ fillColor: (E.STATUS[p.status] || E.STATUS.Available).c })); },
    fit() { map.fitBounds(L.latLngBounds(polyToPath(geo, data.boundary).map(ll)), { padding: [40, 40], maxZoom: 20 }); },
  };
}

// faint outlines of the user's OTHER lands, so a new land can be marked right beside a finished one
export function drawOthers(L, map, exceptId, onPick) {
  const g = L.layerGroup().addTo(map);
  for (const q of (window.__projects || [])) {
    if (q.id === exceptId || q.status === 'archived' || !q.geo || !q.boundary?.length) continue;
    const path = polyToPath(q.geo, q.boundary).map((c) => [c.lat, c.lng]);
    const poly = L.polygon(path, { color: '#ffffff', weight: 2.5, dashArray: '8 6', fillColor: '#0f172a', fillOpacity: 0.28 }).addTo(g);
    const c = poly.getBounds().getCenter();
    L.marker(c, { interactive: false, icon: L.divIcon({ className: 'lf-lbl', iconSize: [0, 0], html: `<span class="np-name" style="background:#0f172acc;color:#fff">${String(q.name).replace(/[<>&]/g, '')}</span>` }) }).addTo(g);
    if (onPick) poly.on('click', () => onPick(q)); poly.bindTooltip('Open ' + q.name, { sticky: true });
  }
  return { clear: () => g.remove() };
}
