// 2D planning canvas: pan / zoom, plot selection, boundary editing (drag vertices), measuring.
import { roadRaster } from './roadMask.js';
import { STATUS, plotCorners, plotRect, roadRect, pointInPoly, polyArea, bbox, r1 } from './engine.js';

const AM = { garden: ['#c5e8b9', '#2f7d32'], club: ['#e6d9f5', '#6d4aa8'], tank: ['#cfe3f7', '#2f78c4'], parking: ['#d5d9df', '#556070'] };
const AMICON = { garden: '🌳', club: '🏛', tank: '💧', parking: 'P' };

export function createView2D(canvas, h) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1, drag = null, vdrag = -1, live = null, hover = null, meas = [], moved = 0, edit = null, ghost = null, marq = null;
  const T = { s: 1, ox: 0, oy: 0 };
  const w2s = (x, y) => [T.ox + x * T.s, T.oy - y * T.s];
  const s2w = (px, py) => ({ x: (px - T.ox) / T.s, y: (T.oy - py) / T.s });
  const bnd = (d) => d.boundary || d.project?.boundary;
  const poly = () => live || bnd(h.data());

  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width) return;
    dpr = window.devicePixelRatio || 1; W = r.width; H = r.height; canvas.width = W * dpr; canvas.height = H * dpr; draw();
  }
  function fit() {
    const d = h.data(); if (!d || !bnd(d)) return; const b = bbox(bnd(d)), m = 64;
    T.s = Math.max(0.05, Math.min((W - 2 * m) / (b.maxX - b.minX), (H - 2 * m) / (b.maxY - b.minY)));
    T.ox = (W - (b.maxX - b.minX) * T.s) / 2 - b.minX * T.s; T.oy = (H + (b.maxY - b.minY) * T.s) / 2 + b.minY * T.s; draw();
  }

  // one repaint per frame: wheel/drag/hover bursts no longer queue up dozens of slow full redraws
  let raf = 0;
  function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; render(); }); }
  function render() {
    const d = h.data(); if (!d || !W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#e6ece0'; ctx.fillRect(0, 0, W, H);
    // grid
    const step = T.s * 50 > 24 ? 50 : 100; ctx.strokeStyle = 'rgba(60,90,50,.07)'; ctx.lineWidth = 1; ctx.beginPath();
    const a = s2w(0, H), b = s2w(W, 0);
    for (let x = Math.floor(a.x / step) * step; x < b.x; x += step) { const [px] = w2s(x, 0); ctx.moveTo(px, 0); ctx.lineTo(px, H); }
    for (let y = Math.floor(a.y / step) * step; y < b.y; y += step) { const [, py] = w2s(0, y); ctx.moveTo(0, py); ctx.lineTo(W, py); }
    ctx.stroke();
    // land
    const P = poly(); ctx.beginPath(); P.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
    ctx.save(); ctx.shadowColor = 'rgba(40,60,30,.28)'; ctx.shadowBlur = 20; ctx.fillStyle = '#eef3e2'; ctx.fill(); ctx.restore();
    ctx.save(); ctx.clip();
    // roads built (Site progress → Roads & paving): dark grey, with a divider down the wide ones
    { const rs = d.project?.settings?.site?.road; if (rs && rs !== 'no') { const R = roadRaster(d, rs); if (R) { const [rx, ry] = w2s(R.x0, R.y1), sz = R.res * T.s; ctx.imageSmoothingEnabled = false; ctx.drawImage(R.canvas, rx, ry, R.gw * sz, R.gh * sz); ctx.imageSmoothingEnabled = true; } } }
    // amenities (garden with trees + pond, club roof, tank, parking bays)
    for (const am of d.amenities || []) {
      const [c, st] = AM[am.type] || AM.garden, [x0, y0] = w2s(am.rect.x0, am.rect.y1), [x1, y1] = w2s(am.rect.x1, am.rect.y0), w = x1 - x0, hh = y1 - y0;
      ctx.fillStyle = am.type === 'garden' ? '#bfe0a8' : c; ctx.fillRect(x0, y0, w, hh);
      if (am.type === 'garden') {
        let sd = Math.round(am.rect.x0 * 7 + am.rect.y0 * 13) % 997; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
        const n = Math.min(70, Math.floor((w * hh) / 900));
        for (let i = 0; i < n; i++) { const tx = x0 + 8 + rnd() * (w - 16), ty = y0 + 8 + rnd() * (hh - 16), r = 4 + rnd() * 5; ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.arc(tx + 2, ty + 2, r, 0, 7); ctx.fill(); ctx.fillStyle = ['#3f8f3a', '#4ea344', '#2f7d32'][i % 3]; ctx.beginPath(); ctx.arc(tx, ty, r, 0, 7); ctx.fill(); }
        if (w > 120) { ctx.fillStyle = '#8fd0ef'; ctx.strokeStyle = '#e9f7ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2 + hh * 0.12, w * 0.11, hh * 0.15, 0, 0, 7); ctx.fill(); ctx.stroke(); }
      } else if (am.type === 'parking') {
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); const bay = Math.max(9, T.s * 9); for (let x = x0 + bay; x < x1 - 2; x += bay) { ctx.moveTo(x, y0 + hh * 0.12); ctx.lineTo(x, y0 + hh * 0.45); ctx.moveTo(x, y0 + hh * 0.55); ctx.lineTo(x, y1 - hh * 0.12); } ctx.stroke();
      } else if (am.type === 'club') {
        ctx.fillStyle = '#c9b5e8'; ctx.fillRect(x0 + w * .15, y0 + hh * .2, w * .7, hh * .6); ctx.fillStyle = '#a98bd6'; ctx.fillRect(x0 + w * .15, y0 + hh * .2, w * .7, hh * .3); ctx.strokeStyle = '#6d4aa8'; ctx.lineWidth = 1; ctx.strokeRect(x0 + w * .15, y0 + hh * .2, w * .7, hh * .6);
      } else if (am.type === 'tank') {
        ctx.fillStyle = '#7db4e6'; ctx.strokeStyle = '#2f78c4'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc((x0 + x1) / 2, (y0 + y1) / 2, Math.min(w, hh) * 0.28, 0, 7); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = st; ctx.setLineDash([5, 3]); ctx.lineWidth = 1.2; ctx.strokeRect(x0, y0, w, hh); ctx.setLineDash([]);
      if (w > 46) { ctx.textAlign = 'center'; const fs = Math.max(10, Math.min(13, w / 9)); ctx.font = `700 ${fs}px Inter,sans-serif`; const t = `${AMICON[am.type] || ''} ${am.name}`, ty = y0 + 14; ctx.fillStyle = 'rgba(255,255,255,.78)'; const tw = ctx.measureText(t).width + 12; ctx.fillRect((x0 + x1) / 2 - tw / 2, ty - 11, tw, 17); ctx.fillStyle = st; ctx.fillText(t, (x0 + x1) / 2, ty + 1); ctx.font = '10px Inter,sans-serif'; ctx.fillText(`${Math.round(am.area || 0).toLocaleString('en-IN')} sq ft`, (x0 + x1) / 2, ty + 15); }
    }
    // roads: asphalt, kerb, lane markings, trees
    for (const r of d.roads || []) {
      const q = r.rect || roadRect(r), [x0, y0] = w2s(q.x0, q.y1), [x1, y1] = w2s(q.x1, q.y0);
      ctx.fillStyle = '#d4d8cf'; ctx.fillRect(x0 - 1.5, y0 - 1.5, x1 - x0 + 3, y1 - y0 + 3); ctx.fillStyle = r.type === 'main' ? '#454d5a' : '#58616e'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    for (const r of d.roads || []) {
      ctx.strokeStyle = r.type === 'main' ? 'rgba(255,214,90,.9)' : 'rgba(255,255,255,.65)'; ctx.setLineDash([9, 8]); ctx.lineWidth = 1.4; ctx.beginPath();
      const [x0, y0] = w2s(r.a.x, r.a.y), [x1, y1] = w2s(r.b.x, r.b.y); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
      if (h.showTrees?.() !== false) { const L = Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y), n = Math.floor(L / 45), nx = -(r.b.y - r.a.y) / L, ny = (r.b.x - r.a.x) / L, off = (r.width / 2 + 2.5) * T.s; for (let i = 1; i < n; i++) { const t = i / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t; for (const sg of [1, -1]) { ctx.fillStyle = '#4c9a43'; ctx.beginPath(); ctx.arc(px + nx * off * sg, py - ny * off * sg, Math.max(2, T.s * 2.4), 0, 7); ctx.fill(); } } }
    }
    // plots
    const fs = h.filterSet(), sel = h.selected(), multi = h.multi?.() || new Set();
    for (const p of d.plots || []) {
      const r = p.rect || plotRect(p), [x0, y0] = w2s(r.x0, r.y1), [x1, y1] = w2s(r.x1, r.y0), w = x1 - x0, hh = y1 - y0, dim = fs && !fs.has(p.id);
      ctx.globalAlpha = dim ? 0.18 : 1; ctx.fillStyle = (STATUS[p.status] || STATUS.Available).c;
      if (p.rot || p.poly) { ctx.beginPath(); plotCorners(p).forEach((q, i) => { const [sx, sy] = w2s(q.x, q.y); i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke(); }
      else { ctx.fillRect(x0 + .5, y0 + .5, w - 1, hh - 1);
      ctx.globalAlpha = 1; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(x0 + .5, y0 + .5, w - 1, hh - 1); }
      if (!dim && w > 26 && hh > 16) {
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `700 ${Math.min(12, w / 4.2)}px Inter,sans-serif`; ctx.fillText(p.plotNumber, x0 + w / 2, y0 + hh / 2 + (hh > 30 ? -1 : 4));
        if (hh > 30 && w > 38) { ctx.font = `500 ${Math.min(10, w / 5.5)}px Inter,sans-serif`; ctx.fillText(Math.round(p.area), x0 + w / 2, y0 + hh / 2 + 11); }
      }
      if (p.house && h.showHouses?.()) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x0 + w * .22 + 2, y0 + hh * .3 + 2, w * .56, hh * .4); ctx.fillStyle = '#f2ece1'; ctx.fillRect(x0 + w * .22, y0 + hh * .3, w * .56, hh * .4); ctx.fillStyle = '#b5523b'; ctx.fillRect(x0 + w * .22, y0 + hh * .3, w * .56, hh * .2); }
      if (p.wall && w > 16) { ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.4; ctx.strokeRect(x0 + 2.5, y0 + 2.5, w - 5, hh - 5); }
      if (multi.has(p.id)) { ctx.fillStyle = 'rgba(245,196,81,.55)'; ctx.fillRect(x0, y0, w, hh); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 2.5; ctx.strokeRect(x0 + 1.5, y0 + 1.5, w - 3, hh - 3); }
      if (p.id === sel || p.id === hover) { ctx.strokeStyle = p.id === sel ? '#f5c451' : '#0d1b33'; ctx.lineWidth = p.id === sel ? 3 : 2; ctx.strokeRect(x0 + 1, y0 + 1, w - 2, hh - 2); }
    }
    ctx.restore();
    // boundary
    ctx.beginPath(); P.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
    ctx.strokeStyle = '#0d1b33'; ctx.lineWidth = 2.4; ctx.stroke();
    if (h.tool?.() === 'boundary') {
      P.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fillStyle = '#c8a45d'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); });
      P.forEach((p, i) => { const q = P[(i + 1) % P.length], [x, y] = w2s((p.x + q.x) / 2, (p.y + q.y) / 2); const len = Math.hypot(q.x - p.x, q.y - p.y); ctx.fillStyle = '#0d1b33'; ctx.font = '600 10px Inter'; ctx.textAlign = 'center'; ctx.fillText(len.toFixed(0) + ' ft', x, y - 8); });
    }
    // design overlays: resize handles, ghost, marquee
    const dm = h.tool?.() === 'design' || h.tool?.() === 'addplot';
    if (dm && h.tool() === 'design' && multi.size === 1) { const p = (d.plots || []).find((q) => multi.has(q.id)); if (p && !ghost) { for (const k of HK) { const [hx, hy] = hpos(plotRect(p), k); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 2; ctx.fillRect(hx - 5, hy - 5, 10, 10); ctx.strokeRect(hx - 5, hy - 5, 10, 10); } } }
    if (edit && edit.type === 'moveMany' && edit.d) { const { dx, dy, bad } = edit.d; for (const id of edit.ids) { const q = (d.plots || []).find((z) => z.id === id); if (!q) continue; const r = plotRect(q), [a0, b0] = w2s(r.x0 + dx, r.y1 + dy), [a1, b1] = w2s(r.x1 + dx, r.y0 + dy); ctx.fillStyle = bad ? 'rgba(220,38,38,.3)' : 'rgba(22,163,74,.3)'; ctx.fillRect(a0, b0, a1 - a0, b1 - b0); ctx.strokeStyle = bad ? '#dc2626' : '#16a34a'; ctx.lineWidth = 1.5; ctx.strokeRect(a0, b0, a1 - a0, b1 - b0); } }
    if (ghost) { const [gx0, gy0] = w2s(ghost.r.x0, ghost.r.y1), [gx1, gy1] = w2s(ghost.r.x1, ghost.r.y0); ctx.fillStyle = ghost.bad ? 'rgba(220,38,38,.28)' : 'rgba(22,163,74,.28)'; ctx.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0); ctx.strokeStyle = ghost.bad ? '#dc2626' : '#16a34a'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0); ctx.setLineDash([]);
      const wf = ghost.r.x1 - ghost.r.x0, hf = ghost.r.y1 - ghost.r.y0, tx = `${wf.toFixed(1)} × ${hf.toFixed(1)} ft = ${Math.round(wf * hf)} sq ft${ghost.bad ? ' ✕ ' + ghost.bad : ''}`; ctx.font = '700 11px Inter'; const tw = ctx.measureText(tx).width + 12; ctx.fillStyle = ghost.bad ? '#dc2626' : '#0d1b33'; ctx.fillRect((gx0 + gx1) / 2 - tw / 2, gy0 - 24, tw, 18); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(tx, (gx0 + gx1) / 2, gy0 - 11); }
    if (marq) { const x = Math.min(marq.x0, marq.x1), y = Math.min(marq.y0, marq.y1); ctx.fillStyle = 'rgba(37,99,235,.12)'; ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.2; ctx.fillRect(x, y, Math.abs(marq.x1 - marq.x0), Math.abs(marq.y1 - marq.y0)); ctx.strokeRect(x, y, Math.abs(marq.x1 - marq.x0), Math.abs(marq.y1 - marq.y0)); }
    // gates
    for (const g of d.gates || []) {
      const [x, y] = w2s(g.x, g.y); ctx.fillStyle = g.type === 'entry' ? '#16a34a' : '#dc2626'; ctx.beginPath();
      const s = 9, dx = g.type === 'entry' ? 1 : 1; ctx.moveTo(x + (g.type === 'entry' ? 4 : -4) , y); ctx.lineTo(x + (g.type === 'entry' ? -s : s), y - s); ctx.lineTo(x + (g.type === 'entry' ? -s : s), y + s); ctx.closePath();
      ctx.fill(); ctx.font = '700 10px Inter'; ctx.textAlign = g.type === 'entry' ? 'left' : 'right'; ctx.fillText(g.type === 'entry' ? 'ENTRY' : 'EXIT', x + (g.type === 'entry' ? 8 : -8), y - 14);
    }
    // measure
    if (meas.length) { ctx.strokeStyle = '#e11d48'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath(); meas.forEach((p, i) => { const [x, y] = w2s(p.x, p.y); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]);
      meas.forEach((p) => { const [x, y] = w2s(p.x, p.y); ctx.fillStyle = '#e11d48'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); });
      if (meas.length === 2) { const [x0, y0] = w2s(meas[0].x, meas[0].y), [x1, y1] = w2s(meas[1].x, meas[1].y), t = Math.hypot(meas[1].x - meas[0].x, meas[1].y - meas[0].y).toFixed(1) + ' ft'; ctx.fillStyle = '#e11d48'; ctx.fillRect((x0 + x1) / 2 - 32, (y0 + y1) / 2 - 22, 64, 18); ctx.fillStyle = '#fff'; ctx.font = '700 11px Inter'; ctx.textAlign = 'center'; ctx.fillText(t, (x0 + x1) / 2, (y0 + y1) / 2 - 9); } }
    // north arrow + scale bar
    const nd = (d.project?.northDirection || 0) * Math.PI / 180; ctx.save(); ctx.translate(W - 190, 70); ctx.rotate(nd);
    ctx.fillStyle = '#0d1b33'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#c8a45d'; ctx.font = '700 12px Inter'; ctx.textAlign = 'center'; ctx.fillText('N', 0, -27); ctx.restore();
    const nice = [10, 20, 50, 100, 200, 500].find((v) => v * T.s > 80) || 500; ctx.fillStyle = '#0d1b33'; ctx.fillRect(74, H - 34, nice * T.s, 3); ctx.fillRect(74, H - 40, 2, 9); ctx.fillRect(74 + nice * T.s - 2, H - 40, 2, 9);
    ctx.font = '600 11px Inter'; ctx.textAlign = 'left'; ctx.fillText(nice + ' ft', 74, H - 44);
  }

  const HK = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const hpos = (r, k) => { const x = k.includes('w') ? r.x0 : k.includes('e') ? r.x1 : (r.x0 + r.x1) / 2, y = k.includes('n') ? r.y1 : k.includes('s') ? r.y0 : (r.y0 + r.y1) / 2; return w2s(x, y); };
  function hitHandle(px, py) { const d = h.data(), m = h.multi?.(); if (h.tool?.() !== 'design' || !m || m.size !== 1) return null; const p = (d.plots || []).find((q) => m.has(q.id)); if (!p) return null; const r = plotRect(p); for (const k of HK) { const [x, y] = hpos(r, k); if (Math.abs(x - px) < 8 && Math.abs(y - py) < 8) return { k, p, r }; } return null; }
  // snap a coordinate to nearby edges of plots / roads / amenities (within ~6px) else to 0.5 ft
  function snap(v, axis, skip) {
    const d = h.data(), tol = 6 / T.s; let best = null; const cand = [];
    const add = (r) => { cand.push(axis === 'x' ? r.x0 : r.y0, axis === 'x' ? r.x1 : r.y1); };
    for (const p of d.plots || []) if (p.id !== skip) add(plotRect(p)); for (const r of d.roads || []) add(r.rect || roadRect(r)); for (const a of d.amenities || []) add(a.rect);
    for (const c of cand) if (Math.abs(c - v) < tol && (best === null || Math.abs(c - v) < Math.abs(best - v))) best = c;
    return best !== null ? best : Math.round(v * 2) / 2;
  }
  const setGhost = (r, skip) => { r = { x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), y0: Math.min(r.y0, r.y1), y1: Math.max(r.y0, r.y1) }; ghost = { r, bad: h.check?.(r, skip) || null }; };
  function hitPlot(wp) { const d = h.data(); for (const p of d.plots || []) { const r = p.rect || plotRect(p); if (wp.x >= r.x0 && wp.x <= r.x1 && wp.y >= r.y0 && wp.y <= r.y1) return p; } return null; }
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hitVertex(px, py) { const P = poly(); for (let i = 0; i < P.length; i++) { const [x, y] = w2s(P[i].x, P[i].y); if (Math.hypot(x - px, y - py) < 11) return i; } return -1; }

  canvas.addEventListener('pointerdown', (e) => {
    const [px, py] = pos(e); moved = 0; canvas.setPointerCapture(e.pointerId);
    if (h.tool?.() === 'boundary' && e.button === 0) { const i = hitVertex(px, py); if (i >= 0) { vdrag = i; live = poly().map((p) => ({ ...p })); return; } }
    const tl = h.tool?.();
    if (e.button === 0 && tl === 'design') {
      const hh = hitHandle(px, py); if (hh) { edit = { type: 'resize', k: hh.k, id: hh.p.id, r0: hh.r }; return; }
      const w = s2w(px, py), p = hitPlot(w), m = h.multi?.();
      if (p && m?.size === 1 && m.has(p.id)) { edit = { type: 'move', id: p.id, r0: plotRect(p), w0: w }; return; }
      if (p && m?.size > 1 && m.has(p.id)) { edit = { type: 'moveMany', ids: [...m], w0: w, d: null, hit: p.id }; return; }
      marq = { x0: px, y0: py, x1: px, y1: py, hit: p ? p.id : null, add: e.shiftKey }; return;   // drag = box-select, plain click = toggle (right / middle button drag pans)
    }
    if (e.button === 0 && tl === 'addplot') { const w = s2w(px, py); edit = { type: 'add', a: { x: snap(w.x, 'x'), y: snap(w.y, 'y') } }; return; }
    drag = { x: px, y: py, ox: T.ox, oy: T.oy };
  });
  canvas.addEventListener('pointermove', (e) => {
    const [px, py] = pos(e);
    if (vdrag >= 0) { const w = s2w(px, py); live[vdrag] = { x: r1(w.x), y: r1(w.y) }; h.onLive?.(polyArea(live)); draw(); return; }
    if (edit) {
      const w = s2w(px, py); moved = 5;
      if (edit.type === 'resize') { const r = { ...edit.r0 }, k = edit.k; if (k.includes('w')) r.x0 = snap(w.x, 'x', edit.id); if (k.includes('e')) r.x1 = snap(w.x, 'x', edit.id); if (k.includes('s')) r.y0 = snap(w.y, 'y', edit.id); if (k.includes('n')) r.y1 = snap(w.y, 'y', edit.id); setGhost(r, [edit.id]); }
      else if (edit.type === 'move') { let dx = w.x - edit.w0.x, dy = w.y - edit.w0.y; const r0 = edit.r0, nx0 = snap(r0.x0 + dx, 'x', edit.id), nx1 = snap(r0.x1 + dx, 'x', edit.id); dx = Math.abs(nx0 - (r0.x0 + dx)) <= Math.abs(nx1 - (r0.x1 + dx)) ? nx0 - r0.x0 : nx1 - r0.x1; const ny0 = snap(r0.y0 + dy, 'y', edit.id), ny1 = snap(r0.y1 + dy, 'y', edit.id); dy = Math.abs(ny0 - (r0.y0 + dy)) <= Math.abs(ny1 - (r0.y1 + dy)) ? ny0 - r0.y0 : ny1 - r0.y1; setGhost({ x0: r0.x0 + dx, x1: r0.x1 + dx, y0: r0.y0 + dy, y1: r0.y1 + dy }, [edit.id]); }
      else if (edit.type === 'moveMany') { const dx = Math.round((w.x - edit.w0.x) * 2) / 2, dy = Math.round((w.y - edit.w0.y) * 2) / 2; edit.d = { dx, dy, bad: h.checkMany?.(edit.ids, dx, dy) }; }
      else if (edit.type === 'add') setGhost({ x0: edit.a.x, y0: edit.a.y, x1: snap(w.x, 'x'), y1: snap(w.y, 'y') }, []);
      draw(); return;
    }
    if (marq) { marq.x1 = px; marq.y1 = py; draw(); return; }
    if (drag) { moved = Math.hypot(px - drag.x, py - drag.y); if (moved > 3) { T.ox = drag.ox + px - drag.x; T.oy = drag.oy + py - drag.y; draw(); } return; }
    const p = hitPlot(s2w(px, py)); const id = p ? p.id : null;
    if (id !== hover) { hover = id; draw(); }
    h.onHover?.(p, e);
    canvas.style.cursor = h.tool?.() === 'addplot' ? 'crosshair' : h.tool?.() === 'design' ? (hitHandle(px, py) ? 'nwse-resize' : p ? 'pointer' : 'default') : h.tool?.() === 'boundary' ? (hitVertex(px, py) >= 0 ? 'grab' : 'crosshair') : h.tool?.() === 'measure' ? 'crosshair' : p ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerup', (e) => {
    const [px, py] = pos(e);
    if (vdrag >= 0) { const np = live; vdrag = -1; live = null; h.onBoundary?.(np); draw(); return; }
    if (edit && edit.type === 'moveMany') { const ed = edit; edit = null; draw(); if (!ed.d || (!ed.d.dx && !ed.d.dy)) { h.onToggle?.(ed.hit); return; } h.onMoveMany?.(ed.ids, ed.d.dx, ed.d.dy); return; }
    if (edit) { const ed = edit, g = ghost; edit = null; ghost = null; draw(); if (!g && ed.type === 'move') h.onToggle?.(ed.id); if (g) { if (ed.type === 'add') h.onAddRect?.(g.r); else h.onRect?.(ed.id, g.r); } return; }
    if (marq) { const q = marq; marq = null; if (Math.hypot(q.x1 - q.x0, q.y1 - q.y0) < 4) { h.onToggle?.(q.hit); draw(); return; } const a = s2w(Math.min(q.x0, q.x1), Math.max(q.y0, q.y1)), b = s2w(Math.max(q.x0, q.x1), Math.min(q.y0, q.y1)); const ids = (h.data().plots || []).filter((p) => { const r = plotRect(p); return r.x0 < b.x && r.x1 > a.x && r.y0 < b.y && r.y1 > a.y; }).map((p) => p.id); h.onMarquee?.(ids, q.add); draw(); return; }
    const was = drag; drag = null;
    if (was && moved < 4) {
      const w = s2w(px, py);
      if (h.tool?.() === 'measure') { if (meas.length >= 2) meas = []; meas.push(w); if (meas.length === 2) h.onMeasure?.(Math.hypot(meas[1].x - meas[0].x, meas[1].y - meas[0].y)); draw(); return; }
      if (h.tool?.() === 'boundary' || h.tool?.() === 'addplot') return;
      const p = hitPlot(w); if (h.tool?.() === 'design') { h.onToggle?.(p ? p.id : null); return; } h.onSelect?.(p ? p.id : null);
    }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; h.onHover?.(null); draw(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); const [px, py] = pos(e), w = s2w(px, py); let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1); if (Math.abs(dy) < 0.5) return; dy = Math.max(-120, Math.min(120, dy)); const k = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0014)); T.s = Math.min(40, Math.max(0.1, T.s * k)); T.ox = px - w.x * T.s; T.oy = py + w.y * T.s; draw();
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => {
    if (h.tool?.() !== 'boundary') return; const [px, py] = pos(e), w = s2w(px, py), P = poly(); let best = null;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length], dx = q.x - p.x, dy = q.y - p.y, t = Math.max(0, Math.min(1, ((w.x - p.x) * dx + (w.y - p.y) * dy) / (dx * dx + dy * dy))), cx = p.x + t * dx, cy = p.y + t * dy, dist = Math.hypot(w.x - cx, w.y - cy); if (!best || dist < best.dist) best = { dist, i, x: cx, y: cy }; });
    if (best && best.dist * T.s < 16) { const np = P.map((p) => ({ ...p })); np.splice(best.i + 1, 0, { x: r1(best.x), y: r1(best.y) }); h.onBoundary?.(np); }
  });
  canvas.addEventListener('contextmenu', (e) => {
    if (h.tool?.() !== 'boundary') return; e.preventDefault(); const [px, py] = pos(e), i = hitVertex(px, py), P = poly();
    if (i >= 0 && P.length > 3) h.onBoundary?.(P.filter((_, k) => k !== i));
  });
  new ResizeObserver(resize).observe(canvas);
  return { draw, fit, resize, w2s, clearMeasure() { meas = []; draw(); } };
}

// Small static thumbnail of a land (used by the Lands portfolio page)
export function drawThumb(canvas, d, w = 300, hgt = 170) {
  const dpr = window.devicePixelRatio || 1; canvas.width = w * dpr; canvas.height = hgt * dpr; canvas.style.width = '100%'; canvas.style.height = 'auto'; canvas.style.aspectRatio = `${w}/${hgt}`;
  const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#e9eef3'; c.fillRect(0, 0, w, hgt);
  const B = d.boundary; if (!B?.length) return; const b = bbox(B), m = 12, s = Math.min((w - 2 * m) / (b.maxX - b.minX), (hgt - 2 * m) / (b.maxY - b.minY)), ox = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s, oy = (hgt + (b.maxY - b.minY) * s) / 2 + b.minY * s;
  const P = (x, y) => [ox + x * s, oy - y * s], rect = (r, f, st) => { const [x0, y0] = P(r.x0, r.y1), [x1, y1] = P(r.x1, r.y0); c.fillStyle = f; c.fillRect(x0, y0, x1 - x0, y1 - y0); if (st) { c.strokeStyle = st; c.lineWidth = .6; c.strokeRect(x0 + .3, y0 + .3, x1 - x0 - .6, y1 - y0 - .6); } };
  c.beginPath(); B.forEach((p, i) => { const [x, y] = P(p.x, p.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#f7f4ea'; c.fill(); c.save(); c.clip();
  for (const a of d.amenities || []) rect(a.rect, (AM[a.type] || AM.garden)[0]);
  for (const r of d.roads || []) rect(r.rect || roadRect(r), '#6d7683');
  for (const p of d.plots || []) { if (p.rot || p.poly) { c.beginPath(); plotCorners(p).forEach((q, i) => { const [x, y] = P(q.x, q.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = (STATUS[p.status] || STATUS.Available).c; c.fill(); } else rect(plotRect(p), (STATUS[p.status] || STATUS.Available).c, '#fff'); }
  c.restore(); c.beginPath(); B.forEach((p, i) => { const [x, y] = P(p.x, p.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.strokeStyle = '#0d1b33'; c.lineWidth = 1.8; c.stroke();
}
