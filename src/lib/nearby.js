// Nearby places (schools, colleges, hospitals, markets, transport, landmarks) from OpenStreetMap (Overpass API – free, no key).
import { toLatLng, toLocal } from './geo.js';

export const CATS = {
  school: { label: 'Schools', icon: '🏫', color: '#2563eb', keep: 4 },
  college: { label: 'Colleges', icon: '🎓', color: '#7c3aed', keep: 3 },
  hospital: { label: 'Hospitals', icon: '🏥', color: '#dc2626', keep: 4 },
  market: { label: 'Shopping', icon: '🛍️', color: '#ea580c', keep: 3 },
  transport: { label: 'Transport', icon: '🚉', color: '#0891b2', keep: 3 },
  landmark: { label: 'Famous places', icon: '⭐', color: '#ca8a04', keep: 5 },
};
const rad = (d) => (d * Math.PI) / 180;
export const haversine = (a, b) => { const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng), h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
const bearing = (a, b) => { const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat)), x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng)); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; };
const DIRS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
export const dirName = (deg) => DIRS[Math.round(deg / 45) % 8];
export const fmtDist = (m) => (m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km');
const catOf = (t) => {
  if (t.amenity === 'school') return 'school';
  if (t.amenity === 'college' || t.amenity === 'university') return 'college';
  if (t.amenity === 'hospital' || (t.amenity === 'clinic' && t.healthcare)) return 'hospital';
  if (t.shop === 'mall' || t.shop === 'supermarket' || t.amenity === 'marketplace') return 'market';
  if (t.railway === 'station' || t.amenity === 'bus_station' || t.aeroway === 'aerodrome') return 'transport';
  if (t.tourism === 'attraction' || t.tourism === 'museum' || t.tourism === 'zoo' || t.historic || t.leisure === 'park' || (t.amenity === 'place_of_worship' && (t.wikidata || t.wikipedia))) return 'landmark';
  return null;
};

export async function fetchNearby(geo, boundary, radius = 4500) {
  const key = 'nearby:' + geo.lat0.toFixed(4) + ',' + geo.lng0.toFixed(4); try { const c = JSON.parse(sessionStorage.getItem(key)); if (c?.length) return c; } catch {}
  const ring = boundary.map((p) => toLatLng(geo, p.x, p.y)), cen = { lat: ring.reduce((a, c) => a + c.lat, 0) / ring.length, lng: ring.reduce((a, c) => a + c.lng, 0) / ring.length };
  let json;
  try { const r = await fetch(`/api/nearby?lat=${cen.lat.toFixed(6)}&lng=${cen.lng.toFixed(6)}&r=${radius}`, { signal: AbortSignal.timeout(100000) }); json = await r.json(); if (!r.ok) throw new Error(json.error || 'HTTP ' + r.status); }
  catch (e) { throw new Error(e.name === 'TimeoutError' ? 'the places service is taking too long' : e.message); }
  const seen = new Set(), all = [];
  for (const el of json.elements) {
    const t = el.tags || {}, c = catOf(t), p = el.center || (el.lat != null ? { lat: el.lat, lon: el.lon } : null); if (!c || !p) continue;
    const name = t['name:en'] || t.name, k = c + name.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    const pt = { lat: p.lat, lng: p.lon }, dist = Math.min(haversine(cen, pt), ...ring.map((r) => haversine(r, pt))), loc = toLocal(geo, pt.lat, pt.lng);
    all.push({ id: el.type + el.id, name, cat: c, ...pt, dist, dir: dirName(bearing(cen, pt)), mins: Math.max(1, Math.round((dist / 1000 / 22) * 60)), x: loc.x, y: loc.y, sub: t.amenity || t.tourism || t.historic || t.railway || t.shop || t.leisure || '' });
  }
  const out = Object.keys(CATS).flatMap((c) => all.filter((x) => x.cat === c).sort((a, b) => a.dist - b.dist).slice(0, CATS[c].keep));
  try { sessionStorage.setItem(key, JSON.stringify(out)); } catch {}
  return out;
}
