// Shared by the PDF and image importers: boundary, facing / corner and summary from plots given as rotated rectangles (feet, y up).
const r1 = (v) => Math.round(v * 10) / 10;
const hull = (pts) => {
  const P = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...P].reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
};
const grow = (poly, m) => { const c = poly.reduce((a, p) => ({ x: a.x + p.x / poly.length, y: a.y + p.y / poly.length }), { x: 0, y: 0 }); return poly.map((p) => { const d = Math.hypot(p.x - c.x, p.y - c.y) || 1; return { x: p.x + ((p.x - c.x) / d) * m, y: p.y + ((p.y - c.y) / d) * m }; }); };
export function finishLayout(plots, opt = {}) {
  // facing / corner / road side from geometry: a side is "open" when 5 ft outside it there is no other plot
  const cornersOf = (p) => { const a = (p.rot * Math.PI) / 180, c = { x: (p.geometry[0].x + p.geometry[2].x) / 2, y: (p.geometry[0].y + p.geometry[2].y) / 2 }, co = Math.cos(a), si = Math.sin(a); return { c, co, si, q: p.geometry.map((g) => ({ x: c.x + (g.x - c.x) * co - (g.y - c.y) * si, y: c.y + (g.x - c.x) * si + (g.y - c.y) * co })) }; };
  const CS = 60, grid = new Map(), info = plots.map((p, i) => { const o = cornersOf(p); const xs = o.q.map((g) => g.x), ys = o.q.map((g) => g.y); o.b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; for (let gx = Math.floor(o.b[0] / CS); gx <= Math.floor(o.b[2] / CS); gx++) for (let gy = Math.floor(o.b[1] / CS); gy <= Math.floor(o.b[3] / CS); gy++) { const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(i); } return o; });
  const inQ = (x, y, q) => { let c = false; for (let i = 0, j = 3; i < 4; j = i++) if ((q[i].y > y) !== (q[j].y > y) && x < ((q[j].x - q[i].x) * (y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) c = !c; return c; };
  const taken = (x, y, self) => { for (const i of grid.get(Math.floor(x / CS) + ',' + Math.floor(y / CS)) || []) if (i !== self && x >= info[i].b[0] && x <= info[i].b[2] && y >= info[i].b[1] && y <= info[i].b[3] && inQ(x, y, info[i].q)) return true; return false; };
  let unknownFacing = 0;
  plots.forEach((p, i) => {
    const o = info[i], hw = p.dimensions.width / 2, hd = p.dimensions.length / 2, a = (p.rot * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a);
    const sides = [{ nx: ux, ny: uy, h: hw, len: p.dimensions.length }, { nx: -ux, ny: -uy, h: hw, len: p.dimensions.length }, { nx: -uy, ny: ux, h: hd, len: p.dimensions.width }, { nx: uy, ny: -ux, h: hd, len: p.dimensions.width }];
    const open = sides.filter((sd) => !taken(o.c.x + sd.nx * (sd.h + 5), o.c.y + sd.ny * (sd.h + 5), i));
    if (!open.length) { unknownFacing++; return; }
    open.forEach((sd) => { sd.far = !taken(o.c.x + sd.nx * (sd.h + 30), o.c.y + sd.ny * (sd.h + 30), i); });
    open.sort((x, y) => (y.far ? 1 : 0) - (x.far ? 1 : 0) || x.len - y.len);   // wider road first, then the shorter (front) side
    const f = open[0], deg = (Math.atan2(f.ny, f.nx) * 180) / Math.PI; p.facing = deg >= 45 && deg < 135 ? 'North' : deg >= -45 && deg < 45 ? 'East' : deg >= -135 && deg < -45 ? 'South' : 'West'; p.roadFacing = true; p.corner = open.length >= 2;
  });
  const boundary = grow(hull(plots.flatMap((p) => { const a = (p.rot * Math.PI) / 180, c = { x: (p.geometry[0].x + p.geometry[2].x) / 2, y: (p.geometry[0].y + p.geometry[2].y) / 2 }, co = Math.cos(a), si = Math.sin(a); return p.geometry.map((g) => ({ x: c.x + (g.x - c.x) * co - (g.y - c.y) * si, y: c.y + (g.x - c.x) * si + (g.y - c.y) * co })); })), opt.grow ?? 15).map((p) => ({ x: r1(p.x), y: r1(p.y) }));
  const sizes = {}; plots.forEach((p) => { const k = `${p.dimensions.width}x${p.dimensions.length}`; sizes[k] = (sizes[k] || 0) + 1; });
  const blocks = {}; plots.forEach((p) => { blocks[p.block] = (blocks[p.block] || 0) + 1; });
  return { boundary, unknownFacing, sizes: Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 8), blocks: Object.keys(blocks).length };
}
