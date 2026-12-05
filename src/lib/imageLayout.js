// Layout picture (PNG / JPG / WebP / GIF / BMP / AVIF … anything the browser can open) → plots.
// 1) the picture is split into regions of similar colour, 2) regions that look like plots (rectangular, similar size) become plots,
// 3) sizes come from "typical plot size" you give, 4) plot numbers are read by AI if it is set up, else numbered A-01, A-02 …
import { finishLayout } from './layoutFinish.js';

export async function loadImage(file, maxSide = 3400) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { throw new Error('This image format can’t be opened by the browser (HEIC/TIFF?). Save it as PNG or JPG and try again.'); }
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(bmp, 0, 0, w, h);
  const px = c.getImageData(0, 0, w, h); return { canvas: cv, w, h, data: px.data, orig: Uint8ClampedArray.from(px.data), name: file.name || 'pasted image' };
}

// A PDF that has no usable plot-number text (scanned, or numbers drawn as shapes): draw its first page as a picture instead.
export async function loadPdfAsImage(file, maxSide = 3400) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/build/pdf.mjs'), import('pdfjs-dist/build/pdf.worker.mjs')]);
  globalThis.pdfjsWorker = { WorkerMessageHandler: worker.WorkerMessageHandler };   // run the PDF reader inside the page (no extra file to serve)
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, page = await doc.getPage(1), v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: maxSide / Math.max(v0.width, v0.height) });
  const cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height); const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: c, viewport: v }).promise; const px = c.getImageData(0, 0, cv.width, cv.height);
  return { canvas: cv, w: cv.width, h: cv.height, data: px.data, orig: Uint8ClampedArray.from(px.data), name: file.name || 'PDF page 1' };
}

// ------------------------------------------------------------------------------------------ region detection ----
// text, numbers and dimension marks are small dark specks inside a plot — paint them out so every plot is one clean region
function despeckle(img) {
  const { w, h, data } = img, N = w * h, seen = new Uint8Array(N), stack = new Int32Array(N), ink = (p) => Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) < 205, lim = Math.max(36, Math.round(Math.min(w, h) * 0.035));
  for (let s = 0; s < N; s++) {
    if (seen[s] || !ink(s)) continue; let sp = 0, n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; const mem = []; stack[sp++] = s; seen[s] = 1;
    while (sp) { const p = stack[--sp], x = p % w, y = (p / w) | 0; n++; if (n <= 4000) mem.push(p); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const q = ny * w + nx; if (!seen[q] && ink(q)) { seen[q] = 1; stack[sp++] = q; } } }
    if (n <= 4000 && x1 - x0 < lim && y1 - y0 < lim) for (const p of mem) { data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = 255; }
  }
}
// thicken every drawn line by `r` px so small gaps in plot outlines close (otherwise a plot leaks into the road next to it)
function thicken(img, r) {
  const { w, h, data } = img, ink = new Uint8Array(w * h); for (let p = 0; p < w * h; p++) ink[p] = Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) < 205 ? 1 : 0;
  const out = new Uint8Array(ink); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!ink[y * w + x]) continue; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1; } }
  for (let p = 0; p < w * h; p++) if (out[p] && !ink[p]) { data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = 40; }
}

// Drawings often put a dimension channel ("9.14 [30']") or a long "PLOT SIZE = …" underline across the plots. Those cut one plot into
// two or three shapes. 1) thin strips that repeat along a row/column are glued to the plot beside them, 2) two cells stacked with the
// same width are glued when a neighbouring plot is as tall as both together (the plot size was just underlined, not divided).
function mergeSplit(cells, R) {
  const flat = (c) => { const t = ((c.th % 90) + 90) % 90; return t < 5.5 || t > 84.5; };
  const bx = (c) => { const xs = c.quad.map((q) => q.x), ys = c.quad.map((q) => q.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
  const med = (a) => { const q = [...a].sort((x, y) => x - y); return q[q.length >> 1] || 1; };
  const mk = (a, b, ca, cb) => { const x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1), y0 = Math.min(a.y0, b.y0), y1 = Math.max(a.y1, b.y1);
    return { col: ca.col, quad: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, d: y1 - y0, th: 0, area: ca.area + cb.area, rect: 1 }; };
  const tol = 4 * R + 6, ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0), near = (a, b) => Math.abs(a - b) <= tol;
  let list = cells.slice();
  for (let pass = 0; pass < 4; pass++) {
    let changed = false; const B = list.map((c) => (flat(c) ? bx(c) : null)), dead = new Set(), add = [];
    const ms = med(list.map((c) => Math.min(c.w, c.d)));
    // 1) thin strips
    const cand = [];
    list.forEach((c, i) => { const b = B[i]; if (!b) return; const w = b.x1 - b.x0, h = b.y1 - b.y0;
      if (w >= 1.6 * h) cand.push({ i, axis: 'h', t: h, k: b.y0 }); else if (h >= 1.6 * w) cand.push({ i, axis: 'v', t: w, k: b.x0 }); });
    const rep = (e) => cand.filter((o) => o.axis === e.axis && Math.abs(o.t - e.t) <= tol && Math.abs(o.k - e.k) <= tol).length;
    for (const e of cand) {
      if (dead.has(e.i) || (e.t > 0.3 * ms && rep(e) < 3)) continue; const b = B[e.i]; let best = -1, bs = 0;
      list.forEach((c, j) => { const n = B[j]; if (!n || j === e.i || dead.has(j)) return; const nw = n.x1 - n.x0, nh = n.y1 - n.y0;
        let ok, pref; if (e.axis === 'h') { ok = ov(b.x0, b.x1, n.x0, n.x1) >= 0.85 * Math.min(b.x1 - b.x0, nw) && Math.abs((b.x1 - b.x0) - nw) <= 0.2 * nw && e.t <= 0.5 * nh && (near(n.y1, b.y0) || near(n.y0, b.y1)); pref = near(n.y1, b.y0) ? 2 : 1; }
        else { ok = ov(b.y0, b.y1, n.y0, n.y1) >= 0.85 * Math.min(b.y1 - b.y0, nh) && Math.abs((b.y1 - b.y0) - nh) <= 0.2 * nh && e.t <= 0.5 * nw && (near(n.x1, b.x0) || near(n.x0, b.x1)); pref = near(n.x1, b.x0) ? 2 : 1; }
        if (ok && pref > bs) { bs = pref; best = j; } });
      if (best >= 0) { add.push(mk(b, B[best], list[e.i], list[best])); dead.add(e.i); dead.add(best); changed = true; B[best] = null; }
    }
    // 2) stacked pairs with a neighbour as tall as both
    for (let i = 0; i < list.length; i++) for (let j = 0; j < list.length; j++) {
      const a = B[i], b = B[j]; if (!a || !b || i === j || dead.has(i) || dead.has(j) || a.y1 > b.y0 + tol) continue; const aw = a.x1 - a.x0, bw = b.x1 - b.x0;
      if (!(near(a.y1, b.y0) && Math.abs(a.x0 - b.x0) <= 0.12 * aw && Math.abs(a.x1 - b.x1) <= 0.12 * aw)) continue;
      const H = b.y1 - a.y0, tall = list.some((c, k) => { const n = B[k]; if (!n || k === i || k === j || dead.has(k)) return false; return (near(n.x1, a.x0) || near(n.x0, a.x1)) && Math.abs((n.y1 - n.y0) - H) <= 0.12 * H && Math.abs(n.y0 - a.y0) <= 0.12 * H; });
      if (tall) { add.push(mk(a, b, list[i], list[j])); dead.add(i); dead.add(j); changed = true; }
    }
    list = list.filter((_, i) => !dead.has(i)).concat(add); if (!changed) break;
  }
  return list;
}
// thin dark lines that are only a little darker than a pale fill (plot lines on yellow / pink blocks, JPEG blur) are not "ink" for the
// test above — find them as narrow dark ridges (closing − original) and paint them dark so each plot becomes its own region
function lineBoost(img, rad, T) {
  const { w, h, data } = img, N = w * h, L = new Uint8Array(N); for (let p = 0; p < N; p++) L[p] = (data[p * 4] * 3 + data[p * 4 + 1] * 6 + data[p * 4 + 2]) / 10;
  const pass = (src, dst, horiz, isMax, r) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = isMax ? 0 : 255; for (let k = -r; k <= r; k++) { const xx = horiz ? x + k : x, yy = horiz ? y : y + k; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const v = src[yy * w + xx]; if (isMax ? v > m : v < m) m = v; } dst[y * w + x] = m; } };
  const A = new Uint8Array(N), B = new Uint8Array(N); pass(L, A, true, true, rad); pass(A, B, false, true, rad); pass(B, A, true, false, rad); pass(A, B, false, false, rad);   // B = closing(L)
  for (let p = 0; p < N; p++) if (B[p] - L[p] >= T) { data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = 40; }
}
export function detectCells(img) {
  despeckle(img); const R = img.R ?? (Math.min(img.w, img.h) >= 1500 ? 0 : 1); if (img.boost !== 0) lineBoost(img, Math.max(2, Math.round(Math.min(img.w, img.h) / 800)), img.boost || 26); thicken(img, R);
  const { w, h, data } = img, N = w * h, lab = new Int32Array(N), stack = new Int32Array(N);
  const dif = (a, b) => Math.max(Math.abs(data[a] - data[b]), Math.abs(data[a + 1] - data[b + 1]), Math.abs(data[a + 2] - data[b + 2]));
  const regs = []; let id = 0;
  for (let s = 0; s < N; s++) {
    if (lab[s]) continue; id++; const sp = s * 4, r0 = data[sp], g0 = data[sp + 1], b0 = data[sp + 2];
    let sp2 = 0, area = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, border = false; stack[sp2++] = s; lab[s] = id;
    while (sp2) {
      const p = stack[--sp2], x = p % w, y = (p / w) | 0; area++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      const q4 = p * 4;
      for (let d = 0; d < 4; d++) {
        let nx = x, ny = y; if (d === 0) nx--; else if (d === 1) nx++; else if (d === 2) ny--; else ny++; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx; if (lab[q]) continue; const qq = q * 4;
        if (dif(q4, qq) <= 16 && Math.max(Math.abs(data[qq] - r0), Math.abs(data[qq + 1] - g0), Math.abs(data[qq + 2] - b0)) <= 42) { lab[q] = id; stack[sp2++] = q; }
      }
    }
    if (area >= 60 && !border) { const mx = sx / area, my = sy / area, cxx = sxx / area - mx * mx, cyy = syy / area - my * my, cxy = sxy / area - mx * my; regs.push({ id, area, mx, my, th: 0.5 * Math.atan2(2 * cxy, cxx - cyy), x0, x1, y0, y1, pmin: [1e9, 1e9], pmax: [-1e9, -1e9], ex: [[0, 0, -1e9], [0, 0, -1e9], [0, 0, -1e9], [0, 0, -1e9]], col: [0, 0, 0], rmn: new Int32Array(y1 - y0 + 1).fill(1e9), rmx: new Int32Array(y1 - y0 + 1).fill(-1) }); }
  }
  // oriented box of every candidate (second pass)
  const byId = new Map(regs.map((r) => [r.id, r])); for (const r of regs) { r.c = Math.cos(r.th); r.s = Math.sin(r.th); }
  for (let p = 0; p < N; p++) { const r = byId.get(lab[p]); if (!r) continue; const x = (p % w) - r.mx, y = ((p / w) | 0) - r.my, u = x * r.c + y * r.s, v = -x * r.s + y * r.c; { r.col[0] += data[p * 4]; r.col[1] += data[p * 4 + 1]; r.col[2] += data[p * 4 + 2]; const X = p % w, Y = (p / w) | 0, k = [X + Y, -(X + Y), X - Y, Y - X]; for (let q = 0; q < 4; q++) if (k[q] > r.ex[q][2]) r.ex[q] = [X, Y, k[q]]; } if (u < r.pmin[0]) r.pmin[0] = u; if (u > r.pmax[0]) r.pmax[0] = u; if (v < r.pmin[1]) r.pmin[1] = v; if (v > r.pmax[1]) r.pmax[1] = v; { const ry = ((p / w) | 0) - r.y0, rx = p % w; if (rx < r.rmn[ry]) r.rmn[ry] = rx; if (rx > r.rmx[ry]) r.rmx[ry] = rx; } }
  const out = [];
  for (const r of regs) {
    const W = r.pmax[0] - r.pmin[0] + 1, D = r.pmax[1] - r.pmin[1] + 1, asp = Math.max(W, D) / Math.min(W, D); let rect = r.area / (W * D);
    // a plot full of printed text / dimensions has many holes: judge it by its outer shape (row spans) instead of its pixel count
    if (rect < 0.7 && rect > 0.5) { let span = 0; for (let k = 0; k < r.rmn.length; k++) if (r.rmx[k] >= 0) span += r.rmx[k] - r.rmn[k] + 1; if (span / ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)) >= 0.72) { rect = 0.7; r.area = span; r.rec = true; } }
    if (rect < 0.7 || asp > 9 || Math.max(W, D) > 0.55 * Math.min(w, h) || Math.min(W, D) < 5) continue;
    const cu = (r.pmin[0] + r.pmax[0]) / 2, cv = (r.pmin[1] + r.pmax[1]) / 2;
    const quad = r.ex.map(([X, Y]) => { const dx = X - r.mx, dy = Y - r.my, L = Math.hypot(dx, dy) || 1, k = 1.3 * R / L + 1; return { x: r.mx + dx * k, y: r.my + dy * k }; }).sort((a, b) => Math.atan2(a.y - r.my, a.x - r.mx) - Math.atan2(b.y - r.my, b.x - r.mx));
    out.push({ col: r.col.map((v) => v / r.area), quad, cx: r.mx + cu * r.c - cv * r.s, cy: r.my + cu * r.s + cv * r.c, w: W + 2 * R, d: D + 2 * R, th: (r.th * 180) / Math.PI, area: r.area, rect, rec: r.rec });
  }
  { const so = out.filter((c) => !c.rec).map((c) => c.area).sort((a, b) => a - b), mm = so[so.length >> 1] || 0; if (mm) { const keepIt = out.filter((c) => !c.rec || c.area < 2.5 * mm); out.splice(0, out.length, ...keepIt); } }   // recovered text-filled shapes must be plot sized (not an open space)
  out.splice(0, out.length, ...mergeSplit(out, R));
  if (!out.length) return { cells: [], note: 'No plot-like shapes found. Use a clear, top-down layout picture with visible plot lines.' };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, m = med(out.map((c) => c.area));
  const keep = out.filter((c) => c.area > m * 0.25 && c.area < m * 14), mc = [0, 1, 2].map((k) => med(keep.map((c) => c.col[k])));
  // outline colour: plots are drawn with dark lines, legend / table boxes often with a light or yellow one
  const dark = (c) => { let best = 255; for (const [px, py] of c.quad.map((q, i, a) => [(q.x + a[(i + 1) % 4].x) / 2, (q.y + a[(i + 1) % 4].y) / 2])) { const dx = px - c.cx, dy = py - c.cy, L = Math.hypot(dx, dy) || 1; for (let t = 0; t <= 2 * R + 5; t++) for (let o = -2; o <= 2; o++) { const X = Math.round(px + (dx / L) * t - (dy / L) * o), Y = Math.round(py + (dy / L) * t + (dx / L) * o); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = (Y * w + X) * 4, lum = 0.3 * img.orig[q] + 0.59 * img.orig[q + 1] + 0.11 * img.orig[q + 2]; if (lum < best) best = lum; } } return best; };
  const near = keep.filter((c) => Math.max(...c.col.map((v, k) => Math.abs(v - mc[k]))) < 38), good = near.length >= keep.length * 0.92 ? near : keep.filter((c) => (c.col[0] * 3 + c.col[1] * 6 + c.col[2]) / 10 > 100), ds = new Map(good.map((c) => [c, dark(c)])), ok = good.filter((c) => ds.get(c) < 150);
  return { cells: dropStrays(ok.length >= good.length * 0.85 ? ok : good) };   // legend / title boxes have another fill colour than the plots
}

// Straighten the detected plots: plots that sit side by side in a row (or one above the other in a stack) get the same top/bottom
// (or left/right), and edges that are almost on one line are put exactly on one line, so the plan looks like the drawing.
export function alignCells(cells) {
  const med = (a) => { const q = [...a].sort((x, y) => x - y); return q[q.length >> 1] || 1; };
  const dev = (c) => { const t = ((c.th % 90) + 90) % 90; return Math.min(t, 90 - t); };
  // a drawing whose plots are mostly axis-aligned: small tilts of the others are detection noise (square plots, JPEG blur), so straighten them too
  const tol = cells.filter((c) => dev(c) < 5.5).length >= cells.length * 0.5 ? 14 : 5.5, flat = (c) => dev(c) < tol;
  const B = []; cells.forEach((c, i) => { if (!flat(c)) return; const ax = Math.abs(c.th % 180) > 45 && Math.abs(c.th % 180) < 135 ? 1 : 0, w = ax ? c.d : c.w, h = ax ? c.w : c.d; B.push({ i, x0: c.cx - w / 2, x1: c.cx + w / 2, y0: c.cy - h / 2, y1: c.cy + h / 2 }); });
  B.forEach((b) => { b.o = [b.x0, b.x1, b.y0, b.y1]; });
  if (B.length < 2) return cells; const ms = med(B.map((b) => Math.min(b.x1 - b.x0, b.y1 - b.y0))), gap = ms * 0.3;
  const groups = (test) => { const par = B.map((_, k) => k), f = (k) => (par[k] === k ? k : (par[k] = f(par[k]))); for (let a = 0; a < B.length; a++) for (let b = a + 1; b < B.length; b++) if (test(B[a], B[b])) par[f(b)] = f(a); const m = new Map(); B.forEach((_, k) => { const r = f(k); (m.get(r) || m.set(r, []).get(r)).push(k); }); return [...m.values()].filter((g) => g.length > 1); };
  const ov = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  // side by side: same height band, touching
  for (const g of groups((a, b) => ov(a.y0, a.y1, b.y0, b.y1) > 0.5 * Math.min(a.y1 - a.y0, b.y1 - b.y0) && Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) < gap && Math.abs(a.y0 - b.y0) < 0.3 * Math.max(a.y1 - a.y0, b.y1 - b.y0) && Math.abs(a.y1 - b.y1) < 0.3 * Math.max(a.y1 - a.y0, b.y1 - b.y0))) { const y0 = Math.min(...g.map((k) => B[k].y0)), y1 = Math.max(...g.map((k) => B[k].y1)); g.forEach((k) => { B[k].y0 = y0; B[k].y1 = y1; }); }
  // stacked: same width band, touching
  for (const g of groups((a, b) => ov(a.x0, a.x1, b.x0, b.x1) > 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0) && Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) < gap && Math.abs(a.x0 - b.x0) < 0.3 * Math.max(a.x1 - a.x0, b.x1 - b.x0) && Math.abs(a.x1 - b.x1) < 0.3 * Math.max(a.x1 - a.x0, b.x1 - b.x0))) { const x0 = Math.min(...g.map((k) => B[k].x0)), x1 = Math.max(...g.map((k) => B[k].x1)); g.forEach((k) => { B[k].x0 = x0; B[k].x1 = x1; }); }
  // edges that are nearly on one line -> exactly one line (this also closes the hairline gaps between neighbours)
  const snap = (key) => { const v = []; B.forEach((b, k) => { v.push([b[key + '0'], k, 0], [b[key + '1'], k, 1]); }); v.sort((a, b) => a[0] - b[0]); const tol = ms * 0.14; let st = 0; for (let e = 1; e <= v.length; e++) if (e === v.length || v[e][0] - v[e - 1][0] > tol) { const mean = v.slice(st, e).reduce((a, x) => a + x[0], 0) / (e - st); for (let q = st; q < e; q++) B[v[q][1]][key + v[q][2]] = mean; st = e; } };
  snap('x'); snap('y');
  for (const b of B) { const c = cells[b.i]; if (c.quad) { const [ox0, ox1, oy0, oy1] = b.o, dxl = b.x0 - ox0, dxr = b.x1 - ox1, dyt = b.y0 - oy0, dyb = b.y1 - oy1; c.quad = c.quad.map((q) => ({ x: q.x + (Math.abs(q.x - ox0) < Math.abs(q.x - ox1) ? dxl : dxr), y: q.y + (Math.abs(q.y - oy0) < Math.abs(q.y - oy1) ? dyt : dyb) })); }
    if (dev(c) >= 5.5) c.quad = [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
    c.cx = (b.x0 + b.x1) / 2; c.cy = (b.y0 + b.y1) / 2; c.w = Math.max(2, b.x1 - b.x0); c.d = Math.max(2, b.y1 - b.y0); c.th = 0; }
  return cells;
}

// legend boxes, title blocks, north arrows … : small groups of shapes that stand apart from the main plotted area
function dropStrays(cells) {
  if (cells.length < 12) return cells;
  const ext = cells.map((c) => { const xs = c.quad.map((q) => q.x), ys = c.quad.map((q) => q.y); return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2, hx: (Math.max(...xs) - Math.min(...xs)) / 2, hy: (Math.max(...ys) - Math.min(...ys)) / 2 }; });
  const ms = [...cells.map((c) => Math.min(c.w, c.d))].sort((a, b) => a - b)[cells.length >> 1], tol = ms * 0.4, par = cells.map((_, i) => i), f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) { const A = ext[i], B = ext[j]; if (Math.abs(A.cx - B.cx) - A.hx - B.hx < tol && Math.abs(A.cy - B.cy) - A.hy - B.hy < tol) par[f(j)] = f(i); }
  const g = new Map(); cells.forEach((c, i) => { const r = f(i); (g.get(r) || g.set(r, []).get(r)).push(c); }); const big = Math.max(...[...g.values()].map((a) => a.length));
  return [...g.values()].filter((a) => a.length >= Math.max(3, big * 0.1)).flat();
}
// ------------------------------------------------------------------------------------------ cells → plots -------
const r1 = (v) => Math.round(v * 10) / 10;
export function buildPlots(cells, imgH, opt) {
  alignCells(cells);
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] || 1; };
  const shortSide = Math.min(opt.plotW, opt.plotD) * (opt.unit === 'm' ? 3.28084 : 1), scale = med(cells.map((c) => Math.min(c.w, c.d))) / shortSide;   // px per ft
  // blocks = groups of cells that touch each other
  const gap = Math.max(...cells.map((c) => Math.max(c.w, c.d))) * 0.55, par = cells.map((_, i) => i), find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const G = new Map(); cells.forEach((c, i) => { const k = Math.floor(c.cx / gap) + ',' + Math.floor(c.cy / gap); (G.get(k) || G.set(k, []).get(k)).push(i); });
  cells.forEach((c, i) => { const gx = Math.floor(c.cx / gap), gy = Math.floor(c.cy / gap); for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) for (const j of G.get(x + ',' + y) || []) if (j > i && Math.hypot(cells[j].cx - c.cx, cells[j].cy - c.cy) < (Math.max(c.w, c.d) + Math.max(cells[j].w, cells[j].d)) * 0.62) par[find(j)] = find(i); });
  const groups = new Map(); cells.forEach((c, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(i); });
  const order = [...groups.values()].sort((a, b) => Math.min(...a.map((i) => cells[i].cy)) - Math.min(...b.map((i) => cells[i].cy)) || Math.min(...a.map((i) => cells[i].cx)) - Math.min(...b.map((i) => cells[i].cx)));
  const letter = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const rowTol = med(cells.map((c) => Math.min(c.w, c.d))) * 0.6, name = new Map(), blockOf = new Map();
  order.forEach((idx, bi) => { const L = letter(bi), rows = [...idx].sort((a, b) => cells[a].cy - cells[b].cy); let n = 0, cur = [], last = null; const flush = () => { cur.sort((a, b) => cells[a].cx - cells[b].cx).forEach((i) => { name.set(i, `${L}-${String(++n).padStart(2, '0')}`); blockOf.set(i, L); }); cur = []; };
    for (const i of rows) { if (last !== null && cells[i].cy - last > rowTol) flush(); cur.push(i); last = cells[i].cy; } flush(); });
  const plots = cells.map((c, i) => {
    let th = ((c.th % 90) + 90) % 90; if (th > 45) th -= 90; if (Math.abs(th) < 5.5) th = 0;          // snap to straight
    let w = c.w / scale, d = c.d / scale; if (Math.abs(c.th - th) > 45) [w, d] = [d, w];
    const sn = (v) => (Math.abs(v - Math.round(v)) < 0.6 ? Math.round(v) : r1(v)); w = sn(w); d = sn(d);
    const cx = c.cx / scale, cy = (imgH - c.cy) / scale, lab = opt.labels?.get(i);
    let poly = null;
    if (c.quad && th === 0 && Math.min(c.w, c.d) >= 0.018 * imgH) {   // tiny plots: corner positions are too noisy (text, blur) — keep them rectangular
      const qs = c.quad.map((q) => ({ x: r1(q.x / scale), y: r1((imgH - q.y) / scale) })), box = [{ x: cx - w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy + d / 2 }, { x: cx - w / 2, y: cy + d / 2 }];
      const dev = Math.max(...box.map((b) => Math.min(...qs.map((q) => Math.hypot(q.x - b.x, q.y - b.y))))); if (dev > 0.1 * Math.min(w, d)) poly = qs;
    }
    return { poly: poly || undefined, plotNumber: lab || name.get(i), block: blockOf.get(i), area: poly ? Math.round(Math.abs(poly.reduce((a, q, k) => a + (q.x * poly[(k + 1) % 4].y - poly[(k + 1) % 4].x * q.y), 0)) / 2) : r1(w * d), width: w, length: d, dimensions: { width: w, length: d },
      geometry: [{ x: cx - w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy - d / 2 }, { x: cx + w / 2, y: cy + d / 2 }, { x: cx - w / 2, y: cy + d / 2 }], rot: r1(-th), facing: 'North', corner: false, roadFacing: false };
  });
  const seen = new Set(); plots.forEach((p) => { let n = p.plotNumber, k = 2; while (seen.has(n)) n = p.plotNumber + '#' + k++; p.plotNumber = n; seen.add(n); });
  const F = finishLayout(plots, { grow: 1.5 }), warnings = [];
  warnings.push(`Sizes are calculated from your “typical plot size” (${opt.plotW}×${opt.plotD} ${opt.unit === 'm' ? 'm' : 'ft'}) — change it if the sizes look wrong.`);
  if (!opt.labels) warnings.push('Plot numbers were generated (A-01, A-02 …). Turn on “Read plot numbers with AI” to use the numbers printed on the picture.');
  else warnings.push(`AI read ${opt.labelsRead} of ${plots.length} plot numbers; the rest were numbered automatically.`);
  if (F.unknownFacing) warnings.push(`${F.unknownFacing} plots are enclosed by other plots, so their facing is set to North.`);
  warnings.push('A picture has no real-world scale, so check a few plot sizes. Roads and parks are not imported.');
  return { plots, boundary: F.boundary, scale, sizes: F.sizes, blocks: F.blocks, warnings, cellsPx: cells.map((c) => ({ cx: c.cx, cy: c.cy, w: c.w, d: c.d, th: c.th })) };
}

// ------------------------------------------------------------------------------------------ AI plot numbers -----
// sends overlapping tiles of the picture to the server (key stays there) and snaps every number it reads onto the nearest plot
export async function readNumbers(img, cells, headers, progress) {
  const T = Math.max(1, Math.min(5, Math.ceil(Math.max(img.w, img.h) / 1000))), tw = img.w / T, th = img.h / T, pad = 0.08, jobs = [];
  for (let ty = 0; ty < T; ty++) for (let tx = 0; tx < T; tx++) jobs.push([Math.max(0, tx * tw - tw * pad), Math.max(0, ty * th - th * pad), Math.min(img.w, (tx + 1) * tw + tw * pad), Math.min(img.h, (ty + 1) * th + th * pad)]);
  const found = []; let done = 0, i = 0, failed = '';
  const worker = async () => {
    while (i < jobs.length) {
      const [x0, y0, x1, y1] = jobs[i++], cv = document.createElement('canvas'), z = Math.min(1.6, 1500 / Math.max(x1 - x0, y1 - y0)); cv.width = Math.round((x1 - x0) * z); cv.height = Math.round((y1 - y0) * z); cv.getContext('2d').drawImage(img.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, cv.width, cv.height);
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.88));
      try { const r = await fetch('/api/import/labels', { method: 'POST', headers: { ...headers, 'content-type': 'image/jpeg' }, body: blob, signal: AbortSignal.timeout(60000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); for (const l of j.labels || []) found.push({ t: String(l.t).trim(), x: x0 + l.x * (x1 - x0), y: y0 + l.y * (y1 - y0) }); }
      catch (e) { failed = e.message; }
      progress?.(++done, jobs.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (failed && !found.length) throw new Error(failed);
  const labels = new Map(), dist = new Map();
  for (const f of found) { let bi = -1, bd = 1e9; cells.forEach((c, k) => { const d = Math.hypot(c.cx - f.x, c.cy - f.y); if (d < bd) { bd = d; bi = k; } }); if (bi < 0 || bd > Math.max(cells[bi].w, cells[bi].d) * 0.9) continue; if (!dist.has(bi) || bd < dist.get(bi)) { dist.set(bi, bd); labels.set(bi, f.t); } }
  return labels;
}
