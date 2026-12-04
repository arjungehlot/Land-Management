// Full plot information: surroundings, mini map, history and a printable plot sheet.
import * as E from './engine.js';
import { S, esc, inr, num, fdate, derive, toast } from './store.js';

const roadRect = (r) => r.rect || E.roadRect(r);
const SIDES = [['North', (r) => ({ x0: r.x0 + 1, x1: r.x1 - 1, y0: r.y1, y1: r.y1 + 1.5 })], ['South', (r) => ({ x0: r.x0 + 1, x1: r.x1 - 1, y0: r.y0 - 1.5, y1: r.y0 })],
  ['East', (r) => ({ x0: r.x1, x1: r.x1 + 1.5, y0: r.y0 + 1, y1: r.y1 - 1 })], ['West', (r) => ({ x0: r.x0 - 1.5, x1: r.x0, y0: r.y0 + 1, y1: r.y1 - 1 })]];
const AMN = { garden: 'Garden', club: 'Club house', tank: 'Water tank', parking: 'Parking' };

// What lies on each side of the plot + distances to amenities and gates
export function surroundings(p) {
  const r = E.plotRect(p), c = E.rectCenter(r), out = { sides: [], near: [], gates: [] };
  for (const [name, f] of SIDES) {
    const q = f(r), plots = S.plots.filter((o) => o.id !== p.id && E.rectOverlap(q, E.plotRect(o), 0)), road = S.roads.find((o) => E.rectOverlap(q, roadRect(o), 0)), am = S.amenities.find((o) => E.rectOverlap(q, o.rect, 0));
    let t, kind;
    if (road) { t = `${road.name || (road.type === 'main' ? 'Main road' : 'Road')} · ${road.width} ft wide`; kind = 'road'; }
    else if (am) { t = `${am.name} (${AMN[am.type] || am.type})`; kind = 'amenity'; }
    else if (plots.length) { t = 'Plot ' + plots.map((o) => o.plotNumber).join(', '); kind = 'plot'; }
    else { const mid = { x: (q.x0 + q.x1) / 2, y: (q.y0 + q.y1) / 2 }; t = E.pointInPoly(mid, S.project.boundary) ? 'Open land' : `Boundary wall · ${S.project.surroundings?.[name.toLowerCase()] || 'outside'}`; kind = 'edge'; }
    out.sides.push({ name, text: t, kind });
  }
  for (const a of S.amenities) { const ac = E.rectCenter(a.rect); out.near.push({ type: a.type, name: a.name, d: Math.round(Math.hypot(ac.x - c.x, ac.y - c.y)) }); }
  out.near.sort((a, b) => a.d - b.d);
  for (const g of S.project.layout?.gates || []) out.gates.push({ type: g.type, d: Math.round(Math.hypot(g.x - c.x, g.y - c.y)) });
  return out;
}

// Mini map around the plot with dimensions
export function drawMini(canvas, p, W = 420, H = 230) {
  const dpr = window.devicePixelRatio || 1; canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = '100%'; canvas.style.maxWidth = W + 'px'; canvas.style.aspectRatio = `${W}/${H}`;
  const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#eef1f5'; c.fillRect(0, 0, W, H);
  const r = E.plotRect(p), pad = 55, v = { x0: r.x0 - pad, x1: r.x1 + pad, y0: r.y0 - pad * H / W, y1: r.y1 + pad * H / W };
  const ex = Math.max(v.x1 - v.x0, (v.y1 - v.y0) * W / H), cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2, s = W / ex, ox = W / 2 - cx * s, oy = H / 2 + cy * s;
  const P = (x, y) => [ox + x * s, oy - y * s], rect = (q, f, st, lw = 1) => { const [x0, y0] = P(q.x0, q.y1), [x1, y1] = P(q.x1, q.y0); c.fillStyle = f; c.fillRect(x0, y0, x1 - x0, y1 - y0); if (st) { c.strokeStyle = st; c.lineWidth = lw; c.strokeRect(x0, y0, x1 - x0, y1 - y0); } return [x0, y0, x1, y1]; };
  const B = S.project.boundary; c.beginPath(); B.forEach((q, i) => { const [x, y] = P(q.x, q.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fillStyle = '#f7f4ea'; c.fill(); c.save(); c.clip();
  const AMc = { garden: '#c5e8b9', club: '#e6d9f5', tank: '#cfe3f7', parking: '#dde1e7' };
  for (const a of S.amenities) rect(a.rect, AMc[a.type] || '#c5e8b9', '#8aa', .8);
  for (const o of S.roads) rect(roadRect(o), '#6d7683');
  for (const o of S.plots) { const q = E.plotRect(o); const [x0, y0, x1, y1] = rect(q, o.id === p.id ? (E.STATUS[o.status]?.c || '#22c55e') : (E.STATUS[o.status]?.c || '#22c55e') + '55', '#fff', .8); if (o.id !== p.id && x1 - x0 > 20) { c.fillStyle = '#0d1b33'; c.font = '600 9px Inter'; c.textAlign = 'center'; c.fillText(o.plotNumber, (x0 + x1) / 2, (y0 + y1) / 2 + 3); } }
  c.restore(); c.strokeStyle = '#0d1b33'; c.lineWidth = 1.5; c.beginPath(); B.forEach((q, i) => { const [x, y] = P(q.x, q.y); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.stroke();
  const [x0, y0, x1, y1] = rect(r, 'rgba(0,0,0,0)', '#f5c451', 3); c.fillStyle = '#fff'; c.font = '700 13px Inter'; c.textAlign = 'center'; c.fillText(p.plotNumber, (x0 + x1) / 2, (y0 + y1) / 2 + 1);
  const dim = (t, x, y) => { c.font = '700 10.5px Inter'; const w = c.measureText(t).width + 8; c.fillStyle = '#0d1b33'; c.fillRect(x - w / 2, y - 8, w, 16); c.fillStyle = '#fff'; c.fillText(t, x, y + 4); };
  dim((r.x1 - r.x0).toFixed(1) + ' ft', (x0 + x1) / 2, y1 + 14); dim((r.y1 - r.y0).toFixed(1) + ' ft', x1 + 26, (y0 + y1) / 2);
  c.fillStyle = '#0d1b33'; c.beginPath(); c.moveTo(W - 22, 10); c.lineTo(W - 16, 28); c.lineTo(W - 22, 24); c.lineTo(W - 28, 28); c.closePath(); c.fill(); c.font = '700 10px Inter'; c.fillText('N', W - 22, 40);
}

export function plotHistory(p) {
  return (S.audit || []).filter((a) => a.entityId === p.id).slice(0, 15).map((a) => ({ at: a.at, user: a.user, action: a.action, changes: (a.changes || []).filter((x) => !['updatedAt'].includes(x.field)).map((x) => `${x.field}: ${fmt(x.old)} → ${fmt(x.new)}`).join(' · ') }));
}
const fmt = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? '…' : String(v));

export function plotMetrics(p) {
  const r = E.plotRect(p), w = r.x1 - r.x0, h = r.y1 - r.y0;
  return { w: +w.toFixed(2), h: +h.toFixed(2), area: p.area, sqyd: p.area / 9, sqm: p.area * 0.092903, perim: 2 * (w + h), shape: Math.abs(w - h) < 1 ? 'Square' : w > h ? 'Wide' : 'Deep', ratio: (Math.max(w, h) / Math.min(w, h)).toFixed(2) };
}

// Printable plot sheet
export function printPlot(p) {
  const d = derive(p), m = plotMetrics(p), s = surroundings(p), cv = document.createElement('canvas'); drawMini(cv, p, 640, 340);
  const pays = S.payments.filter((x) => x.plotId === p.id), w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print', true);
  const row = (k, v) => `<tr><td class="k">${k}</td><td>${v}</td></tr>`;
  w.document.write(`<html><head><title>Plot ${esc(p.plotNumber)} – ${esc(S.project.name)}</title><style>body{font-family:Arial,sans-serif;margin:28px;color:#0d1b33}h1{margin:0}h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#6b7686;border-bottom:1px solid #dde3ec;padding-bottom:4px;margin:20px 0 6px}table{border-collapse:collapse;width:100%}td{padding:5px 8px;border-bottom:1px solid #eef1f6;font-size:13px}td.k{color:#6b7686;width:34%}.g{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}img{max-width:100%;border:1px solid #dde3ec;border-radius:8px}.b{display:inline-block;background:#0d1b33;color:#fff;border-radius:99px;padding:2px 10px;font-size:12px}</style></head><body>
  <div style="display:flex;justify-content:space-between;align-items:flex-end"><div><div style="color:#6b7686">${esc(S.project.name)} · ${esc(S.project.location?.address || '')}</div><h1>Plot ${esc(p.plotNumber)} <span class="b">${esc(p.status)}</span></h1></div><div style="text-align:right;color:#6b7686">Printed ${new Date().toLocaleString('en-IN')}</div></div>
  <h2>Location</h2><img src="${cv.toDataURL()}">
  <div class="g"><div><h2>Size</h2><table>${row('Dimensions', `${m.w} × ${m.h} ft`)}${row('Area', `${num(p.area, 1)} sq ft · ${num(m.sqyd, 1)} sq yd · ${num(m.sqm, 1)} sq m`)}${row('Perimeter', num(m.perim, 1) + ' ft')}${row('Block / Row', `${esc(p.block)} / ${esc(p.row || '—')}`)}${row('Facing', p.facing)}${row('Road facing', esc(p.roadFacing))}${row('Corner plot', p.corner ? 'Yes' : 'No')}</table></div>
  <div><h2>Price</h2><table>${row('Rate', inr(p.pricePerSqFt) + ' / sq ft')}${row('Total', inr(d.total))}${row('Discount', inr(p.discount))}${row('Final price', '<b>' + inr(d.final) + '</b>')}${row('Paid', inr(d.paid))}${row('Balance', inr(d.remaining))}</table></div></div>
  <h2>Surroundings</h2><table>${s.sides.map((x) => row(x.name + ' side', esc(x.text))).join('')}${s.near.slice(0, 4).map((x) => row('Distance to ' + esc(x.name), x.d + ' ft')).join('')}</table>
  ${p.buyer ? `<h2>Buyer</h2><table>${row('Name', esc(p.buyer.name))}${row('Phone', esc(p.buyer.phone))}${row('Booking date', fdate(p.sales?.bookingDate))}${row('Sale date', fdate(p.sales?.saleDate))}</table>` : ''}
  ${pays.length ? `<h2>Payments</h2><table>${pays.map((x) => `<tr><td>${fdate(x.paymentDate)}</td><td>${esc(x.paymentMethod)}</td><td style="text-align:right">${inr(x.amount)}</td></tr>`).join('')}</table>` : ''}
  <script>setTimeout(()=>print(),300)</script></body></html>`); w.document.close();
}

// People living around a plot: adjacent plots and the plots directly across the road
export function neighbours(p) {
  const r = E.plotRect(p), out = [], seen = new Set([p.id]);
  const strips = { North: (a, b) => ({ x0: r.x0 + 1, x1: r.x1 - 1, y0: r.y1 + a, y1: r.y1 + b }), South: (a, b) => ({ x0: r.x0 + 1, x1: r.x1 - 1, y0: r.y0 - b, y1: r.y0 - a }), East: (a, b) => ({ x0: r.x1 + a, x1: r.x1 + b, y0: r.y0 + 1, y1: r.y1 - 1 }), West: (a, b) => ({ x0: r.x0 - b, x1: r.x0 - a, y0: r.y0 + 1, y1: r.y1 - 1 }) };
  const dist = { North: (q) => q.y1 - r.y1, South: (q) => r.y0 - q.y0, East: (q) => q.x1 - r.x1, West: (q) => r.x0 - q.x0 };
  for (const side of ['North', 'South', 'East', 'West']) {
    const adj = S.plots.filter((o) => o.id !== p.id && E.rectOverlap(strips[side](0, 1.5), E.plotRect(o), 0));
    for (const o of adj) if (!seen.has(o.id)) { seen.add(o.id); out.push({ side, relation: 'Next to this plot', plot: o }); }
    if (adj.length) continue;
    const road = S.roads.find((o) => E.rectOverlap(strips[side](0, 1.5), roadRect(o), 0));
    if (road) { const far = dist[side](roadRect(road)); S.plots.filter((o) => o.id !== p.id && E.rectOverlap(strips[side](far + 0.3, far + 2), E.plotRect(o), 0)).forEach((o) => { if (!seen.has(o.id)) { seen.add(o.id); out.push({ side, relation: 'Across the road', plot: o }); } }); }
  }
  return out;
}
