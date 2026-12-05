// Vector layout PDF  →  plots (real corner polygons, in feet).  Needs `pdfjs-dist` (npm i pdfjs-dist).
// Works on CAD-exported PDFs where plot numbers / sizes are real text and plot sides are vector lines.
let pdfjs = null;
async function lib() {
  if (pdfjs) return pdfjs;
  for (const p of ['pdfjs-dist/legacy/build/pdf.mjs', 'pdfjs-dist/build/pdf.mjs']) { try { pdfjs = await import(p); return pdfjs; } catch { /* try next */ } }
  const e = new Error('PDF reader is not installed. Run  npm install  (it adds pdfjs-dist) and restart the server.'); e.status = 501; throw e;
}
const RAD = 180 / Math.PI, Q = 2,  med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
export const parseDim = (s) => {
  const m = String(s).match(/(\d+(?:\.\d+)?)\s*'\s*(?:-?\s*(\d+(?:\.\d+)?)\s*(?:''|"|′′))?\s*[xX×]\s*(\d+(?:\.\d+)?)\s*'\s*(?:-?\s*(\d+(?:\.\d+)?)\s*(?:''|"|′′))?/);
  return m ? [+m[1] + (+m[2] || 0) / 12, +m[3] + (+m[4] || 0) / 12] : null;
};
const ID = /^([A-Z]{1,2})\s?\/\s?(\d{1,3}\s?[A-Z]?)$/i;

export async function readVectors(buf, pageNo = 1) {
  const pj = await lib(), O = pj.OPS;
  const doc = await pj.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true, isEvalSupported: false }).promise;
  const page = await doc.getPage(Math.min(pageNo, doc.numPages)), vp = page.getViewport({ scale: 1 }), ops = await page.getOperatorList();
  const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
  let ctm = vp.transform.slice(); const stack = [], polys = []; let stroke = '';
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === O.save) stack.push(ctm.slice()); else if (f === O.restore) ctm = stack.pop() || ctm; else if (f === O.transform) ctm = mul(ctm, a);
    else if (f === O.setStrokeRGBColor) stroke = String(a);
    else if (f === O.constructPath) {
      const d = a[1] && a[1][0] !== undefined && typeof a[1][0] !== 'number' ? a[1][0] : a[1]; if (!d || typeof d[0] !== 'number') continue;
      const P = (x, y) => [ctm[0]*x+ctm[2]*y+ctm[4], ctm[1]*x+ctm[3]*y+ctm[5]]; let k = 0, sub = null;
      const flush = () => { if (sub && sub.length >= 2) polys.push({ pts: sub, c: stroke }); sub = null; };
      while (k < d.length) { const c = d[k++];
        if (c === 0) { flush(); sub = [P(d[k], d[k+1])]; k += 2; } else if (c === 1) { if (sub) sub.push(P(d[k], d[k+1])); k += 2; }
        else if (c === 2) { k += 6; } else if (c === 3) { k += 4; } else if (c === 4) { if (sub && sub.length) sub.push(sub[0].slice()); flush(); } else break; }
      flush();
    }
  }
  const tc = await page.getTextContent(), T = vp.transform;
  const texts = tc.items.filter((t) => t.str && t.str.trim()).map((t) => { const X = t.transform[4], Y = t.transform[5], dx = T[0]*t.transform[0]+T[2]*t.transform[1], dy = T[1]*t.transform[0]+T[3]*t.transform[1], ang = Math.atan2(dy, dx), w = t.width, h = t.height || 3;
    const x = T[0]*X+T[2]*Y+T[4], y = T[1]*X+T[3]*Y+T[5]; return { s: t.str.trim(), x, y, cx: x + Math.cos(ang) * w / 2 - Math.sin(ang) * h / 2, cy: y + Math.sin(ang) * w / 2 + Math.cos(ang) * h / 2, w, h, ang }; });
  return { polys, texts, W: vp.width, H: vp.height, pages: doc.numPages };
}

export function buildLayout(V, opts = {}) {
  const warn = [], ang = (t) => Math.round(t.ang * RAD * Q);
  // 1. wall segments (ignore tiny loops = label boxes / symbols)
  const segs = [];
  for (const p of V.polys) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of p.pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    if (p.pts.length > 2 && x1 - x0 < 10 && y1 - y0 < 10) continue; if (p.pts.length === 2 && Math.hypot(x1 - x0, y1 - y0) < 1) continue;
    for (let i = 0; i + 1 < p.pts.length; i++) { const a = p.pts[i], b = p.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 0.8) segs.push([a[0], a[1], b[0], b[1]]); }
  }
  // 2. plot-number texts
  const ids = V.texts.filter((t) => ID.test(t.s) && t.w < 14);
  if (!ids.length) { const e = new Error('No plot numbers (like “A/01”) found as text in this PDF. It may be a scanned image — export the layout from CAD as a vector PDF.'); e.status = 422; throw e; }
  // spatial index of wall segments → local wall direction (text angle is only approximate on angled blocks)
  const GC = 40, sgrid = new Map(); segs.forEach((g, i) => { const k = Math.floor((g[0] + g[2]) / 2 / GC) + ',' + Math.floor((g[1] + g[3]) / 2 / GC); (sgrid.get(k) || sgrid.set(k, []).get(k)).push(i); });
  const wallDeg = (t) => {
    const gx = Math.floor(t.cx / GC), gy = Math.floor(t.cy / GC), bins = new Float64Array(180); let tot = 0;
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (const i of sgrid.get(x + ',' + y) || []) { const g = segs[i], mx = (g[0] + g[2]) / 2 - t.cx, my = (g[1] + g[3]) / 2 - t.cy; if (mx * mx + my * my > 900) continue;
      const L = Math.hypot(g[2] - g[0], g[3] - g[1]); let a = (Math.atan2(g[3] - g[1], g[2] - g[0]) * RAD) % 90; if (a < 0) a += 90; bins[Math.round(a * 2) % 180] += L; tot += L; }
    if (!tot) return null; let b = 0; for (let i = 1; i < 180; i++) if (bins[i] > bins[b]) b = i; return b / 2;   // 0..90
  };
  const refine = (t) => { const td = t.ang * RAD, wd = wallDeg(t); if (wd === null) return Math.round(td * Q); let best = td, bd = 1e9; for (let m = -4; m <= 4; m++) { const c = wd + 90 * m, d = Math.abs(c - td); if (d < bd) { bd = d; best = c; } } return bd <= 9 ? Math.round(best * Q) : Math.round(td * Q); };
  const frames = new Map(); // angle (half-degrees) -> wall lines in that rotated frame
  const frame = (k) => {
    if (frames.has(k)) return frames.get(k); const deg = k / Q, r = -deg / RAD, c = Math.cos(r), s = Math.sin(r), H = [], Vs = [];
    for (const g of segs) { const ax = g[0]*c - g[1]*s, ay = g[0]*s + g[1]*c, bx = g[2]*c - g[3]*s, by = g[2]*s + g[3]*c, dx = bx - ax, dy = by - ay;
      const tl = 0.06 + 0.015 * Math.hypot(dx, dy); if (Math.abs(dy) < tl && Math.abs(dx) > 0.8) H.push([Math.min(ax, bx), Math.max(ax, bx), (ay + by) / 2]); else if (Math.abs(dx) < tl && Math.abs(dy) > 0.8) Vs.push([Math.min(ay, by), Math.max(ay, by), (ax + bx) / 2]); }
    const o = { H, V: Vs, c, s, deg }; frames.set(k, o); return o;
  };
  const cells = new Map();
  for (const t of ids) {
    const k = refine(t), F = frame(k), d = F.deg, qx = t.cx * F.c - t.cy * F.s, qy = t.cx * F.s + t.cy * F.c;
    let top = 1e9, bot = -1e9, lft = -1e9, rgt = 1e9; const tol = 0.4;
    for (const h of F.H) if (h[0] - tol <= qx && qx <= h[1] + tol) { if (h[2] > qy && h[2] < top) top = h[2]; else if (h[2] < qy && h[2] > bot) bot = h[2]; }
    for (const v of F.V) if (v[0] - tol <= qy && qy <= v[1] + tol) { if (v[2] > qx && v[2] < rgt) rgt = v[2]; else if (v[2] < qx && v[2] > lft) lft = v[2]; }
    const w = rgt - lft, h = top - bot; if (!(w > 3 && h > 3 && w < 160 && h < 160)) continue;
    const key = k + ':' + lft.toFixed(0) + ':' + bot.toFixed(0) + ':' + rgt.toFixed(0) + ':' + top.toFixed(0);
    const inv = (x, y) => [x * F.c + y * F.s, -x * F.s + y * F.c];
    if (!cells.has(key)) cells.set(key, { deg: d, w, h, corners: [inv(lft, bot), inv(rgt, bot), inv(rgt, top), inv(lft, top)], ids: [], F, lft, rgt, top, bot });
    cells.get(key).ids.push(t);
  }
  // 3. words inside each cell (prefix, yard area, dims)
  const near = V.texts; const list = [...cells.values()];
  for (const c of list) {
    const { F } = c; c.words = [];
    for (const t of near) { const qx = t.cx * F.c - t.cy * F.s, qy = t.cx * F.s + t.cy * F.c; if (qx > c.lft && qx < c.rgt && qy > c.bot && qy < c.top) c.words.push(t.s); }
  }
  // 4. scale (pdf pt per foot) from cells that carry a "30'x50'" size
  const ratios = [];
  for (const c of list) for (const s of c.words) { const dm = parseDim(s); if (dm) { const a = Math.min(c.w, c.h), b = Math.max(c.w, c.h), da = Math.min(...dm), db = Math.max(...dm); if (da > 5 && db > 5) { ratios.push(a / da); ratios.push(b / db); } break; } }
  let scale = opts.scale || med(ratios); if (!scale) { scale = 1; warn.push('No sizes like 30\'x50\' found — scale unknown, assuming 1 pt = 1 ft.'); }
  // 5. build plots
  const plots = [], seen = new Set();
  const pieces = [];   // a cell holding k plot numbers (divider line missing) is cut into k equal strips along its long side
  for (const c of list) {
    const uniq = []; for (const t of c.ids) if (!uniq.some((u) => u.s === t.s)) uniq.push(t);
    const nDims = c.words.filter((w2) => parseDim(w2)).length;
    if (uniq.length >= 2 && nDims === 1) { const cx0 = (c.lft + c.rgt) / 2, cy0 = (c.bot + c.top) / 2; uniq.sort((a, b) => Math.hypot(a.cx * c.F.c - a.cy * c.F.s - cx0, a.cx * c.F.s + a.cy * c.F.c - cy0) - Math.hypot(b.cx * c.F.c - b.cy * c.F.s - cx0, b.cx * c.F.s + b.cy * c.F.c - cy0)); uniq.length = 1; }   // one printed size = one plot
    if (uniq.length < 2) { pieces.push({ ...c, ids: uniq }); continue; }
    const alongX = c.rgt - c.lft >= c.top - c.bot, F = c.F, key = (t) => (alongX ? t.cx * F.c - t.cy * F.s : t.cx * F.s + t.cy * F.c), sorted = [...uniq].sort((a, b) => key(a) - key(b)), n = sorted.length;
    sorted.forEach((t, i) => { const lo = alongX ? c.lft + ((c.rgt - c.lft) * i) / n : c.bot + ((c.top - c.bot) * i) / n, hi = alongX ? c.lft + ((c.rgt - c.lft) * (i + 1)) / n : c.bot + ((c.top - c.bot) * (i + 1)) / n;
      const L = alongX ? c.lft : c.bot, R2 = alongX ? c.rgt : c.top; void L; void R2; const x0 = alongX ? lo : c.lft, x1 = alongX ? hi : c.rgt, y0 = alongX ? c.bot : lo, y1 = alongX ? c.top : hi;
      const inv = (x, y) => [x * F.c + y * F.s, -x * F.s + y * F.c];
      pieces.push({ deg: c.deg, w: x1 - x0, h: y1 - y0, corners: [inv(x0, y0), inv(x1, y0), inv(x1, y1), inv(x0, y1)], ids: [t], F, lft: x0, rgt: x1, top: y1, bot: y0, words: V.texts.filter((u) => { const qx = u.cx * F.c - u.cy * F.s, qy = u.cx * F.s + u.cy * F.c; return qx > x0 && qx < x1 && qy > y0 && qy < y1; }).map((u) => u.s), split: true }); });
  }
  for (const c of pieces) {
    const idt = c.ids[0], m = idt.s.match(ID), blk = m[1].toUpperCase(), num = m[2].replace(/\s/g, '').toUpperCase();
    const pre = c.words.find((s) => /^(VALLEY|GRAND|GREEN|GRAND VILLA|VILLA|G\.S\.?)$/i.test(s)) || (c.words.some((s) => /VALLEY/i.test(s)) ? 'VALLEY' : '');
    let nameKey = (pre ? pre.toUpperCase() + ' ' : '') + blk + '/' + num; if (seen.has(nameKey)) { let k = 2; while (seen.has(nameKey + '#' + k)) k++; nameKey += '#' + k; } seen.add(nameKey);
    let dim = null, yrd = null; for (const s of c.words) { dim = dim || parseDim(s); const y = s.match(/^([\d,.]+)\s*(YRD|GAZ|GAJ)/i); if (y) yrd = parseFloat(y[1].replace(/,/g, '')); }
    plots.push({ lp: [idt.cx, idt.cy], split: !!c.split, key: nameKey, prefix: pre ? pre.toUpperCase() : '', block: blk, no: num, label: (pre ? pre.toUpperCase() + ' ' : '') + blk + '/' + num, w: c.w / scale, d: c.h / scale, deg: c.deg, dim, yards: yrd, px: c.corners });
  }
  return { plots, scale, warn, idCount: ids.length, texts: V.texts.length, segs: segs.length, W: V.W, H: V.H };
}

// ---- to app format: feet, y-up, one rotated rect per plot --------------------------------------------------
import { finishLayout } from './src/lib/layoutFinish.js';
export function toApp(L) {
  const all = L.plots.flatMap((p) => p.px); const minX = Math.min(...all.map((q) => q[0])), maxY = Math.max(...all.map((q) => q[1])), s = L.scale, r1 = (v) => Math.round(v * 10) / 10;
  let rescued = 0;
  const plots = L.plots.map((p) => {
    const q = p.px.map((c) => ({ x: (c[0] - minX) / s, y: (maxY - c[1]) / s }));
    let cx = q.reduce((a, c) => a + c.x, 0) / 4, cy = q.reduce((a, c) => a + c.y, 0) / 4;
    let w = p.w, d = p.d, rot = -p.deg;
    if (p.dim) { const a = [w, d].sort((x, y) => x - y), b = [...p.dim].sort((x, y) => x - y); if (!(Math.abs(a[0] - b[0]) < 1.5 && Math.abs(a[1] - b[1]) < 2.5)) { rescued++; cx = (p.lp[0] - minX) / s; cy = (maxY - p.lp[1]) / s; const wide = w >= d; w = wide ? b[1] : b[0]; d = wide ? b[0] : b[1]; } } rot = ((rot % 180) + 180) % 180; if (rot > 90) rot -= 180; if (Math.abs(rot) < 0.6) rot = 0;
    // snap to the sizes printed on the drawing when they agree with the geometry
    if (p.dim) { const a = [w, d].sort((x, y) => x - y), b = [...p.dim].sort((x, y) => x - y); if (Math.abs(a[0] - b[0]) < 1.5 && Math.abs(a[1] - b[1]) < 2.5) { const wide = w >= d; w = wide ? b[1] : b[0]; d = wide ? b[0] : b[1]; } }
    const area = p.yards ? Math.round(p.yards * 9 * 10) / 10 : r1(w * d);
    return { plotNumber: p.label, block: (p.prefix ? p.prefix + ' ' : '') + p.block, area, width: r1(w), length: r1(d), dimensions: { width: r1(w), length: r1(d) },
      geometry: [{ x: cx - w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy + d / 2 }, { x: cx - w / 2, y: cy + d / 2 }], rot: r1(rot), facing: 'North', corner: false, roadFacing: false, printedSize: p.dim ? `${p.dim[0]}x${p.dim[1]}` : '' };
  });
  const { boundary, unknownFacing, sizes, blocks } = finishLayout(plots);
  const warnings_ = [...L.warn], warnings = warnings_;
  const missed = L.idCount - L.plots.length; if (missed > 0) warnings_.push(`${missed} plot numbers in the PDF could not be matched to a closed plot outline (angled or irregular plots, villas, shops). Add them later with the plan tools.`);
  const dupes = L.plots.filter((p) => p.key.includes('#')).length;
  if (dupes) warnings.push(`${dupes} plots share a number with another plot (e.g. repeated blocks) and were kept as “#2”.`);
  if (rescued) warnings.push(`${rescued} plots on angled blocks had unclear outlines — their size comes from the printed size and their position from the plot number label.`);
  if (unknownFacing) warnings.push(`${unknownFacing} plots are enclosed by other plots on all sides, so their facing is set to North.`);
  warnings.push('Facing and corner are worked out from the plot positions (not printed in the PDF). Roads and parks/amenities were not imported.');
  return { plots, boundary, scale: s, sizes, blocks, warnings };
}
export async function importPdf(buf) { const V = await readVectors(buf), L = buildLayout(V); const o = toApp(L); o.stats = { pdfTexts: V.texts.length, pdfShapes: V.polys.length, pages: V.pages }; return o; }
