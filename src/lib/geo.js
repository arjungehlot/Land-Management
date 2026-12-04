// Local plan coordinates (feet, x = East, y = North) <-> real world latitude / longitude.
const FT = 3.28084;
export const kx = (lat0) => 111320 * Math.cos((lat0 * Math.PI) / 180) * FT;
export const ky = () => 110574 * FT;
// ring: [{lat,lng}]  ->  boundary in local feet (origin = bbox min corner) + geo reference
export function fromLatLngRing(ring) {
  const lat0 = ring.reduce((a, c) => a + c.lat, 0) / ring.length, lng0 = ring.reduce((a, c) => a + c.lng, 0) / ring.length, X = kx(lat0), Y = ky();
  const pts = ring.map((c) => ({ x: (c.lng - lng0) * X, y: (c.lat - lat0) * Y }));
  const minX = Math.min(...pts.map((p) => p.x)), minY = Math.min(...pts.map((p) => p.y));
  const r1 = (v) => Math.round(v * 10) / 10;
  return { boundary: pts.map((p) => ({ x: r1(p.x - minX), y: r1(p.y - minY) })), geo: { lat0, lng0, minX, minY } };
}
export const toLatLng = (geo, x, y) => ({ lat: geo.lat0 + (y + geo.minY) / ky(), lng: geo.lng0 + (x + geo.minX) / kx(geo.lat0) });
export const rectToPath = (geo, r) => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map(([x, y]) => toLatLng(geo, x, y));
export const polyToPath = (geo, poly) => poly.map((p) => toLatLng(geo, p.x, p.y));
// place a local plan so that its centre sits on the given point (north-up)
export function centeredGeo(boundary, lat, lng) {
  const xs = boundary.map((p) => p.x), ys = boundary.map((p) => p.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return { lat0: lat, lng0: lng, minX: -cx, minY: -cy };
}
export const ringArea = (ring) => { const { boundary } = fromLatLngRing(ring); let a = 0; boundary.forEach((p, i) => { const q = boundary[(i + 1) % boundary.length]; a += p.x * q.y - q.x * p.y; }); return Math.abs(a) / 2; };

// GeoJSON / KML file -> { boundary, geo, lat, lng }
export function parseGeoFile(text, name = '') {
  let ring = null;
  if (/\.kml$/i.test(name) || text.trim().startsWith('<')) { const m = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(text); if (m) ring = m[1].trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((a) => a.length >= 2); }
  else if (/\.dxf$/i.test(name)) throw new Error('DXF needs a CAD converter – export the land as GeoJSON or KML');
  else { const j = JSON.parse(text), find = (g) => (!g ? null : g.type === 'FeatureCollection' ? find(g.features[0]) : g.type === 'Feature' ? find(g.geometry) : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null); ring = find(j); }
  if (!ring || ring.length < 4) throw new Error('No polygon found in file');
  if (ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
  const r = fromLatLngRing(ring.map((c) => ({ lat: c[1], lng: c[0] })));
  return { ...r, lat: +r.geo.lat0.toFixed(6), lng: +r.geo.lng0.toFixed(6) };
}
// real lat/lng -> local plan feet
export const toLocal = (geo, lat, lng) => ({ x: (lng - geo.lng0) * kx(geo.lat0) - geo.minX, y: (lat - geo.lat0) * ky() - geo.minY });
