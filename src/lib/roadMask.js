// Roads are the open land between the plots. This draws them (dark grey) into a picture that the 2D plan lays under the plots,
// and puts a divider strip down the middle of the wide ones (60 ft and more between two rows of plots).
import { plotCorners } from './engine.js';

let cache = null;
export function roadRaster(d, status) {
  const plots = d.plots || [], B = d.boundary || d.project?.boundary || [], key = plots.length + ':' + B.length + ':' + status + ':' + (d.amenities || []).length + ':' + plots.reduce((a, p) => a + (p.geometry?.[0]?.x || 0) + (p.rot || 0), 0).toFixed(1);
  if (cache && cache.key === key) return cache;
  if (B.length < 3) return null;
  const xs = B.map((p) => p.x), ys = B.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), res = Math.max(1.5, Math.sqrt(((x1 - x0) * (y1 - y0)) / 3.5e6)), gw = Math.ceil((x1 - x0) / res) + 2, gh = Math.ceil((y1 - y0) / res) + 2;
  const mk = () => { const c = document.createElement('canvas'); c.width = gw; c.height = gh; return c; }, P = (p) => [(p.x - x0) / res + 1, (y1 - p.y) / res + 1];
  const path = (c, pts) => { c.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); };
  const A = mk(), a = A.getContext('2d', { willReadFrequently: true }); a.fillStyle = '#000'; for (const p of plots) { path(a, plotCorners(p)); a.fill(); }
  for (const am of d.amenities || []) { const r = am.rect; path(a, [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }]); a.fill(); }
  const Bc = mk(), b = Bc.getContext('2d', { willReadFrequently: true }); b.fillStyle = '#000'; path(b, B); b.fill();
  const occ = a.getImageData(0, 0, gw, gh).data, ins = b.getImageData(0, 0, gw, gh).data, N = gw * gh, road = new Uint8Array(N), div = new Uint8Array(N);
  const free = new Uint8Array(N); for (let i = 0; i < N; i++) free[i] = ins[i * 4 + 3] > 128 && occ[i * 4 + 3] < 40 ? 1 : 0;
  // a road = open land that runs between plots: a strip with a plot (or facility) on both sides, at most ~100 ft wide.
  // Wide empty land, the area outside the layout and corners of the boundary are NOT roads.
  const isOcc = (i) => occ[i * 4 + 3] >= 40, MAXW = 190 / res;
  const mark = (n, m, at) => { for (let u = 0; u < n; u++) { let v = 0; while (v < m) { if (!free[at(u, v)]) { v++; continue; } let e = v; while (e < m && free[at(u, e)]) e++; if (v > 0 && e < m && isOcc(at(u, v - 1)) && isOcc(at(u, e)) && e - v <= MAXW) for (let k = v; k < e; k++) road[at(u, k)] = 1; v = e; } } };
  mark(gh, gw, (u, v) => u * gw + v); mark(gw, gh, (u, v) => v * gw + u);
  // also: open land with plots close on 3 of its 4 sides (gaps / notches inside or at the edge of the layout)
  { const INF = 1e9, dir = [new Int32Array(N).fill(INF), new Int32Array(N).fill(INF), new Int32Array(N).fill(INF), new Int32Array(N).fill(INF)];
    const sweep = (A, n, m, at, rev) => { for (let u = 0; u < n; u++) { let last = -INF; for (let k = 0; k < m; k++) { const v = rev ? m - 1 - k : k, i = at(u, v); if (isOcc(i)) last = k; else if (!free[i]) last = -INF; else if (last > -INF) A[i] = k - last; } } };
    sweep(dir[0], gh, gw, (u, v) => u * gw + v, false); sweep(dir[1], gh, gw, (u, v) => u * gw + v, true); sweep(dir[2], gw, gh, (u, v) => v * gw + u, false); sweep(dir[3], gw, gh, (u, v) => v * gw + u, true);
    for (let i = 0; i < N; i++) if (free[i] && !road[i]) { let c = 0; for (let k = 0; k < 4; k++) if (dir[k][i] <= MAXW) c++; if (c >= 3) road[i] = 1; } }
  // lanes crossing a road leave small unmarked bits (their runs end at the land edge) – close them
  const fill = (n, m, at) => { const gap = 24 / res; for (let u = 0; u < n; u++) { let last = -1e9; for (let v = 0; v < m; v++) if (road[at(u, v)]) { if (v - last > 1 && v - last <= gap) { let ok = true; for (let k = last + 1; k < v; k++) if (!free[at(u, k)]) { ok = false; break; } if (ok) for (let k = last + 1; k < v; k++) road[at(u, k)] = 2; } last = v; } } };
  fill(gh, gw, (u, v) => u * gw + v); fill(gw, gh, (u, v) => v * gw + u); for (let i = 0; i < N; i++) if (road[i] === 2) road[i] = 1;
  // crossings: a free cell with road on both sides left-right AND above-below (within ~100 ft) is a junction → also road
  const hb = new Uint8Array(N), vb = new Uint8Array(N), br = (flag, n, m, at) => { const gap = 190 / res; for (let u = 0; u < n; u++) { let last = -1e9; for (let v = 0; v < m; v++) if (road[at(u, v)]) { if (v - last > 1 && v - last <= gap) { let ok = true; for (let k = last + 1; k < v; k++) if (!free[at(u, k)]) { ok = false; break; } if (ok) for (let k = last + 1; k < v; k++) flag[at(u, k)] = 1; } last = v; } } };
  br(hb, gh, gw, (u, v) => u * gw + v); br(vb, gw, gh, (u, v) => v * gw + u); for (let i = 0; i < N; i++) if (hb[i] && vb[i]) road[i] = 1;
  const lo = 55 / res, hi = 100 / res, hw = Math.max(1, Math.round(2.5 / res));
  const scan = (n, m, at) => { for (let u = 0; u < n; u++) { let v = 0; while (v < m) { if (!road[at(u, v)]) { v++; continue; } let e = v; while (e < m && road[at(u, e)]) e++; const L = e - v; if (L >= lo && L <= hi && v > 0 && e < m && isOcc(at(u, v - 1)) && isOcc(at(u, e))) { const c = (v + e) >> 1; for (let k = c - hw; k <= c + hw; k++) div[at(u, k)] = 1; } v = e; } } };
  scan(gh, gw, (u, v) => u * gw + v); scan(gw, gh, (u, v) => v * gw + u);
  // join the divider pieces across the narrow lanes between plot rows, so it reads as one continuous median
  const join = (n, m, at) => { const gap = 18 / res; for (let u = 0; u < n; u++) { let last = -1e9; for (let v = 0; v < m; v++) { if (div[at(u, v)]) { if (v - last > 1 && v - last <= gap) { let ok = true; for (let k = last + 1; k < v; k++) if (!road[at(u, k)]) { ok = false; break; } if (ok) for (let k = last + 1; k < v; k++) div[at(u, k)] = 1; } last = v; } } } };
  join(gw, gh, (u, v) => v * gw + u); join(gh, gw, (u, v) => u * gw + v);
  const out = mk(), o = out.getContext('2d'), im = o.createImageData(gw, gh), base = status === 'done' ? [58, 63, 71] : [150, 128, 84], mid = status === 'done' ? [190, 196, 204] : [214, 190, 130];
  for (let i = 0; i < N; i++) if (road[i]) { const c = div[i] ? mid : base; im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 255; }
  o.putImageData(im, 0, 0);
  return (cache = { key, canvas: out, x0: x0 - res, y1: y1 + res, res, gw, gh });
}
