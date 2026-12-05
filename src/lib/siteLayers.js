// Works out where street lights and drains go from the plot positions (no road data needed):
// drains run along every plot side that faces open land (a road / lane), lights stand on the open land between plots.
import { plotCorners, pointInPoly } from './engine.js';

export function siteGeometry(plots, boundary) {
  const CS = 50, grid = new Map(), info = plots.map((p, i) => {
    const q = plotCorners(p), xs = q.map((a) => a.x), ys = q.map((a) => a.y), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], c = { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 };
    for (let gx = Math.floor(b[0] / CS); gx <= Math.floor(b[2] / CS); gx++) for (let gy = Math.floor(b[1] / CS); gy <= Math.floor(b[3] / CS); gy++) { const k = gx + ',' + gy; (grid.get(k) || grid.set(k, []).get(k)).push(i); }
    return { q, b, c };
  });
  const near = (x, y, r) => { const out = new Set(); for (let gx = Math.floor((x - r) / CS); gx <= Math.floor((x + r) / CS); gx++) for (let gy = Math.floor((y - r) / CS); gy <= Math.floor((y + r) / CS); gy++) for (const i of grid.get(gx + ',' + gy) || []) out.add(i); return out; };
  const inQ = (x, y, q) => { let c = false; for (let i = 0, j = 3; i < 4; j = i++) if ((q[i].y > y) !== (q[j].y > y) && x < ((q[j].x - q[i].x) * (y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) c = !c; return c; };
  const covered = (x, y, self = -1, m = 0) => { for (const i of near(x, y, m + 2)) if (i !== self) { const b = info[i].b; if (x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m && (m > 0 || inQ(x, y, info[i].q))) return true; } return false; };
  const inside = (x, y) => !boundary || boundary.length < 3 || pointInPoly({ x, y }, boundary);

  // drains
  const drains = [];
  info.forEach((o, i) => {
    for (let k = 0; k < 4; k++) {
      const a = o.q[k], b = o.q[(k + 1) % 4], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (L < 3) continue;
      let nx = dy / L, ny = -dx / L; if ((a.x - o.c.x) * nx + (a.y - o.c.y) * ny < 0 && ((a.x + b.x) / 2 - o.c.x) * nx + ((a.y + b.y) / 2 - o.c.y) * ny < 0) { nx = -nx; ny = -ny; }
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (covered(mx + nx * 4, my + ny * 4, i) || !inside(mx + nx * 4, my + ny * 4)) continue;
      drains.push([a.x + nx * 1.8, a.y + ny * 1.8, b.x + nx * 1.8, b.y + ny * 1.8]);
    }
  });

  // street lights
  const xs = (boundary || []).map((p) => p.x), ys = (boundary || []).map((p) => p.y), STEP = 24, cand = [];
  if (xs.length) for (let x = Math.min(...xs); x <= Math.max(...xs); x += STEP) for (let y = Math.min(...ys); y <= Math.max(...ys); y += STEP) {
    if (!inside(x, y) || covered(x, y, -1, 2) || !covered(x, y, -1, 22)) continue; cand.push({ x, y });
  }
  const lights = [], lg = new Map(), SP = 85;
  for (const p of cand) { const gx = Math.floor(p.x / SP), gy = Math.floor(p.y / SP); let ok = true; for (let a = gx - 1; a <= gx + 1 && ok; a++) for (let b = gy - 1; b <= gy + 1 && ok; b++) for (const q of lg.get(a + ',' + b) || []) if (Math.hypot(q.x - p.x, q.y - p.y) < SP) { ok = false; break; } if (ok) { lights.push(p); (lg.get(gx + ',' + gy) || lg.set(gx + ',' + gy, []).get(gx + ',' + gy)).push(p); } }
  return { drains, lights };
}
