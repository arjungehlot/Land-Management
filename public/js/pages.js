// Management pages: dashboard, plots, planner (land + auto plotting + AI), CRM, visits, reports, admin.
import * as E from './engine.js';
import { createView2D } from './view2d.js';
import { S, $, $$, esc, inr, short, num, fdate, today, badge, icon, api, emit, toast, modal, confirmBox, canEdit, isAdmin, derive, stats, plotById, savePlot, statusFlow, editPlotModal, splitModal, mergeSelected, loadProject, exportRows, matches, ROLES } from './core.js';

const nav = (p) => emit('nav', p);
const MONTHS = () => { const a = [], d = new Date(); d.setDate(1); for (let i = 11; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); a.push({ k: x.getFullYear() * 12 + x.getMonth(), l: x.toLocaleString('en', { month: 'short' }) }); } return a; };
const mk = (s) => { if (!s) return -1; const d = new Date(s); return d.getFullYear() * 12 + d.getMonth(); };

// ---------------------------------------------------------------- charts ----
function donut(items, size = 150) {
  const tot = items.reduce((a, i) => a + i.value, 0) || 1, r = size / 2 - 14, c = 2 * Math.PI * r; let off = 0;
  const arcs = items.filter((i) => i.value).map((i) => { const len = (i.value / tot) * c, s = `<circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${i.color}" stroke-width="20" stroke-dasharray="${len - 1.5} ${c - len + 1.5}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; off += len; return s; }).join('');
  return `<svg width="${size}" height="${size}"><circle r="${r}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="#eef1f6" stroke-width="20"/>${arcs}<text x="50%" y="48%" text-anchor="middle" font-family="Fraunces" font-size="26" font-weight="700" fill="#0d1b33">${tot}</text><text x="50%" y="62%" text-anchor="middle" font-size="10" fill="#6b7a90">PLOTS</text></svg>`;
}
function bars(labels, series, { h = 180, fmt = (v) => +(+v).toFixed(1) } = {}) {
  const W = 520, pad = { l: 38, b: 24, t: 10, r: 6 }, iw = W - pad.l - pad.r, ih = h - pad.t - pad.b, max = Math.max(1, ...series.flatMap((s) => s.data)) * 1.12, gw = iw / labels.length, bw = Math.min(22, (gw - 6) / series.length);
  let g = ''; for (let i = 0; i <= 4; i++) { const y = pad.t + ih - (ih * i) / 4; g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="#eef1f6"/><text x="${pad.l - 6}" y="${y + 3}" text-anchor="end" font-size="9" fill="#8a97ab">${fmt(max * i / 4)}</text>`; }
  labels.forEach((l, i) => { g += `<text x="${pad.l + gw * i + gw / 2}" y="${h - 8}" text-anchor="middle" font-size="9.5" fill="#6b7a90">${l}</text>`; series.forEach((s, k) => { const v = s.data[i], bh = (v / max) * ih, x = pad.l + gw * i + gw / 2 - (bw * series.length) / 2 + k * bw; g += `<rect x="${x}" y="${pad.t + ih - bh}" width="${bw - 2}" height="${Math.max(0, bh)}" rx="3" fill="${s.color}"><title>${l}: ${fmt(v)}</title></rect>`; }); });
  return `<svg viewBox="0 0 ${W} ${h}" width="100%">${g}</svg><div class="row" style="justify-content:center;gap:14px;margin-top:2px">${series.map((s) => `<span class="muted"><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${s.color};margin-right:5px"></i>${s.name}</span>`).join('')}</div>`;
}
const UT = [['plots', 'Plots', '#3b82f6'], ['roads', 'Roads', '#64748b'], ['park', 'Park / Garden', '#22c55e'], ['club', 'Club House', '#8b5cf6'], ['utility', 'Parking & Utility', '#f59e0b'], ['other', 'Other / Reserved', '#cbd5e1']];
export function utilization(st, plots) {
  const o = { ...st }; if (plots) { o.plots = plots.reduce((a, p) => a + p.area, 0); const rest = o.roads + o.park + o.club + o.utility; o.other = Math.max(0, o.total - o.plots - rest); } return o;
}
function utilBar(u) {
  const tot = u.total || 1;
  return `<div class="bar" style="height:14px">${UT.map(([k, , c]) => `<i style="width:${(u[k] / tot) * 100}%;background:${c}" title="${k}"></i>`).join('')}</div>
  <div class="grid g3" style="margin-top:10px;gap:6px 14px">${UT.map(([k, l, c]) => `<div style="display:flex;align-items:center;gap:7px"><i style="width:10px;height:10px;border-radius:3px;background:${c}"></i><span class="muted">${l}</span><b style="margin-left:auto">${num(u[k])}</b><span class="muted" style="width:44px;text-align:right">${((u[k] / tot) * 100).toFixed(1)}%</span></div>`).join('')}</div>`;
}
const kpi = (l, v, s, c) => `<div class="card kpi" style="--c:${c || 'var(--gold)'}"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s || '&nbsp;'}</div></div>`;
const unitConv = (sq) => { const u = S.project.unit || 'sqft'; return u === 'sqft' ? '' : `≈ ${num(E.fromSqft(sq, u, S.project.customFactor), 2)} ${E.UNITS[u].label}`; };

// ================================================================ DASHBOARD ====
function dashboard(el) {
  const st = stats(), M = MONTHS(), p = S.project;
  const cnt = M.map((m) => S.plots.filter((x) => ['Sold', 'Booked'].includes(x.status) && mk(x.sales?.bookingDate) === m.k).length);
  const rev = M.map((m) => S.plots.filter((x) => ['Sold', 'Booked'].includes(x.status) && mk(x.sales?.bookingDate) === m.k).reduce((a, x) => a + derive(x).final, 0) / 1e5);
  const col = M.map((m) => S.payments.filter((x) => mk(x.paymentDate) === m.k).reduce((a, x) => a + x.amount, 0) / 1e5);
  const byFace = ['North', 'South', 'East', 'West'].map((f) => S.plots.filter((x) => x.facing === f && x.status === 'Available').length);
  const out = S.plots.filter((x) => ['Sold', 'Booked'].includes(x.status) && derive(x).remaining > 0).sort((a, b) => derive(b).remaining - derive(a).remaining).slice(0, 7);
  const u = utilization(p.layout?.stats || { total: p.totalArea, roads: 0, park: 0, club: 0, utility: 0 }, S.plots);
  el.innerHTML = `<div class="head"><div><h2>Project Dashboard</h2><p>${esc(p.name)} · ${esc(p.location?.address || '')}</p></div></div>
  <div class="grid g4">${kpi('Total Land', num(st.land) + ' <small style="font-size:13px">sq ft</small>', unitConv(st.land) || 'Boundary area', '#c8a45d')}${kpi('Total Plots', st.total, `Avg ${num(S.plots.reduce((a, x) => a + x.area, 0) / (st.total || 1))} sq ft`, '#3b82f6')}${kpi('Total Sales Value', short(st.sales), 'Sold + Booked plots', '#8b5cf6')}${kpi('Collected', short(st.collected), `${st.sales ? ((st.collected / st.sales) * 100).toFixed(0) : 0}% of sales value`, '#22c55e')}</div>
  <div class="grid g5" style="margin-top:12px">${['Available', 'Reserved', 'Booked', 'Sold'].map((s) => kpi(s, st.counts[s], ((st.counts[s] / (st.total || 1)) * 100).toFixed(0) + '% of inventory', E.STATUS[s].c)).join('')}${kpi('Outstanding', short(st.outstanding), 'Yet to collect', '#ef4444')}</div>
  <div class="grid" style="grid-template-columns:1fr 1.5fr;margin-top:12px">
   <div class="card"><h3>Plot status <small>live inventory</small></h3><div class="donut">${donut(E.STATUS_LIST.map((s) => ({ label: s, value: st.counts[s], color: E.STATUS[s].c })))}<div class="leg">${E.STATUS_LIST.map((s) => `<div><i style="background:${E.STATUS[s].c}"></i>${s}<b>${st.counts[s]}</b></div>`).join('')}</div></div></div>
   <div class="card"><h3>Monthly sales <small>plots booked / sold per month</small></h3>${bars(M.map((m) => m.l), [{ name: 'Plots', data: cnt, color: '#0d1b33' }])}</div></div>
  <div class="grid g2" style="margin-top:12px"><div class="card"><h3>Revenue vs collections <small>₹ lakh</small></h3>${bars(M.map((m) => m.l), [{ name: 'Sales value', data: rev, color: '#c8a45d' }, { name: 'Collected', data: col, color: '#22c55e' }], { fmt: (v) => +v.toFixed(1) })}</div>
   <div class="card"><h3>Available inventory by facing</h3>${bars(['North', 'South', 'East', 'West'], [{ name: 'Available plots', data: byFace, color: '#22c55e' }], { h: 150 })}<h3 style="margin-top:12px">Land utilization <small>${num(u.total)} sq ft</small></h3>${utilBar(u)}</div></div>
  <div class="grid g2" style="margin-top:12px"><div class="card"><h3>Outstanding payments</h3><table><thead><tr><th>Plot</th><th>Buyer</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Due</th></tr></thead><tbody>${out.map((x) => { const d = derive(x); return `<tr class="click" data-plot="${x.id}"><td><b>${x.plotNumber}</b></td><td>${esc(x.buyer?.name)}</td><td class="num">${short(d.final)}</td><td class="num">${short(d.paid)}</td><td class="num" style="color:#c0392b"><b>${short(d.remaining)}</b></td></tr>`; }).join('') || '<tr><td colspan=5 class="empty">No dues</td></tr>'}</tbody></table></div>
   <div class="card"><h3>Recent activity</h3><div style="max-height:260px;overflow:auto">${S.audit.slice(0, 12).map((a) => `<div style="padding:6px 0;border-bottom:1px solid #eef1f6"><b>${esc(a.action)}</b> <span class="muted">${esc(a.label || '')}</span><br><small class="muted">${esc(a.user)} · ${new Date(a.at).toLocaleString('en-IN')}</small></div>`).join('')}</div></div></div>`;
  $$('[data-plot]', el).forEach((r) => (r.onclick = () => emit('openPlot', r.dataset.plot)));
}

// ==================================================================== PLOTS ====
const PF = { status: '', facing: '', block: '', text: '', minArea: '', maxArea: '', sel: new Set() };
function plots(el) {
  const blocks = [...new Set(S.plots.map((p) => p.block))].sort(), list = S.plots.filter((p) => matches(p, PF)).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber, undefined, { numeric: true }));
  el.innerHTML = `<div class="head"><div><h2>Plots</h2><p>${list.length} of ${S.plots.length} plots</p></div><span class="spacer"></span>
   <input id="pf-t" placeholder="Search plot / buyer…" value="${esc(PF.text)}" style="width:170px"><select id="pf-s" style="width:150px"><option value="">All status</option>${E.STATUS_LIST.map((s) => `<option ${PF.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
   <select id="pf-f" style="width:110px"><option value="">Facing</option>${['North', 'South', 'East', 'West'].map((s) => `<option ${PF.facing === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
   <select id="pf-b" style="width:100px"><option value="">Block</option>${blocks.map((s) => `<option ${PF.block === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
   <button class="btn" id="pl-merge" ${isAdmin() ? '' : 'disabled'}>Merge selected</button><button class="btn" id="pl-csv">${icon('down', 15)} CSV</button></div>
   <div class="tw"><table><thead><tr><th></th><th>Plot</th><th>Block</th><th class="num">Area</th><th>Size (ft)</th><th>Facing</th><th>Road</th><th>Corner</th><th class="num">Rate</th><th class="num">Price</th><th>Status</th><th>Buyer</th><th class="num">Paid</th><th></th></tr></thead><tbody>
   ${list.map((p) => { const d = derive(p); return `<tr><td><input type="checkbox" data-sel="${p.id}" ${PF.sel.has(p.id) ? 'checked' : ''} style="width:auto"></td><td class="click" data-plot="${p.id}"><b>${p.plotNumber}</b></td><td>${p.block}</td><td class="num">${num(p.area, 1)}</td><td>${p.width} × ${p.length}</td><td>${p.facing}</td><td>${esc(p.roadFacing)}</td><td>${p.corner ? '◆' : ''}</td><td class="num">${inr(p.pricePerSqFt)}</td><td class="num">${short(d.final)}</td>
   <td>${canEdit() ? `<select data-st="${p.id}" class="b-${p.status.split(' ')[0]}" style="width:auto;padding:2px 6px;border-radius:20px;font-weight:600;border:0">${E.STATUS_LIST.map((s) => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select>` : badge(p.status)}</td>
   <td>${esc(p.buyer?.name || '—')}</td><td class="num">${d.paid ? short(d.paid) : '—'}</td><td style="text-align:right"><button class="btn sm" data-view="${p.id}">3D</button> <button class="btn sm" data-edit="${p.id}">Edit</button> ${isAdmin() ? `<button class="btn sm" data-split="${p.id}">Split</button> <button class="btn sm danger" data-del="${p.id}">✕</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  const re = () => nav('plots');
  $('#pf-t', el).oninput = (e) => { PF.text = e.target.value; clearTimeout(plots.t); plots.t = setTimeout(() => { re(); const i = $('#pf-t'); i.focus(); i.setSelectionRange(99, 99); }, 250); };
  $('#pf-s', el).onchange = (e) => { PF.status = e.target.value; re(); }; $('#pf-f', el).onchange = (e) => { PF.facing = e.target.value; re(); }; $('#pf-b', el).onchange = (e) => { PF.block = e.target.value; re(); };
  $$('[data-sel]', el).forEach((c) => (c.onchange = () => (c.checked ? PF.sel.add(c.dataset.sel) : PF.sel.delete(c.dataset.sel))));
  $$('[data-plot],[data-view]', el).forEach((b) => (b.onclick = () => emit('openPlot', b.dataset.plot || b.dataset.view)));
  $$('[data-edit]', el).forEach((b) => (b.onclick = () => editPlotModal(b.dataset.edit))); $$('[data-split]', el).forEach((b) => (b.onclick = () => splitModal(b.dataset.split)));
  $$('[data-st]', el).forEach((s) => (s.onchange = () => { const id = s.dataset.st, t = s.value; s.value = plotById(id).status; statusFlow(id, t); }));
  $$('[data-del]', el).forEach((b) => (b.onclick = () => { const p = plotById(b.dataset.del); confirmBox('Delete plot', `Delete plot <b>${p.plotNumber}</b> permanently? This cannot be undone (use layout versions for safety).`, 'Delete', async () => { await api.del('/plots/' + p.id); S.plots = S.plots.filter((x) => x.id !== p.id); emit('layout'); nav('plots'); toast('Plot deleted'); }); }));
  $('#pl-merge', el).onclick = async () => { await mergeSelected([...PF.sel]); PF.sel.clear(); nav('plots'); };
  $('#pl-csv', el).onclick = () => exportRows('csv', 'Plots', invRows());
}
const invRows = () => [['Plot No', 'Block', 'Area (sq ft)', 'Size (ft)', 'Facing', 'Road', 'Corner', 'Rate', 'Final Price', 'Status', 'Buyer', 'Phone'], ...S.plots.map((p) => [p.plotNumber, p.block, p.area, `${p.width} x ${p.length}`, p.facing, p.roadFacing, p.corner ? 'Yes' : 'No', p.pricePerSqFt, derive(p).final, p.status, p.buyer?.name || '', p.buyer?.phone || ''])];

// ================================================================== PLANNER ====
const PL = { params: null, preview: null, v2: null, ai: '', notes: [], cmp: new Set() };
export const priceFor = (p, base = 1850) => { let r = base * (1 + (p.corner ? 0.06 : 0) + (p.facing === 'East' ? 0.03 : p.facing === 'North' ? 0.015 : 0) + (p.roadFacing === 'main' ? 0.04 : 0)); return Math.round(r / 10) * 10; };
export function geoImport(text, name) {
  let ring = null;
  if (/\.kml$/i.test(name) || text.trim().startsWith('<')) { const m = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(text); if (m) ring = m[1].trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((a) => a.length >= 2); }
  else if (/\.dxf$/i.test(name)) throw new Error('DXF import needs a CAD converter – please export as GeoJSON or KML.');
  else { const j = JSON.parse(text), find = (g) => !g ? null : g.type === 'FeatureCollection' ? find(g.features[0]) : g.type === 'Feature' ? find(g.geometry) : g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null; ring = find(j); }
  if (!ring || ring.length < 4) throw new Error('No polygon found in file');
  if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
  const lat0 = ring.reduce((a, c) => a + c[1], 0) / ring.length, lng0 = ring.reduce((a, c) => a + c[0], 0) / ring.length, kx = 111320 * Math.cos((lat0 * Math.PI) / 180) * 3.28084, ky = 110574 * 3.28084;
  let pts = ring.map((c) => ({ x: (c[0] - lng0) * kx, y: (c[1] - lat0) * ky })); const b = E.bbox(pts);
  return { boundary: pts.map((p) => ({ x: E.r1(p.x - b.minX), y: E.r1(p.y - b.minY) })), lat: +lat0.toFixed(6), lng: +lng0.toFixed(6) };
}
function planner(el) {
  const p = S.project, s = p.settings || {}; if (!PL.params || PL.pid !== p.id) { PL.params = { ...E.DEFAULTS, ...Object.fromEntries(Object.keys(E.DEFAULTS).filter((k) => k in s).map((k) => [k, s[k]])) }; PL.pid = p.id; PL.preview = null; }
  const P = PL.params, u = p.unit || 'sqft', area = E.polyArea(p.boundary), U = (k, l, step = 1, extra = '') => `<div><label class="f">${l}</label><input data-p="${k}" type="number" step="${step}" value="${P[k]}" ${extra}></div>`;
  const ro = !isAdmin() ? 'disabled' : '';
  el.innerHTML = `<div class="head"><div><h2>Land & Auto Plotting</h2><p>Define land → set planning parameters → generate roads & plots → preview → apply</p></div></div>
  <div class="grid" style="grid-template-columns:minmax(330px,.8fr) 1.6fr;align-items:start">
  <div class="grid">
   <div class="card"><h3>${icon('map', 15)} Land information</h3><div class="frm">
     <div><label class="f">Total area</label><input id="ld-area" type="number" step="any" value="${+E.fromSqft(area, u, p.customFactor).toFixed(3)}"></div>
     <div><label class="f">Unit</label><select id="ld-unit">${Object.entries(E.UNITS).map(([k, v]) => `<option value="${k}" ${u === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></div>
     <div class="full" id="ld-custom" style="display:${u === 'custom' ? 'block' : 'none'}"><label class="f">Custom conversion (1 unit = ? sq ft)</label><input id="ld-cf" type="number" step="any" value="${p.customFactor || 1}"></div>
     <div><label class="f">North direction (°)</label><input id="ld-north" type="number" value="${p.northDirection || 0}"></div><div><label class="f">Aspect ratio (L:W)</label><input id="ld-asp" type="number" step="0.1" value="1.6"></div>
     <div><label class="f">Latitude</label><input id="ld-lat" type="number" step="any" value="${p.location?.lat ?? ''}"></div><div><label class="f">Longitude</label><input id="ld-lng" type="number" step="any" value="${p.location?.lng ?? ''}"></div>
     <div class="full"><label class="f">Address</label><input id="ld-addr" value="${esc(p.location?.address || '')}"></div>
     ${['north', 'south', 'east', 'west'].map((d) => `<div><label class="f">${d} side</label><input data-sv="${d}" value="${esc(p.surroundings?.[d] || '')}" placeholder="School, Highway…"></div>`).join('')}
     <div class="full" style="display:flex;gap:14px;flex-wrap:wrap"><label><input type="checkbox" id="ld-wall" ${s.wall !== false ? 'checked' : ''} style="width:auto"> Boundary wall</label><label><input type="checkbox" id="ld-house" ${s.showHouses !== false ? 'checked' : ''} style="width:auto"> Show houses</label><label><input type="checkbox" id="ld-trees" ${s.trees !== false ? 'checked' : ''} style="width:auto"> Trees</label></div></div>
     <div class="sec">Boundary points (ft) — also draggable in 2D plan</div><div style="max-height:150px;overflow:auto"><table>${p.boundary.map((q, i) => `<tr><td class="muted">${i + 1}</td><td><input data-bx="${i}" type="number" step="any" value="${q.x}" style="padding:2px 6px"></td><td><input data-by="${i}" type="number" step="any" value="${q.y}" style="padding:2px 6px"></td><td><button class="btn sm ghost" data-bdel="${i}">✕</button></td></tr>`).join('')}</table></div>
     <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn gold" id="ld-save" ${isAdmin() ? '' : 'disabled'}>Save land</button><button class="btn fit" id="ld-rect" ${ro}>Rectangle from area</button><button class="btn fit" id="ld-addpt" ${ro}>+ Point</button><label class="btn fit" style="margin:0">${icon('down', 14)} Import GeoJSON / KML<input type="file" id="ld-file" accept=".json,.geojson,.kml,.dxf" hidden></label></div></div>
  </div>
  <div class="grid">
   <div class="card"><h3>${icon('magic', 15)} AI planning assistant <small>natural language → parameters → preview → confirm</small></h3>
     <textarea id="ai-t" rows="2" placeholder="इस जमीन में 50 प्लॉट काटो, हर प्लॉट लगभग 1000 square feet का हो और बीच में 30 feet की main road रखो।">${esc(PL.ai)}</textarea>
     <div class="row" style="margin-top:6px"><button class="btn pri fit" id="ai-go">${icon('magic', 14)} Interpret & preview</button><span class="muted" style="flex:2">${PL.notes.length ? '→ ' + PL.notes.map(esc).join(' · ') : 'Try: “Generate 60 plots with 20 ft internal roads and keep 10% area for parks.”'}</span></div></div>
   <div class="card"><h3>Planning parameters</h3><div class="grid g4" style="gap:8px">${U('requiredPlots', 'Required plots')}${U('plotArea', 'Preferred plot (sq ft)', 50)}${U('roadWidth', 'Internal road (ft)')}${U('mainRoadWidth', 'Main road (ft)')}${U('secondaryRoadWidth', 'Cross road (ft)')}${U('parkPct', 'Park / green %', 0.5)}${U('utilityPct', 'Parking & utility %', 0.5)}${U('clubPct', 'Club house %', 0.5)}${U('setback', 'Boundary setback (ft)', 0.5)}${U('blockSize', 'Plots per block')}
     <div><label class="f">Numbering</label><select data-p="numbering">${[['block', 'Block-wise (A-01)'], ['sequential', 'Sequential'], ['row', 'Row-wise'], ['custom', 'Custom prefix']].map(([v, l]) => `<option value="${v}" ${P.numbering === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
     <div><label class="f">Prefix / start</label><div class="row"><input data-p="prefix" value="${esc(P.prefix)}"><input data-p="startNumber" type="number" value="${P.startNumber}"></div></div>
     <div class="full" style="grid-column:1/-1"><label><input type="checkbox" data-pc="mixed" ${P.mixed ? 'checked' : ''} style="width:auto"> Mixed orientation (adds East/West facing plots)</label></div></div>
     <div class="row" style="margin-top:10px"><button class="btn gold fit" id="pl-gen">Generate layout preview</button><span class="muted">Plot size is auto-adjusted so the requested count fits the boundary.</span></div></div>
   <div id="pl-prev"></div></div></div>
  <div class="card" style="margin-top:12px"><h3>${icon('layers', 15)} Layout versions <small>previous layouts are never destroyed — every apply auto-saves the old one</small></h3><div id="pl-vers"></div></div>`;
  const val = (sel) => $(sel, el).value;
  const readParams = () => { $$('[data-p]', el).forEach((i) => (P[i.dataset.p] = i.type === 'number' ? +i.value : i.value)); $$('[data-pc]', el).forEach((i) => (P[i.dataset.pc] = i.checked)); };
  $('#ld-unit', el).onchange = (e) => { $('#ld-custom', el).style.display = e.target.value === 'custom' ? 'block' : 'none'; $('#ld-area', el).value = +E.fromSqft(area, e.target.value, +val('#ld-cf')).toFixed(3); };
  const readBoundary = () => p.boundary.map((_, i) => ({ x: +$(`[data-bx="${i}"]`, el).value, y: +$(`[data-by="${i}"]`, el).value }));
  const saveLand = async (extra = {}) => {
    const sv = {}; $$('[data-sv]', el).forEach((i) => (sv[i.dataset.sv] = i.value)); const boundary = extra.boundary || readBoundary();
    const patch = { boundary, totalArea: Math.round(E.polyArea(boundary)), unit: val('#ld-unit'), customFactor: +val('#ld-cf') || 1, northDirection: +val('#ld-north'), location: { ...p.location, lat: +val('#ld-lat') || null, lng: +val('#ld-lng') || null, address: val('#ld-addr') }, surroundings: sv,
      settings: { ...s, wall: $('#ld-wall', el).checked, showHouses: $('#ld-house', el).checked, trees: $('#ld-trees', el).checked }, ...extra };
    Object.assign(S.project, await api.patch('/projects/' + p.id, patch)); emit('land'); toast('Land saved · 3D model updated'); nav('planner');
  };
  $('#ld-save', el).onclick = () => saveLand();
  $('#ld-area', el).onchange = () => { const un = val('#ld-unit'), target = E.toSqft(+val('#ld-area'), un, +val('#ld-cf')); if (target > 0) saveLand({ boundary: E.scalePolyToArea(readBoundary(), target) }); };
  $('#ld-rect', el).onclick = () => saveLand({ boundary: E.rectBoundary(E.toSqft(+val('#ld-area'), val('#ld-unit'), +val('#ld-cf')), +val('#ld-asp') || 1.6) });
  $('#ld-addpt', el).onclick = () => { const b = readBoundary(), a = b[b.length - 1], c = b[0]; b.push({ x: E.r1((a.x + c.x) / 2 + 10), y: E.r1((a.y + c.y) / 2 + 10) }); saveLand({ boundary: b }); };
  $$('[data-bdel]', el).forEach((b) => (b.onclick = () => { const bd = readBoundary(); if (bd.length <= 3) return toast('A boundary needs at least 3 points', true); bd.splice(+b.dataset.bdel, 1); saveLand({ boundary: bd }); }));
  $('#ld-file', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const g = geoImport(await f.text(), f.name); $('#ld-lat', el).value = g.lat; $('#ld-lng', el).value = g.lng; await saveLand({ boundary: g.boundary }); toast(`Imported boundary · ${num(E.polyArea(g.boundary))} sq ft`); } catch (err) { toast(err.message, true); } };
  const generate = () => { readParams(); PL.preview = E.generateLayout(p.boundary, P); drawPreview(); };
  $('#pl-gen', el).onclick = generate;
  $('#ai-go', el).onclick = () => { PL.ai = val('#ai-t'); const r = E.parsePrompt(PL.ai); if (!r.notes.length) return toast('Could not find planning parameters in that sentence', true); Object.assign(P, r.params); PL.notes = r.notes; PL.preview = E.generateLayout(p.boundary, P); planner(el); drawPreview(); };
  function drawPreview() {
    const pv = PL.preview, box = $('#pl-prev', el); if (!pv) { box.innerHTML = ''; return; }
    const u2 = pv.stats, bd = Object.entries(pv.breakdown);
    box.innerHTML = `<div class="card"><h3>Preview <small>nothing is changed until you confirm</small></h3><div class="grid" style="grid-template-columns:1.5fr 1fr;align-items:start">
      <div style="position:relative;height:340px;border-radius:10px;overflow:hidden;border:1px solid var(--line)"><canvas id="pv-c" style="width:100%;height:100%;display:block"></canvas></div>
      <div><div class="row" style="align-items:center"><div class="score fit" style="--p:${pv.score}"><b>${pv.score}%</b></div><div><b>Optimization score</b><div class="muted">${pv.plots.length} plots · ${pv.roads.length} roads</div></div></div>
      <div style="margin-top:8px">${bd.map(([k, v]) => `<div style="display:flex;gap:8px;align-items:center;margin:3px 0"><span class="muted" style="width:120px">${k}</span><div class="bar" style="flex:1"><i style="width:${v * 100}%;background:${v > 0.8 ? '#22c55e' : v > 0.5 ? '#f59e0b' : '#ef4444'}"></i></div></div>`).join('')}</div></div></div>
      <ul style="margin:10px 0 0;padding-left:18px">${pv.summary.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${pv.warnings.map((w) => `<p style="color:#b45309;margin:6px 0 0">⚠ ${esc(w)}</p>`).join('')}
      <div style="margin-top:12px">${utilBar(utilization(u2))}</div>
      <div class="row" style="margin-top:12px"><button class="btn gold fit" id="pl-apply" ${isAdmin() ? '' : 'disabled'}>Confirm & apply layout</button><span class="muted">${isAdmin() ? 'Current layout (with all sales data) is saved as a version first.' : 'Only Admin can apply layouts.'}</span></div></div>`;
    const cv = $('#pv-c', box), v2 = createView2D(cv, { data: () => ({ boundary: p.boundary, plots: pv.plots, roads: pv.roads, amenities: pv.amenities, gates: pv.gates, project: p }), filterSet: () => null, selected: () => null });
    setTimeout(() => { v2.resize(); v2.fit(); }, 30);
    $('#pl-apply', box).onclick = () => {
      const sold = S.plots.filter((x) => ['Sold', 'Booked', 'Reserved'].includes(x.status)).length;
      confirmBox('Apply this layout?', `The ${S.plots.length} current plots${sold ? ` (including <b>${sold}</b> with sales activity)` : ''} are replaced by ${pv.plots.length} new plots. The old layout is saved automatically under <b>Layout versions</b> and can be restored any time.`, 'Apply layout', async () => {
        const base = P.basePrice || s.basePrice || 1850, docs = pv.plots.map((x) => { const { rect, ...r } = x, rate = priceFor(x, base), total = Math.round(x.area * rate); return { ...r, projectId: p.id, pricePerSqFt: rate, totalPrice: total, discount: 0, finalPrice: total, status: 'Available', owner: p.owner || '', buyer: null, sales: {}, payment: { paid: 0 }, documents: [], wall: false, house: null, notes: '' }; });
        const d = await api.post(`/projects/${p.id}/layout`, { plots: docs, roads: pv.roads.map((r) => ({ ...r, projectId: p.id })), amenities: pv.amenities.map((a) => ({ ...a, projectId: p.id })), layout: { gates: pv.gates, score: pv.score, breakdown: pv.breakdown, stats: pv.stats, summary: pv.summary, generatedAt: new Date().toISOString() }, backupName: `Layout before ${new Date().toLocaleString('en-IN')}` });
        Object.assign(S, { plots: d.plots, roads: d.roads, amenities: d.amenities, layouts: d.layouts, project: { ...d.project, settings: { ...d.project.settings, ...P } } }); await api.patch('/projects/' + p.id, { settings: S.project.settings }); S.sel = null; PL.preview = null; emit('layout'); toast(`Layout applied: ${docs.length} plots`); nav('workspace'); });
    };
  }
  drawPreview();
  // versions
  const vb = $('#pl-vers', el), ls = [...S.layouts].reverse();
  vb.innerHTML = `<div class="row" style="margin-bottom:8px"><button class="btn sm fit" id="v-save" ${isAdmin() ? '' : 'disabled'}>Save current layout as version…</button><span class="muted">Tick two versions (or one + current) to compare.</span></div>
   <table><thead><tr><th></th><th>Name</th><th>Saved</th><th>By</th><th class="num">Plots</th><th class="num">Sold</th><th class="num">Score</th><th></th></tr></thead><tbody>
   <tr><td><input type="checkbox" data-cmp="current" ${PL.cmp.has('current') ? 'checked' : ''} style="width:auto"></td><td><b>Current (live)</b></td><td>—</td><td>—</td><td class="num">${S.plots.length}</td><td class="num">${S.plots.filter((x) => x.status === 'Sold').length}</td><td class="num">${p.layout?.score ?? '—'}</td><td></td></tr>
   ${ls.map((v) => `<tr><td><input type="checkbox" data-cmp="${v.id}" ${PL.cmp.has(v.id) ? 'checked' : ''} style="width:auto"></td><td>${esc(v.name)}</td><td>${new Date(v.createdAt).toLocaleString('en-IN')}</td><td>${esc(v.createdBy)}</td><td class="num">${v.plotCount}</td><td class="num">${v.sold}</td><td class="num">${v.score ?? '—'}</td><td style="text-align:right"><button class="btn sm" data-restore="${v.id}" ${isAdmin() ? '' : 'disabled'}>Restore</button></td></tr>`).join('')}</tbody></table><div id="v-cmp"></div>`;
  $('#v-save', vb).onclick = () => modal({ title: 'Save layout version', fields: [{ name: 'name', label: 'Version name', value: 'Master Plan V' + (S.layouts.length + 1), full: true }], onOk: async (v) => { await api.post(`/projects/${p.id}/save-version`, { name: v.name }); S.layouts = (await api.get('/bootstrap?projectId=' + p.id)).layouts; toast('Version saved'); nav('planner'); } });
  $$('[data-restore]', vb).forEach((b) => (b.onclick = () => confirmBox('Restore version', 'The live layout is auto-saved as a new version, then this version becomes live.', 'Restore', async () => { const d = await api.post(`/layouts/${b.dataset.restore}/restore`); Object.assign(S, { plots: d.plots, roads: d.roads, amenities: d.amenities, layouts: d.layouts, project: d.project }); emit('layout'); toast('Layout restored'); nav('planner'); })));
  $$('[data-cmp]', vb).forEach((c) => (c.onchange = () => { c.checked ? PL.cmp.add(c.dataset.cmp) : PL.cmp.delete(c.dataset.cmp); cmp(); }));
  function cmp() {
    const ids = [...PL.cmp].slice(-2), box = $('#v-cmp', vb); if (ids.length < 2) { box.innerHTML = ''; return; }
    const get = (id) => { if (id === 'current') return { name: 'Current (live)', n: S.plots.length, avg: S.plots.reduce((a, x) => a + x.area, 0) / (S.plots.length || 1), score: p.layout?.score, roads: p.layout?.stats?.roads, plots: S.plots.reduce((a, x) => a + x.area, 0), total: p.totalArea }; const v = S.layouts.find((x) => x.id === id); return { name: v.name, n: v.plotCount, avg: (v.stats?.plots || 0) / (v.plotCount || 1), score: v.score, roads: v.stats?.roads, plots: v.stats?.plots, total: v.stats?.total }; };
    const a = get(ids[0]), b = get(ids[1]), row = (l, f, hi = 1) => { const x = f(a), y = f(b); return `<tr><td>${l}</td><td class="num ${x * hi > y * hi ? 'better' : ''}">${num(x, 1)}</td><td class="num ${y * hi > x * hi ? 'better' : ''}">${num(y, 1)}</td></tr>`; };
    box.innerHTML = `<table class="compare" style="max-width:520px;margin-top:10px"><thead><tr><th>Compare</th><th class="num">${esc(a.name)}</th><th class="num">${esc(b.name)}</th></tr></thead><tbody>${row('Plots', (z) => z.n)}${row('Avg plot (sq ft)', (z) => z.avg)}${row('Score %', (z) => z.score || 0)}${row('Plot area %', (z) => ((z.plots || 0) / (z.total || 1)) * 100)}${row('Road area %', (z) => ((z.roads || 0) / (z.total || 1)) * 100, -1)}</tbody></table>`;
  } cmp();
}

// ======================================================================== CRM ====
const LEAD_ST = ['New', 'Contacted', 'Site Visit', 'Negotiation', 'Booked', 'Converted', 'Lost'], SRC = ['Website', 'Walk-in', 'Referral', 'Facebook Ad', 'Google Ads', 'Instagram', 'Hoarding', 'Public Link'];
function leadModal(l) {
  const isNew = !l, d = l || { name: '', phone: '', email: '', interestedPlot: '', budget: 1500000, status: 'New', source: 'Website', followUp: today(), notes: '' };
  const avail = S.plots.filter((p) => p.status === 'Available' || p.id === d.interestedPlot).sort((a, b) => a.plotNumber.localeCompare(b.plotNumber, undefined, { numeric: true }));
  modal({ title: isNew ? 'New lead' : 'Lead · ' + d.name, fields: [{ name: 'name', label: 'Name', value: d.name, req: true }, { name: 'phone', label: 'Phone', value: d.phone, req: true }, { name: 'email', label: 'Email', value: d.email },
    { name: 'budget', label: 'Budget (₹)', type: 'number', value: d.budget }, { name: 'interestedPlot', label: 'Interested plot', type: 'select', options: [['', '— none —'], ...avail.map((p) => [p.id, `${p.plotNumber} · ${num(p.area)} sq ft · ${short(derive(p).final)}`])], value: d.interestedPlot },
    { name: 'status', label: 'Status', type: 'select', options: LEAD_ST, value: d.status }, { name: 'source', label: 'Source', type: 'select', options: SRC, value: d.source }, { name: 'followUp', label: 'Follow-up date', type: 'date', value: d.followUp }, { name: 'notes', label: 'Notes', type: 'textarea', value: d.notes, full: true }],
    extra: `${!isNew && d.interestedPlot ? '<button type="button" class="btn" id="lm-view">View plot in 3D</button><button type="button" class="btn" id="lm-res">Reserve plot</button>' : ''}${!isNew && isAdmin() ? '<button type="button" class="btn danger" id="lm-del">Delete</button>' : ''}`,
    onOk: async (v) => { const doc = { ...v, budget: +v.budget, projectId: S.project.id }; if (isNew) S.leads.push(await api.post('/leads', doc)); else Object.assign(l, await api.patch('/leads/' + l.id, doc)); toast('Lead saved'); nav('crm'); } });
  const m = $('#modal'); const q = (s) => $(s, m);
  if (q('#lm-view')) q('#lm-view').onclick = () => { m.className = ''; emit('openPlot', d.interestedPlot); }; if (q('#lm-res')) q('#lm-res').onclick = () => { m.className = ''; statusFlow(d.interestedPlot, 'Reserved'); };
  if (q('#lm-del')) q('#lm-del').onclick = async () => { await api.del('/leads/' + l.id); S.leads = S.leads.filter((x) => x.id !== l.id); m.className = ''; nav('crm'); toast('Lead deleted'); };
}
function crm(el) {
  const colr = { New: '#3b82f6', Contacted: '#06b6d4', 'Site Visit': '#8b5cf6', Negotiation: '#f59e0b', Booked: '#22c55e', Converted: '#16a34a', Lost: '#94a3b8' };
  el.innerHTML = `<div class="head"><div><h2>Sales CRM</h2><p>${S.leads.length} leads · drag cards between columns to update status</p></div><span class="spacer"></span><button class="btn gold" id="ld-new" ${canEdit() ? '' : 'disabled'}>${icon('plus', 15)} New lead</button></div>
  <div class="kan">${LEAD_ST.map((st) => { const ls = S.leads.filter((l) => l.status === st); return `<div class="col" data-col="${st}"><h4><span style="color:${colr[st]}">● ${st}</span><span class="muted">${ls.length}</span></h4>${ls.map((l) => { const p = plotById(l.interestedPlot); return `<div class="lead" draggable="true" data-lead="${l.id}"><b>${esc(l.name)}</b><small>${esc(l.phone)} · ${esc(l.source)}</small><div style="margin-top:5px;display:flex;justify-content:space-between;align-items:center">${p ? `<span class="badge b-${p.status.split(' ')[0]}">${p.plotNumber}</span>` : '<span class="muted">No plot</span>'}<b>${short(l.budget)}</b></div><small>Follow-up ${fdate(l.followUp)}</small></div>`; }).join('')}</div>`; }).join('')}</div>`;
  $('#ld-new', el).onclick = () => leadModal(null);
  $$('[data-lead]', el).forEach((c) => { c.ondragstart = (e) => e.dataTransfer.setData('text/plain', c.dataset.lead); c.onclick = () => leadModal(S.leads.find((l) => l.id === c.dataset.lead)); });
  $$('[data-col]', el).forEach((c) => { c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
    c.ondrop = async (e) => { e.preventDefault(); const l = S.leads.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (!l || !canEdit()) return; l.status = c.dataset.col; await api.patch('/leads/' + l.id, { status: l.status }); nav('crm'); }; });
}

// ====================================================================== VISITS ====
function visitModal(v) {
  const isNew = !v, d = v || { customer: '', plotId: '', date: today(), time: '11:00', salesPerson: S.user.name, status: 'Scheduled', notes: '' };
  modal({ title: isNew ? 'Schedule site visit' : 'Edit site visit', fields: [{ name: 'customer', label: 'Customer', value: d.customer, req: true }, { name: 'plotId', label: 'Plot', type: 'select', options: [['', '— any —'], ...S.plots.map((p) => [p.id, `${p.plotNumber} (${p.status})`])], value: d.plotId },
    { name: 'date', label: 'Date', type: 'date', value: d.date }, { name: 'time', label: 'Time', type: 'time', value: d.time }, { name: 'salesPerson', label: 'Sales person', type: 'select', options: S.users.filter((u) => u.role !== 'Viewer').map((u) => u.name), value: d.salesPerson },
    { name: 'status', label: 'Visit status', type: 'select', options: ['Scheduled', 'Completed', 'Cancelled', 'No-show'], value: d.status }, { name: 'notes', label: 'Notes', type: 'textarea', value: d.notes, full: true }],
    onOk: async (x) => { const doc = { ...x, projectId: S.project.id }; if (isNew) S.visits.push(await api.post('/visits', doc)); else Object.assign(v, await api.patch('/visits/' + v.id, doc)); toast('Visit saved'); nav('visits'); } });
}
function visits(el) {
  const list = [...S.visits].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  el.innerHTML = `<div class="head"><div><h2>Site Visits</h2><p>${list.filter((v) => v.status === 'Scheduled').length} upcoming</p></div><span class="spacer"></span><button class="btn gold" id="v-new" ${canEdit() ? '' : 'disabled'}>${icon('plus', 15)} Schedule visit</button></div>
  <div class="tw"><table><thead><tr><th>Customer</th><th>Plot</th><th>Date</th><th>Time</th><th>Sales person</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>${list.map((v) => { const p = plotById(v.plotId); return `<tr><td><b>${esc(v.customer)}</b></td><td>${p ? `<a href="#" data-plot="${p.id}">${p.plotNumber}</a>` : '—'}</td><td>${fdate(v.date)}</td><td>${v.time}</td><td>${esc(v.salesPerson)}</td><td><span class="badge" style="${v.status === 'Completed' ? 'background:#dcfce7;color:#15803d' : v.status === 'Scheduled' ? 'background:#dbeafe;color:#1d4ed8' : ''}">${v.status}</span></td><td class="muted">${esc(v.notes)}</td><td style="text-align:right"><button class="btn sm" data-ve="${v.id}">Edit</button> ${isAdmin() ? `<button class="btn sm danger" data-vd="${v.id}">✕</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan=8 class="empty">No visits yet</td></tr>'}</tbody></table></div>`;
  $('#v-new', el).onclick = () => visitModal(null); $$('[data-ve]', el).forEach((b) => (b.onclick = () => visitModal(S.visits.find((v) => v.id === b.dataset.ve))));
  $$('[data-vd]', el).forEach((b) => (b.onclick = async () => { await api.del('/visits/' + b.dataset.vd); S.visits = S.visits.filter((v) => v.id !== b.dataset.vd); nav('visits'); }));
  $$('[data-plot]', el).forEach((a) => (a.onclick = (e) => { e.preventDefault(); emit('openPlot', a.dataset.plot); }));
}

// ===================================================================== REPORTS ====
let RTAB = 'inventory';
function reports(el) {
  const st = stats(), u = utilization(S.project.layout?.stats || { total: S.project.totalArea, roads: 0, park: 0, club: 0, utility: 0 }, S.plots);
  const sales = [['Plot No', 'Status', 'Buyer', 'Phone', 'Booking date', 'Sale date', 'Sales person', 'Final price', 'Paid', 'Remaining'], ...S.plots.filter((p) => ['Sold', 'Booked', 'Reserved'].includes(p.status)).map((p) => { const d = derive(p); return [p.plotNumber, p.status, p.buyer?.name, p.buyer?.phone, p.sales?.bookingDate || '', p.sales?.saleDate || '', p.sales?.salesPerson || '', d.final, d.paid, d.remaining]; })];
  const summary = [['Metric', 'Value'], ['Total plots', st.total], ['Sold', st.counts.Sold], ['Booked', st.counts.Booked], ['Reserved', st.counts.Reserved], ['Available', st.counts.Available], ['Revenue (Sold + Booked)', inr(st.sales)], ['Collected', inr(st.collected)], ['Outstanding', inr(st.outstanding)]];
  const util = [['Component', 'Area (sq ft)', '% of land'], ...UT.map(([k, l]) => [l, Math.round(u[k]), ((u[k] / u.total) * 100).toFixed(1) + '%']), ['Total land', Math.round(u.total), '100%']];
  const T = { inventory: ['Plot Inventory', invRows()], sales: ['Sales Report', [...summary, [], ...sales]], util: ['Land Utilization', util] }, [title, rows] = T[RTAB];
  const tbl = (rows) => `<div class="tw"><table><thead><tr>${rows[0].map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  el.innerHTML = `<div class="head"><div><h2>Reports</h2><p>Professional exports for owners, banks and partners</p></div><span class="spacer"></span><div class="pillgroup">${[['inventory', 'Plot Inventory'], ['sales', 'Sales'], ['util', 'Land Utilization']].map(([k, l]) => `<button data-t="${k}" class="${RTAB === k ? 'on' : ''}">${l}</button>`).join('')}</div>
   <button class="btn" data-x="csv">${icon('down', 15)} CSV</button><button class="btn" data-x="xls">Excel</button><button class="btn pri" data-x="pdf">PDF</button></div>
   ${RTAB === 'util' ? `<div class="card" style="margin-bottom:12px">${utilBar(u)}</div>` : ''}${RTAB === 'sales' ? `<div class="grid g4" style="margin-bottom:12px">${kpi('Revenue', short(st.sales), '', '#8b5cf6')}${kpi('Collected', short(st.collected), '', '#22c55e')}${kpi('Outstanding', short(st.outstanding), '', '#ef4444')}${kpi('Sold / Booked', `${st.counts.Sold} / ${st.counts.Booked}`, '', '#3b82f6')}</div>` : ''}${tbl(rows.filter((r) => r.length))}`;
  $$('[data-t]', el).forEach((b) => (b.onclick = () => { RTAB = b.dataset.t; nav('reports'); })); $$('[data-x]', el).forEach((b) => (b.onclick = () => exportRows(b.dataset.x, title, rows.filter((r) => r.length))));
}

// ======================================================================= ADMIN ====
let ATAB = 'projects';
function admin(el) {
  el.innerHTML = `<div class="head"><div><h2>Admin</h2><p>Projects, users & roles (RBAC), audit trail</p></div><span class="spacer"></span><div class="pillgroup">${[['projects', 'Projects'], ['users', 'Users & Roles'], ['audit', 'Audit log']].map(([k, l]) => `<button data-t="${k}" class="${ATAB === k ? 'on' : ''}">${l}</button>`).join('')}</div></div><div id="ad-b"></div>`;
  $$('[data-t]', el).forEach((b) => (b.onclick = () => { ATAB = b.dataset.t; nav('admin'); }));
  const box = $('#ad-b', el);
  if (!isAdmin() && ATAB !== 'audit') { box.innerHTML = '<div class="card empty">Admin access required for this section. Switch the user (top right) to “Admin” to try it.</div>'; return; }
  if (ATAB === 'projects') {
    api.get('/projects').then((all) => {
      box.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn gold fit" id="np">${icon('plus', 15)} Create project</button></div><div class="tw"><table><thead><tr><th>Project</th><th>Location</th><th class="num">Area (sq ft)</th><th>Status</th><th>Public link</th><th></th></tr></thead><tbody>${all.map((p) => `<tr><td><b>${esc(p.name)}</b>${p.id === S.project.id ? ' <span class="badge">current</span>' : ''}</td><td class="muted">${esc(p.location?.address || '')}</td><td class="num">${num(p.totalArea)}</td><td>${p.status}</td><td><a href="/project/${p.slug}" target="_blank">/project/${p.slug}</a></td><td style="text-align:right;white-space:nowrap"><button class="btn sm" data-open="${p.id}">Open</button> <button class="btn sm" data-edit="${p.id}">Edit</button> <button class="btn sm" data-dup="${p.id}">Duplicate</button> <button class="btn sm" data-arc="${p.id}">${p.status === 'archived' ? 'Restore' : 'Archive'}</button> <button class="btn sm danger" data-del="${p.id}">Delete</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card" style="margin-top:12px"><h3>Danger zone</h3><button class="btn danger" id="reset">Reset all data to demo project</button></div>`;
      $('#np', box).onclick = () => modal({ title: 'Create project', fields: [{ name: 'name', label: 'Project name', value: 'Sharma Nagar Phase 1', full: true, req: true }, { name: 'area', label: 'Total land area', type: 'number', value: 50000, step: 'any' }, { name: 'unit', label: 'Unit', type: 'select', options: Object.entries(E.UNITS).map(([k, v]) => [k, v.label]) }, { name: 'aspect', label: 'Shape (length : width)', type: 'number', value: 1.5, step: '0.1' }, { name: 'address', label: 'Location / address', full: true }], ok: 'Create',
        onOk: async (v) => { const sq = E.toSqft(+v.area, v.unit); const b = E.rectBoundary(sq, +v.aspect || 1.5); const doc = { name: v.name, unit: v.unit, customFactor: 1, owner: S.user.name, location: { address: v.address, lat: null, lng: null }, totalArea: Math.round(sq), boundary: b, northDirection: 0, surroundings: { north: 'Main Road', south: 'Residential Area', east: 'Open Land', west: 'Market' }, settings: { ...E.DEFAULTS, wall: true, showHouses: true, basePrice: 1850, trees: true }, layout: null }; const np = await api.post('/projects', doc); await loadProject(np.id); emit('layout'); S.page = 'planner'; nav('planner'); toast('Project created – generate its layout next'); } });
      $$('[data-open]', box).forEach((b) => (b.onclick = async () => { await loadProject(b.dataset.open); emit('layout'); nav('workspace'); toast('Opened ' + S.project.name); }));
      $$('[data-edit]', box).forEach((b) => (b.onclick = () => { const p = all.find((x) => x.id === b.dataset.edit); modal({ title: 'Edit project', fields: [{ name: 'name', label: 'Name', value: p.name, full: true }, { name: 'address', label: 'Address', value: p.location?.address, full: true }, { name: 'owner', label: 'Owner', value: p.owner, full: true }], onOk: async (v) => { await api.patch('/projects/' + p.id, { name: v.name, owner: v.owner, location: { ...p.location, address: v.address } }); await loadProject(S.project.id); emit('layout'); nav('admin'); } }); }));
      $$('[data-dup]', box).forEach((b) => (b.onclick = async () => { await api.post(`/projects/${b.dataset.dup}/duplicate`); await loadProject(S.project.id); toast('Project duplicated'); nav('admin'); }));
      $$('[data-arc]', box).forEach((b) => (b.onclick = async () => { const p = all.find((x) => x.id === b.dataset.arc); await api.patch('/projects/' + p.id, { status: p.status === 'archived' ? 'active' : 'archived' }); await loadProject(S.project.id); nav('admin'); }));
      $$('[data-del]', box).forEach((b) => (b.onclick = () => { const p = all.find((x) => x.id === b.dataset.del); confirmBox('Delete project', `Delete <b>${esc(p.name)}</b> with all plots, leads and payments? Consider archiving instead.`, 'Delete forever', async () => { await api.del('/projects/' + p.id); await loadProject(p.id === S.project.id ? null : S.project.id); emit('layout'); nav('admin'); }); }));
      $('#reset', box).onclick = () => confirmBox('Reset demo data', 'All changes are lost and the demo project is recreated.', 'Reset', async () => { const d = await api.post('/reset-demo'); localStorage.removeItem('pid'); await loadProject(); emit('layout'); nav('workspace'); toast('Demo data restored'); });
    });
  } else if (ATAB === 'users') {
    box.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn gold fit" id="nu">${icon('plus', 15)} Add user</button></div><div class="tw"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>${S.users.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td><td><span class="badge">${u.role}</span></td><td style="text-align:right"><button class="btn sm" data-ue="${u.id}">Edit</button> ${u.id !== S.user.id ? `<button class="btn sm danger" data-ud="${u.id}">✕</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="card" style="margin-top:12px"><h3>Role permissions</h3><table><thead><tr><th>Role</th><th>Plots / sales</th><th>Layouts, projects, users</th><th>Delete</th></tr></thead><tbody><tr><td>Super Admin / Admin</td><td>Full</td><td>Yes</td><td>Yes</td></tr><tr><td>Sales Manager</td><td>Full</td><td>No</td><td>Leads, visits</td></tr><tr><td>Sales Executive</td><td>Status, booking, payments, leads</td><td>No</td><td>No</td></tr><tr><td>Viewer</td><td>Read-only</td><td>No</td><td>No</td></tr></tbody></table><p class="muted">Roles are enforced on the server for every write request.</p></div>`;
    const um = (u) => modal({ title: u ? 'Edit user' : 'Add user', fields: [{ name: 'name', label: 'Name', value: u?.name, full: true, req: true }, { name: 'email', label: 'Email', value: u?.email, full: true }, { name: 'role', label: 'Role', type: 'select', options: ROLES, value: u?.role || 'Viewer' }], onOk: async (v) => { if (u) Object.assign(u, await api.patch('/users/' + u.id, v)); else S.users.push(await api.post('/users', v)); emit('users'); nav('admin'); } });
    $('#nu', box).onclick = () => um(null); $$('[data-ue]', box).forEach((b) => (b.onclick = () => um(S.users.find((u) => u.id === b.dataset.ue))));
    $$('[data-ud]', box).forEach((b) => (b.onclick = async () => { await api.del('/users/' + b.dataset.ud); S.users = S.users.filter((u) => u.id !== b.dataset.ud); emit('users'); nav('admin'); }));
  } else {
    api.get('/bootstrap?projectId=' + S.project.id).then((d) => { box.innerHTML = `<div class="tw"><table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Item</th><th>Changes</th></tr></thead><tbody>${d.audit.map((a) => `<tr><td>${new Date(a.at).toLocaleString('en-IN')}</td><td>${esc(a.user)} <small class="muted">${esc(a.role)}</small></td><td>${esc(a.action)}</td><td>${esc(a.label || '')}</td><td>${(a.changes || []).map((c) => `<span class="muted">${esc(c.field)}:</span> ${esc(c.old ?? '—')} → <b>${esc(c.new ?? '—')}</b>`).join('<br>')}</td></tr>`).join('')}</tbody></table></div>`; });
  }
}

export const pages = { dashboard, plots, planner, crm, visits, reports, admin };
