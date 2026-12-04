// Free maps: Leaflet (loaded from a CDN, no key) + Esri World Imagery satellite tiles + OpenStreetMap streets.
// Place search uses OpenStreetMap Nominatim (free, light use only).
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
let loading = null;
export function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = CDN + 'leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = CDN + 'leaflet.js'; s.async = true;
    s.onload = () => resolve(window.L); s.onerror = () => { loading = null; reject(new Error('LOAD_FAILED')); }; document.head.appendChild(s);
  });
  return loading;
}
export const mapsErrorText = () => 'Could not load the map library. Check your internet connection and reload the page.';

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
// satellite (with place names) or street map; returns { setType(t) }
export function addBaseLayers(L, map) {
  const sat = L.tileLayer(ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
  const lab = L.tileLayer(ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, opacity: 0.9 });
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors' });
  const setType = (t) => { [sat, lab, osm].forEach((l) => map.hasLayer(l) && map.removeLayer(l)); if (t === 'roadmap') osm.addTo(map); else { sat.addTo(map); lab.addTo(map); } };
  setType('hybrid'); return { setType };
}
// free place search (Nominatim) -> { lat, lng, name, bounds:[[s,w],[n,e]] } | null
export async function geocode(q) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q), { headers: { Accept: 'application/json' } });
  const j = await r.json(); if (!j[0]) return null; const b = j[0].boundingbox.map(Number);
  return { lat: +j[0].lat, lng: +j[0].lon, name: j[0].display_name, bounds: [[b[0], b[2]], [b[1], b[3]]] };
}
