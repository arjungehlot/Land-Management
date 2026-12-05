// ============================================================================
//  LAND ENGINE  –  pure JS (no DOM, no deps). Shared by browser AND Node server.
//  Geometry, units, automatic plot generation, road generation, numbering,
//  optimisation score, split / merge, natural-language -> parameters.
//  Plan coordinates: 1 unit = 1 foot, x = East, y = North.
// ============================================================================

export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const rh = (v) => Math.round(v * 2) / 2;            // round to 0.5 ft
export const r1 = (v) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- units ----
export const UNITS = {
  sqft: { label: 'sq ft', f: 1 },
  sqyard: { label: 'sq yard', f: 9 },
  acre: { label: 'acre', f: 43560 },
  hectare: { label: 'hectare', f: 107639.1041671 },
  bigha: { label: 'bigha', f: 27000 },
  custom: { label: 'custom', f: 1 },
};
export const toSqft = (v, unit = 'sqft', custom = 1) => v * (unit === 'custom' ? custom : UNITS[unit].f);
export const fromSqft = (v, unit = 'sqft', custom = 1) => v / (unit === 'custom' ? custom : UNITS[unit].f);

// ------------------------------------------------------------- statuses ----
export const STATUS = {
  Available: { c: '#22c55e', key: 'available' },
  Reserved: { c: '#f59e0b', key: 'reserved' },
  Booked: { c: '#3b82f6', key: 'booked' },
  Sold: { c: '#ef4444', key: 'sold' },
  Hold: { c: '#8b5cf6', key: 'hold' },
  Blocked: { c: '#64748b', key: 'blocked' },
  'Under Negotiation': { c: '#ec4899', key: 'negotiation' },
};
export const STATUS_LIST = Object.keys(STATUS);

// ------------------------------------------------------------- geometry ----
export const polyArea = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
export const bbox = (p) => ({
  minX: Math.min(...p.map((q) => q.x)), maxX: Math.max(...p.map((q) => q.x)),
  minY: Math.min(...p.map((q) => q.y)), maxY: Math.max(...p.map((q) => q.y)),
});
export function pointInPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export const rectArea = (r) => (r.x1 - r.x0) * (r.y1 - r.y0);
export const rectToGeom = (r) => [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
export function plotRect(pl) {
  const xs = pl.geometry.map((p) => p.x), ys = pl.geometry.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}
// real corner points (honours `rot`, degrees counter-clockwise, used by imported / angled plots)
export function plotCorners(pl) {
  if (pl.poly && pl.poly.length === 4) return pl.poly;   // imported plots with a real (non-rectangular) outline
  const r = plotRect(pl), c = { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }, a = ((pl.rot || 0) * Math.PI) / 180, co = Math.cos(a), si = Math.sin(a);
  return rectToGeom(r).map((p) => ({ x: c.x + (p.x - c.x) * co - (p.y - c.y) * si, y: c.y + (p.x - c.x) * si + (p.y - c.y) * co }));
}
export const rectCenter = (r) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
export function rectInPoly(r, poly, m = 0) {
  const x0 = r.x0 - m, x1 = r.x1 + m, y0 = r.y0 - m, y1 = r.y1 + m, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
  const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [xm, y0], [xm, y1], [x0, ym], [x1, ym], [xm, ym]];
  if (!pts.every(([x, y]) => pointInPoly({ x, y }, poly))) return false;
  return !poly.some((p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1);   // concave notches
}
export function scalePolyToArea(poly, area) {
  const k = Math.sqrt(area / polyArea(poly)), b = bbox(poly);
  return poly.map((p) => ({ x: Math.round((p.x - b.minX) * k * 100) / 100, y: Math.round((p.y - b.minY) * k * 100) / 100 }));
}
export function rectBoundary(area, aspect = 1.6) {
  const w = Math.sqrt(area * aspect), h = area / w;
  return [{ x: 0, y: 0 }, { x: r1(w), y: 0 }, { x: r1(w), y: r1(h) }, { x: 0, y: r1(h) }];
}
export const demoBoundary = (area = 100000) =>
  scalePolyToArea([{ x: 0, y: 0 }, { x: 360, y: 0 }, { x: 410, y: 45 }, { x: 410, y: 250 }, { x: 0, y: 250 }], area);

const dirName = (v) => (Math.abs(v.x) > Math.abs(v.y) ? (v.x > 0 ? 'East' : 'West') : v.y > 0 ? 'North' : 'South');

// clip an (axis aligned) centre-line to the part that lies inside the polygon
function clipLine(a, b, poly) {
  const L = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(2, Math.ceil(L));
  let t0 = null, t1 = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (pointInPoly({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, poly)) { if (t0 === null) t0 = t; t1 = t; }
  }
  if (t0 === null) return null;
  t0 = Math.max(0, t0 - 0.5 / L); t1 = Math.min(1, t1 + 0.5 / L);
  const P = (t) => ({ x: r1(a.x + (b.x - a.x) * t), y: r1(a.y + (b.y - a.y) * t) });
  return { a: P(t0), b: P(t1) };
}
export function roadRect(road) {
  const h = road.width / 2, { a, b } = road;
  return { x0: Math.min(a.x, b.x) - (a.x === b.x ? h : 0), x1: Math.max(a.x, b.x) + (a.x === b.x ? h : 0),
           y0: Math.min(a.y, b.y) - (a.y === b.y ? h : 0), y1: Math.max(a.y, b.y) + (a.y === b.y ? h : 0) };
}

// ------------------------------------------------------------- defaults ----
export const DEFAULTS = {
  requiredPlots: 80, plotArea: 1000, ratio: 2.0,
  roadWidth: 20, mainRoadWidth: 30, secondaryRoadWidth: 15,
  parkPct: 8, utilityPct: 5, clubPct: 3, setback: 2,
  blockSize: 8, mixed: true, splitFrac: 0.58,
  numbering: 'block', prefix: 'P', startNumber: 1,
};

// ======================================================= layout builder ====
function build(boundary, bb, A, P, s, k, ymOff = 0) {
  const a = P.plotArea * s, r = P.roadWidth, mw = P.mainRoadWidth, sw = P.secondaryRoadWidth, sb = P.setback;
  const W = bb.maxX - bb.minX, H = bb.maxY - bb.minY;
  const amenPct = P.parkPct + P.utilityPct + P.clubPct;
  const bandH = clamp((A * amenPct) / 100 / (W * 0.9) + 2, 24, H * 0.42);
  const resTop = bb.maxY - bandH, resBot = bb.minY, ym = rh((resTop + resBot) / 2 + ymOff);
  const mixed = P.mixed && W >= 240;
  const xs = rh(bb.minX + W * P.splitFrac);
  const sEdge = ym - mw / 2, nEdge = ym + mw / 2;
  const vx0 = xs + r / 2, hU1 = mixed ? xs - r / 2 : bb.maxX;

  const regs = [
    { id: 'S', kind: 'H', u0: bb.minX, u1: hU1, padU0: sb, padU1: mixed ? 0 : sb, vLen: sEdge - resBot - sb, map: (u, v) => ({ x: u, y: sEdge - v }), vdir: { x: 0, y: -1 }, start: 'main', endRoad: 'add' },
    { id: 'N', kind: 'H', u0: bb.minX, u1: hU1, padU0: sb, padU1: mixed ? 0 : sb, vLen: resTop - nEdge, map: (u, v) => ({ x: u, y: nEdge + v }), vdir: { x: 0, y: 1 }, start: 'main', endRoad: 'none' },
  ];
  if (mixed) {
    const vl = bb.maxX - sb - vx0;
    regs.push({ id: 'SE', kind: 'V', u0: resBot, u1: sEdge, padU0: sb, padU1: 0, vLen: vl, map: (u, v) => ({ x: vx0 + v, y: u }), vdir: { x: 1, y: 0 }, start: 'secondary', endRoad: 'add' });
    regs.push({ id: 'NE', kind: 'V', u0: nEdge, u1: resTop, padU0: 0, padU1: 0, vLen: vl, map: (u, v) => ({ x: vx0 + v, y: u }), vdir: { x: 1, y: 0 }, start: 'secondary', endRoad: 'add' });
  }

  const plots = [], rawRoads = [];
  const d0 = rh(Math.sqrt(a * P.ratio));
  for (const reg of regs) {
    // choose the row structure whose depth tiles the strip exactly (no wasted land)
    let pick = null; const add = reg.endRoad === 'add';
    for (let g = 0; g <= 8; g++) for (const type of ['single', 'pair']) {
      const nr = type === 'single' ? 2 * g + 1 : 2 * g + 2, roadsH = g * r + (type === 'pair' && add ? r : 0);
      const dd = Math.floor(((reg.vLen - roadsH) / nr) * 2) / 2; if (dd <= 0) continue;
      const q = (dd * dd) / a; if (q < 0.85 || q > 3.4) continue;
      const cost = Math.abs(dd - d0) / d0 + 0.05 * (g + (type === 'pair' && add ? 1 : 0));
      if (!pick || cost < pick.cost) pick = { g, type, d: dd, cost };
    }
    if (!pick) continue;
    const d = pick.d, rows = [], rds = []; let ps = 0;
    for (let gi = 0; gi < pick.g; gi++) {
      rows.push({ v0: ps, v1: ps + d, face: -1, group: gi, front: gi === 0 ? reg.start : 'internal' }); ps += d;
      rows.push({ v0: ps, v1: ps + d, face: 1, group: gi, front: 'internal' }); ps += d;
      rds.push({ v0: ps, v1: ps + r }); ps += r;
    }
    rows.push({ v0: ps, v1: ps + d, face: -1, group: pick.g, front: pick.g === 0 ? reg.start : 'internal' }); ps += d;
    if (pick.type === 'pair') {
      rows.push({ v0: ps, v1: ps + d, face: 1, group: pick.g, front: add ? 'internal' : 'Garden / Park' }); ps += d;
      if (add) { rds.push({ v0: ps, v1: ps + r, perimeter: true }); ps += r; }
    }
    const st = { rows, rds, end: ps };
    const w = Math.max(12, rh(a / d));
    const blocks = [], cross = []; let pos = reg.u0 + reg.padU0; const uEnd = reg.u1 - reg.padU1;
    while (pos + w <= uEnd + 1e-6) {
      const b0 = pos; let n = 0;
      while (n < k && pos + w <= uEnd + 1e-6) { pos += w; n++; }
      const blk = { u0: b0, n, roadRight: false }; blocks.push(blk);
      if (n < k) break;
      if (pos + sw + w <= uEnd + 1e-6) { cross.push(pos + sw / 2); blk.roadRight = true; pos += sw; } else break;
    }
    const groups = [...new Set(st.rows.map((x) => x.group))];
    for (const g of groups) blocks.forEach((blk, bi) => {
      st.rows.filter((x) => x.group === g).forEach((row) => {
        for (let i = 0; i < blk.n; i++) {
          const u0 = blk.u0 + i * w, p0 = reg.map(u0, row.v0), p1 = reg.map(u0 + w, row.v1);
          const rect = { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), y0: Math.min(p0.y, p1.y), y1: Math.max(p0.y, p1.y) };
          if (!rectInPoly(rect, boundary, sb * 0.9)) continue;
          plots.push({
            rect, w, d, facing: dirName({ x: reg.vdir.x * row.face, y: reg.vdir.y * row.face }),
            corner: (i === 0 && bi > 0) || (i === blk.n - 1 && blk.roadRight), roadFacing: row.front,
            blockKey: `${reg.id}-${g}-${bi}`, rowKey: `${reg.id}-${row.group}-${row.face}`, idx: i,
          });
        }
      });
    });
    st.rds.forEach((rd) => { const vm = (rd.v0 + rd.v1) / 2; rawRoads.push({ a: reg.map(reg.u0 - 2, vm), b: reg.map(reg.u1 + 2, vm), width: r, type: 'internal', perimeter: rd.perimeter }); });
    cross.forEach((u) => rawRoads.push({ a: reg.map(u, -1), b: reg.map(u, reg.vLen + 2), width: sw, type: 'secondary' }));
  }
  // main road, link road, amenity service road
  rawRoads.unshift({ a: { x: bb.minX - 3, y: ym }, b: { x: bb.maxX + 3, y: ym }, width: mw, type: 'main' });
  if (mixed) rawRoads.push({ a: { x: xs, y: resBot - 2 }, b: { x: xs, y: resTop + 2 }, width: r, type: 'internal' });

  const roads = []; const cnt = { internal: 0, secondary: 0 };
  for (const rr of rawRoads) {
    const c = clipLine(rr.a, rr.b, boundary);
    if (!c || Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) < 12) continue;
    const name = rr.type === 'main' ? 'Main Road' : rr.perimeter ? `Perimeter Road ${++cnt.internal}` : rr.service ? 'Amenity Road' : rr.type === 'internal' ? `Internal Road ${++cnt.internal}` : `Cross Road ${++cnt.secondary}`;
    const road = { name, type: rr.type, width: rr.width, a: c.a, b: c.b };
    road.rect = roadRect(road); roads.push(road);
  }
  const main = roads.find((x) => x.type === 'main');
  const gates = main ? [
    { type: 'entry', name: 'Main Entry', x: main.a.x, y: main.a.y, dir: { x: 1, y: 0 }, width: mw },
    { type: 'exit', name: 'Exit', x: main.b.x, y: main.b.y, dir: { x: 1, y: 0 }, width: mw },
  ] : [];

  // amenity band (north strip): Parking | Garden | Club House | Water Tank
  const aY0 = resTop + 2, aY1 = bb.maxY - sb, amen = [];
  let xl = bb.minX + sb; while (xl < bb.maxX && !rectInPoly({ x0: xl, y0: aY0, x1: xl + 3, y1: aY1 }, boundary, 0)) xl += 1;
  let xr = bb.maxX - sb; while (xr > xl && !rectInPoly({ x0: xr - 3, y0: aY0, x1: xr, y1: aY1 }, boundary, 0)) xr -= 1;
  const zones = [['parking', 'Parking', P.parkingPct ?? P.utilityPct * 0.65], ['garden', 'Central Garden', P.parkPct], ['club', 'Club House', P.clubPct], ['tank', 'Water Tank & Utility', P.tankPct ?? P.utilityPct * 0.35]].filter((z) => z[2] > 0);
  if (aY1 - aY0 > 8 && xr - xl > 40 && zones.length) {
    const gap = 6, tot = zones.reduce((q, z) => q + z[2], 0), avail = xr - xl - gap * (zones.length - 1); let x = xl;
    zones.forEach(([type, name, wt]) => { const wd = (avail * wt) / tot; amen.push({ type, name, rect: { x0: r1(x), y0: r1(aY0), x1: r1(x + wd), y1: r1(aY1) } }); x += wd + gap; });
  }
  return { plots, roads, amen, gates, d0, s, k, ym, xs: mixed ? xs : null };
}

// ----------------------------------------------------------- raster stats ----
export function computeStats(boundary, plots, roads, amenities, A) {
  const step = 2, b = bbox(boundary); let cells = 0, road = 0, park = 0, club = 0, util = 0;
  const pr = plots.map((p) => p.rect || plotRect(p)), rr = roads.map((x) => x.rect || roadRect(x));
  const ar = amenities.map((x) => x.rect);
  for (let y = b.minY + step / 2; y < b.maxY; y += step) for (let x = b.minX + step / 2; x < b.maxX; x += step) {
    if (!pointInPoly({ x, y }, boundary)) continue; cells++;
    if (pr.some((q) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1)) continue;
    const ai = ar.findIndex((q) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1);
    if (ai >= 0) { const t = amenities[ai].type; if (t === 'garden') park++; else if (t === 'club') club++; else util++; continue; }
    if (rr.some((q, i) => x >= q.x0 && x <= q.x1 && y >= q.y0 && y <= q.y1)) road++;
  }
  const k = A / (cells * step * step || 1), plotsA = plots.reduce((q, p) => q + p.area, 0);
  const o = { total: A, plots: plotsA, roads: road * step * step * k, park: park * step * step * k, club: club * step * step * k, utility: util * step * step * k };
  o.other = Math.max(0, A - o.plots - o.roads - o.park - o.club - o.utility);
  o.utilizationPct = ((A - o.other) / A) * 100;
  return o;
}

const letter = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const pad = (n, l = 2) => String(n).padStart(l, '0');

export function numberPlots(plots, scheme = 'block', prefix = 'P', start = 1) {
  const bl = new Map(), rw = new Map(), bc = {}, rc = {};
  plots.forEach((p, i) => {
    if (!bl.has(p.blockKey)) bl.set(p.blockKey, letter(bl.size));
    if (!rw.has(p.rowKey)) rw.set(p.rowKey, letter(rw.size));
    p.block = bl.get(p.blockKey); p.row = rw.get(p.rowKey);
    bc[p.block] = (bc[p.block] || 0) + 1; rc[p.row] = (rc[p.row] || 0) + 1;
    if (scheme === 'sequential') p.plotNumber = `${prefix}-${pad(start + i, plots.length > 99 ? 3 : 2)}`;
    else if (scheme === 'row') p.plotNumber = `${p.row}-${pad(rc[p.row])}`;
    else if (scheme === 'custom') p.plotNumber = `${prefix}${start + i}`;
    else p.plotNumber = `${p.block}-${pad(bc[p.block])}`;
  });
}

// ============================================================= generator ====
function generateCore(boundary, userParams = {}) {
  const P = { ...DEFAULTS, ...userParams };
  if (P.parkingPct != null || P.tankPct != null) { P.parkingPct = Math.max(0, +P.parkingPct || 0); P.tankPct = Math.max(0, +P.tankPct || 0); P.utilityPct = P.parkingPct + P.tankPct; }   // parking and tank have their own share of the land
  const A = polyArea(boundary), bb = bbox(boundary), req = Math.max(1, Math.round(P.requiredPlots));
  let best = null;
  const tryCfg = (s, k, yo, sf = P.splitFrac) => {
    const L = build(boundary, bb, A, { ...P, splitFrac: sf }, s, k, yo), n = L.plots.length;
    const roadArea = L.roads.reduce((q, x) => q + x.width * Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y), 0);
    const cost = (n < req ? 5000 * (req - n) : 30 * (n - req)) + 400 * Math.abs(1 - s) + 0.5 * Math.abs(k - P.blockSize) + 0.004 * roadArea;
    if (!best || cost < best.cost) best = { cost, L, s, k, yo, sf };
  };
  for (let s = 0.5; s <= 1.3001; s += 0.05) for (const k of [8, 10, 12, 14]) for (let yo = -32; yo <= 32; yo += 8) for (const sf of (P.mixed ? [0.55, 0.65, 0.75] : [0.6])) tryCfg(s, k, yo, sf);
  const b0 = { ...best };
  for (let s = b0.s - 0.05; s <= b0.s + 0.0501; s += 0.0125) for (let yo = b0.yo - 8; yo <= b0.yo + 8; yo += 2) tryCfg(s, b0.k, yo, b0.sf);
  const L = best.L; let plots = L.plots; const amen = L.amen, warnings = [];
  const extras = Math.max(0, plots.length - req);
  if (extras) {                                         // convert surplus plots to pocket gardens
    plots.splice(plots.length - extras, extras).forEach((p) => amen.push({ type: 'garden', name: 'Pocket Garden', rect: p.rect }));
  }
  if (plots.length < req) warnings.push(`Only ${plots.length} plots fit this boundary (requested ${req}). Reduce plot size, roads or open space.`);
  plots.forEach((p) => {                                   // corner = touches a horizontal AND a vertical road
    let h = false, v = false;
    for (const rd of L.roads) {
      const q = rd.rect, e = 0.8;
      if (p.rect.x0 - e < q.x1 && p.rect.x1 + e > q.x0 && p.rect.y0 - e < q.y1 && p.rect.y1 + e > q.y0) { if (rd.a.y === rd.b.y) h = true; else v = true; }
    }
    p.corner = h && v;
  });
  numberPlots(plots, P.numbering, P.prefix, P.startNumber);
  plots = plots.map((p) => {
    const geometry = rectToGeom(p.rect), area = r1(p.w * p.d);
    return { id: uid('plt'), plotNumber: p.plotNumber, block: p.block, row: p.row, area, width: p.w, length: p.d,
      dimensions: { width: p.w, length: p.d }, geometry, facing: p.facing, corner: p.corner, roadFacing: p.roadFacing,
      rect: p.rect };
  });
  amen.forEach((x) => { x.id = uid('amn'); x.area = Math.round(rectArea(x.rect)); });
  L.roads.forEach((x) => { x.id = uid('rd'); });
  const stats = computeStats(boundary, plots, L.roads, amen, A);

  // optimisation score
  const areas = plots.map((p) => p.area), mean = areas.reduce((q, v) => q + v, 0) / (areas.length || 1);
  const cv = Math.sqrt(areas.reduce((q, v) => q + (v - mean) ** 2, 0) / (areas.length || 1)) / (mean || 1);
  const roadShare = stats.roads / A, plotShare = stats.plots / A, openShare = (stats.park + stats.club + stats.utility) / A;
  const cornerPct = plots.filter((p) => p.corner).length / (plots.length || 1);
  const bd = {
    'Plot count match': 1 - Math.min(1, Math.abs(plots.length - req) / req),
    'Land used for plots': Math.min(1, plotShare / 0.62),
    'Plot size uniformity': 1 - Math.min(1, cv * 5),
    'Road efficiency': 1 - clamp((roadShare - 0.15) / 0.15, 0, 1),
    'Corner plots': Math.min(1, cornerPct / 0.2),
    'Open-space target': Math.min(1, openShare / ((P.parkPct + P.utilityPct + P.clubPct) / 100 * 0.9)),
  };
  const wts = [25, 20, 15, 15, 10, 15], vals = Object.values(bd);
  const score = Math.min(99, Math.round(vals.reduce((q, v, i) => q + v * wts[i], 0)));
  const summary = [
    `${plots.length} plots generated${plots.length === req ? ' (exact match)' : ` (requested ${req})`}`,
    `Average plot ${Math.round(mean)} sq ft${Math.abs(mean - P.plotArea) > 25 ? ` – adjusted from preferred ${P.plotArea} sq ft to fit the count` : ''}`,
    `Typical plot ${plots[0] ? plots[0].width + ' × ' + plots[0].length + ' ft' : '-'}; ${plots.filter((p) => p.corner).length} corner plots`,
    `Roads ${(roadShare * 100).toFixed(1)}% · Open space ${(openShare * 100).toFixed(1)}% · Plots ${(plotShare * 100).toFixed(1)}% of land`,
    `${L.roads.length} road segments (main ${P.mainRoadWidth} ft, internal ${P.roadWidth} ft, cross ${P.secondaryRoadWidth} ft); entry on west, exit on east`,
    extras ? `${extras} surplus plot slot(s) converted to pocket gardens` : null,
  ].filter(Boolean);
  return { plots, roads: L.roads, amenities: amen, gates: L.gates, stats, score, breakdown: bd, summary, warnings, params: P,
    meta: { d0: L.d0, s: L.s, blockSize: L.k } };
}



// ----------------------------------------------- amenities: place / refresh ----
export const AMEN_TYPES = [['club', 'Club House'], ['parking', 'Parking'], ['garden', 'Garden / Park'], ['tank', 'Water Tank & Utility']];
// find the best free spot (inside the land, off the roads and other amenities, over the fewest plots) for an amenity of `area` sq ft
export function placeAmenity(L, boundary, type, name, area) {
  const A = Math.max(150, area), asp = type === 'parking' ? 2.2 : 1.5, bb = bbox(boundary), cx = (bb.minX + bb.maxX) / 2, cy = (bb.minY + bb.maxY) / 2;
  const rs = L.roads.map((r) => r.rect || roadRect(r)), am = L.amenities.map((a) => a.rect), pr = L.plots.map((p) => p.rect || plotRect(p));
  let best = null;
  for (const sc of [1, 0.75, 0.55]) {
    const w = Math.sqrt(A * asp * sc), h = (A * sc) / w, step = Math.max(4, w / 6);
    for (let x = bb.minX; x + w <= bb.maxX; x += step) for (let y = bb.minY; y + h <= bb.maxY; y += step) {
      const r = { x0: x, y0: y, x1: x + w, y1: y + h };
      if (!rectInPoly(r, boundary, 0) || rs.some((q) => rectOverlap(r, q, 1)) || am.some((q) => rectOverlap(r, q, 1))) continue;
      const ov = pr.reduce((n, q) => n + (rectOverlap(r, q, 1) ? 1 : 0), 0), cost = ov * 1000 + Math.hypot(x + w / 2 - cx, y + h / 2 - cy) * 0.05 + (1 - sc) * 400;
      if (!best || cost < best.cost) best = { cost, r, ov };
    }
    if (best && best.ov === 0) break;
  }
  if (!best) return null;
  const r = { x0: r1(best.r.x0), y0: r1(best.r.y0), x1: r1(best.r.x1), y1: r1(best.r.y1) }, removed = L.plots.filter((p) => rectOverlap(r, p.rect || plotRect(p), 1));
  return { amenity: { id: uid('amn'), type, name, rect: r, area: Math.round(rectArea(r)) }, removed: removed.map((p) => p.id) };
}

// ------------------------------------------------ layout formats (styles) ----
// Each format is the same generator run on a mirrored / turned copy of the land (so the amenity strip and main road move to another side),
// or with another road system. The result is turned back, so everything stays in the land's own coordinates.
export const LAYOUT_STYLES = [
  { id: 'north', label: 'Classic', sub: 'Main road E–W · amenities on the north side' },
  { id: 'south', label: 'Classic flipped', sub: 'Main road E–W · amenities on the south side' },
  { id: 'east', label: 'Vertical', sub: 'Main road N–S · amenities on the east side' },
  { id: 'west', label: 'Vertical flipped', sub: 'Main road N–S · amenities on the west side' },
  { id: 'compact', label: 'Compact', sub: 'Narrower roads, long blocks · more plots' },
  { id: 'premium', label: 'Premium', sub: 'Wide roads, short blocks · wider plot fronts' },
];
const TX = {
  south: { f: (p) => ({ x: p.x, y: -p.y }), g: (p) => ({ x: p.x, y: -p.y }) },
  east: { f: (p) => ({ x: p.y, y: p.x }), g: (p) => ({ x: p.y, y: p.x }) },
  west: { f: (p) => ({ x: p.y, y: -p.x }), g: (p) => ({ x: -p.y, y: p.x }) },
};
const DIRV = { North: { x: 0, y: 1 }, South: { x: 0, y: -1 }, East: { x: 1, y: 0 }, West: { x: -1, y: 0 } };
const norm = (r) => ({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1) });
function turnBack(L, g) {
  const rr = (r) => { const a = g({ x: r.x0, y: r.y0 }), b = g({ x: r.x1, y: r.y1 }); const n = norm({ x0: a.x, y0: a.y, x1: b.x, y1: b.y }); ['x0', 'x1', 'y0', 'y1'].forEach((k) => (n[k] = Math.round(n[k] * 100) / 100)); return n; };
  const v0 = g({ x: 0, y: 0 }), vec = (v) => { const q = g(v); return { x: q.x - v0.x, y: q.y - v0.y }; };
  L.plots.forEach((p) => { p.rect = rr(p.rect); p.geometry = rectToGeom(p.rect); p.facing = dirName(vec(DIRV[p.facing] || { x: 0, y: 1 })); });
  L.roads.forEach((r) => { r.a = g(r.a); r.b = g(r.b); r.rect = roadRect(r); });
  L.gates.forEach((q) => { const c = g(q); q.x = c.x; q.y = c.y; q.dir = vec(q.dir); });
  L.amenities.forEach((a) => { a.rect = rr(a.rect); });
  return L;
}
export function generateLayout(boundary, userParams = {}) {
  const id = userParams.style || 'north', P = { ...userParams };
  if (id === 'compact') Object.assign(P, { roadWidth: Math.max(15, (P.roadWidth || 20) * 0.8), mainRoadWidth: 26, secondaryRoadWidth: 12, blockSize: 14, setback: 1 });
  if (id === 'premium') Object.assign(P, { roadWidth: (P.roadWidth || 20) * 1.25, mainRoadWidth: 40, secondaryRoadWidth: 20, blockSize: 6, ratio: 1.6, setback: 3 });
  const tx = TX[id];
  const L = generateCore(tx ? boundary.map(tx.f) : boundary, P);
  if (tx) turnBack(L, tx.g);
  L.style = id;
  // a club / parking / garden / tank that was asked for but did not fit the generated strip is still placed (on the best free spot)
  const Q = { ...DEFAULTS, ...P }, A = polyArea(boundary), up = (Q.parkingPct != null || Q.tankPct != null) ? [Q.parkingPct || 0, Q.tankPct || 0] : [Q.utilityPct * 0.65, Q.utilityPct * 0.35];
  let moved = false;
  for (const [t, pct, nm] of [['club', Q.clubPct, 'Club House'], ['garden', Q.parkPct, 'Central Garden'], ['parking', up[0], 'Parking'], ['tank', up[1], 'Water Tank & Utility']]) {
    if (!(pct > 0) || L.amenities.some((a) => a.type === t)) continue;
    const r = placeAmenity(L, boundary, t, nm, (A * pct) / 100); if (!r) { L.warnings.push(`${nm} did not fit – add it by hand`); continue; }
    if (r.removed.length) { L.plots = L.plots.filter((p) => !r.removed.includes(p.id)); L.warnings.push(`${r.removed.length} plot(s) replaced by ${nm} – move it in the editor if you prefer`); }
    L.amenities.push(r.amenity); moved = true;
  }
  if (moved) L.stats = computeStats(boundary, L.plots, L.roads, L.amenities, A);
  return L;
}

// ====================================================== split / merge =====
export function splitPlot(pl, parts = 2, opt = {}) {
  const r = plotRect(pl), alongX = opt.axis ? opt.axis === 'x' : (pl.facing === 'North' || pl.facing === 'South'), out = [];
  const fr = opt.fracs && opt.fracs.length === parts ? opt.fracs : Array(parts).fill(1 / parts), tot = fr.reduce((a, b) => a + b, 0); let acc = 0;
  const wFace = pl.facing === 'North' || pl.facing === 'South';
  for (let i = 0; i < parts; i++) {
    const f0 = acc / tot, f1 = (acc += fr[i]) / tot;
    const n = alongX ? { ...r, x0: r.x0 + (r.x1 - r.x0) * f0, x1: r.x0 + (r.x1 - r.x0) * f1 } : { ...r, y0: r.y0 + (r.y1 - r.y0) * f0, y1: r.y0 + (r.y1 - r.y0) * f1 };
    ['x0', 'x1', 'y0', 'y1'].forEach((k) => (n[k] = Math.round(n[k] * 100) / 100));
    const w = wFace ? n.x1 - n.x0 : n.y1 - n.y0, d = wFace ? n.y1 - n.y0 : n.x1 - n.x0;
    out.push({ ...JSON.parse(JSON.stringify(pl)), poly: null, rot: 0, id: uid('plt'), plotNumber: pl.plotNumber + letter(i), geometry: rectToGeom(n),
      width: r1(w), length: r1(d), dimensions: { width: r1(w), length: r1(d) }, area: r1(w * d),
      corner: pl.corner && (i === 0 || i === parts - 1), status: 'Available', buyer: null, sales: {}, payment: { paid: 0 }, discount: 0 });
  }
  return out;
}
export const rectOverlap = (a, b, t = 0.3) => a.x0 < b.x1 - t && a.x1 > b.x0 + t && a.y0 < b.y1 - t && a.y1 > b.y0 + t;
// force = allow non-rectangular union (gap between plots is absorbed) – caller must check the bounding box is free
export function mergePlots(list, force = false) {
  const rs = list.map(plotRect), u = { x0: Math.min(...rs.map((r) => r.x0)), x1: Math.max(...rs.map((r) => r.x1)), y0: Math.min(...rs.map((r) => r.y0)), y1: Math.max(...rs.map((r) => r.y1)) };
  const sum = rs.reduce((q, r) => q + rectArea(r), 0);
  if (!force && Math.abs(sum - rectArea(u)) / rectArea(u) > 0.02) { const e = new Error('Selected plots do not form a clean rectangle.'); e.code = 'NOT_RECT'; e.union = u; throw e; }
  const first = list[0], wFace = first.facing === 'North' || first.facing === 'South';
  const w = wFace ? u.x1 - u.x0 : u.y1 - u.y0, d = wFace ? u.y1 - u.y0 : u.x1 - u.x0;
  const nums = list.map((p) => p.plotNumber);
  return { ...JSON.parse(JSON.stringify(first)), poly: null, rot: 0, id: uid('plt'), plotNumber: nums[0] + '/' + nums.slice(1).map((n) => n.split('-').pop()).join('/'),
    geometry: rectToGeom(u), width: r1(w), length: r1(d), dimensions: { width: r1(w), length: r1(d) }, area: r1(w * d),
    corner: list.some((p) => p.corner), status: 'Available', buyer: null, sales: {}, payment: { paid: 0 }, discount: 0, wall: list.some((p) => p.wall), house: list.find((p) => p.house)?.house || null };
}
export function rectToPlotFields(pl, rect) {
  const wFace = pl.facing === 'North' || pl.facing === 'South', w = wFace ? rect.x1 - rect.x0 : rect.y1 - rect.y0, d = wFace ? rect.y1 - rect.y0 : rect.x1 - rect.x0;
  return { geometry: rectToGeom(rect), width: r1(w), length: r1(d), dimensions: { width: r1(w), length: r1(d) }, area: r1(w * d), poly: null, rot: 0 };   // a resized / moved plot is a plain rectangle again (imported tilted / 4-corner shapes are dropped)
}
export function newPlotFrom(tpl, rect, plotNumber) {
  const f = rectToPlotFields(tpl, rect);
  return { ...JSON.parse(JSON.stringify(tpl)), id: uid('plt'), plotNumber, ...f, corner: false, status: 'Available', buyer: null, sales: {}, payment: { paid: 0 }, discount: 0, documents: [], wall: false, house: null, notes: '',
    totalPrice: Math.round(f.area * tpl.pricePerSqFt), finalPrice: Math.round(f.area * tpl.pricePerSqFt) };
}

// ============================================ natural language -> params ====
const DEV = { '०': 0, '१': 1, '२': 2, '३': 3, '४': 4, '५': 5, '६': 6, '७': 7, '८': 8, '९': 9 };
function near(text, kw, unit, win = 26) {
  const m = new RegExp(kw, 'i').exec(text); if (!m) return null;
  const before = text.slice(Math.max(0, m.index - win), m.index), after = text.slice(m.index + m[0].length, m.index + m[0].length + win);
  const re = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unit})`, 'gi'); let last = null, x;
  while ((x = re.exec(before))) last = x;                 // nearest number BEFORE the keyword
  if (last) return +last[1];
  const f = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${unit})`, 'i').exec(after);
  return f ? +f[1] : null;
}
export function parsePrompt(raw) {
  const t = raw.replace(/[०-९]/g, (c) => DEV[c]).replace(/,/g, ''), p = {}, notes = [];
  const FT = 'ft|feet|foot|फीट|फुट|\'';
  let m = /(\d+)\s*(?:plots?|प्लॉट|प्लाट|प्लौट)/i.exec(t); if (m) { p.requiredPlots = +m[1]; notes.push(`Plots → ${m[1]}`); }
  m = /(\d+(?:\.\d+)?)\s*(?:sq\.?\s?ft|sqft|square\s*(?:feet|foot|फीट|फुट)|वर्ग\s?(?:फीट|फुट)|स्क्वायर\s?(?:फीट|फुट))/i.exec(t);
  if (m) { p.plotArea = +m[1]; notes.push(`Plot size → ${m[1]} sq ft`); }
  let v = near(t, 'main\\s*road|मेन\\s*रोड|मुख्य\\s*(?:सड़क|रोड)', FT); if (v) { p.mainRoadWidth = v; notes.push(`Main road → ${v} ft`); }
  v = near(t, 'internal|अंदरूनी|इंटरनल', FT) ?? near(t, '(?<!main )roads?\\b', FT); if (v && v !== p.mainRoadWidth) { p.roadWidth = v; notes.push(`Internal road → ${v} ft`); }
  v = near(t, 'park|garden|green|पार्क|बगीचा|हरि?त', '%|percent|प्रतिशत'); if (v) { p.parkPct = v; notes.push(`Park/green → ${v}%`); }
  v = near(t, 'parking|utility|पार्किंग', '%|percent|प्रतिशत'); if (v) { p.utilityPct = v; notes.push(`Parking/utility → ${v}%`); }
  v = near(t, 'club|क्लब', '%|percent|प्रतिशत'); if (v) { p.clubPct = v; notes.push(`Club → ${v}%`); }
  if (/row[- ]?wise/i.test(t)) p.numbering = 'row'; else if (/sequential/i.test(t)) p.numbering = 'sequential'; else if (/block[- ]?wise/i.test(t)) p.numbering = 'block';
  return { params: p, notes };
}

// natural-language plot search ("available east facing 900-1200 sq ft under 20 lakh")
export function parseSearch(q) {
  const t = q.toLowerCase(), f = {};
  for (const s of STATUS_LIST) if (t.includes(s.toLowerCase())) f.status = s;
  if (/negotiat/.test(t)) f.status = 'Under Negotiation';
  for (const d of ['north', 'south', 'east', 'west']) if (new RegExp(`${d}[- ]?(facing)?`).test(t) && /facing|face/.test(t)) f.facing = d[0].toUpperCase() + d.slice(1);
  if (/corner/.test(t)) f.corner = true;
  let m = /(\d+)\s*(?:-|to|–)\s*(\d+)\s*(?:sq|sqft|ft)?/.exec(t); if (m) { f.minArea = +m[1]; f.maxArea = +m[2]; }
  m = /(?:under|below|less than|upto|up to|<)\s*(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lakh|lac|l|cr|crore)?/.exec(t);
  if (m) f.maxPrice = +m[1] * (/cr/.test(m[2] || '') ? 1e7 : /l/.test(m[2] || '') ? 1e5 : 1);
  m = /\b([a-z])-?(\d{1,3})\b/.exec(t.replace(/(\d+)\s*(?:-|to)\s*(\d+)/, '')); if (m && !f.facing) f.text = `${m[1]}-${m[2].padStart(2, '0')}`;
  return f;
}
