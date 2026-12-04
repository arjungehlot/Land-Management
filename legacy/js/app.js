// Application shell: layout, 3D/2D workspace, plot panel, navigation, public share view.
import * as E from './engine.js';
import { createView2D } from './view2d.js';
import { pages } from './pages.js';
import { lands } from './lands.js';
import { drawMini, surroundings, plotHistory, plotMetrics, printPlot } from './plotdetail.js';
import { S, $, $$, esc, inr, short, num, fdate, badge, icon, api, on, emit, toast, modal, canEdit, isAdmin, derive, stats, filterSet, plotById, savePlot, statusFlow, editPlotModal, splitModal, resizeModal, mergeSelected, deleteModal, addPlotModal, renumberModal, setPlotRect, rectProblem, undoRedo, addFeature, delFeature, addPayment, delPayment, loadProject, req } from './core.js';

const SHOW_3D = false; // set to true to bring the 3D view back
let v3 = null, v2 = null, mode = SHOW_3D ? '3d' : '2d', has3d = SHOW_3D;
const PAGES = [['dashboard', 'Dashboard', 'chart'], ['lands', 'Lands', 'layers'], ['planner', 'Land & Planner', 'map'], ['workspace', '3D Workspace', 'cube'], ['plots', 'Plots', 'grid'], ['crm', 'Sales CRM', 'users'], ['visits', 'Site Visits', 'cal'], ['reports', 'Reports', 'file'], ['admin', 'Admin', 'shield']];

// ================================================================ SHELL ====
function shell() {
  $('#app').innerHTML = `
  <header class="top"><button class="btn ghost sm" id="menu">${icon('menu')}</button><div class="brand"><div class="logo">${icon('cube', 17)}</div><b>Plotscape 3D</b></div>
   <div class="psel">${icon('home', 15)}<select id="psel"></select></div>
   <div class="search">${icon('search', 15)}<input id="gs" placeholder="Search plots — e.g. “available east facing 900-1200 sq ft under 20 lakh” or A-24"></div>
   <span class="spacer"></span><button class="btn sm" id="share">${icon('share', 14)} Public link</button>
   <div class="user"><div class="avatar" id="av"></div><select id="usel"></select></div></header>
  <nav class="side"><div class="navsec">Workspace</div>${PAGES.map(([k, l, i]) => `<button class="nav" data-go="${k}">${icon(i)}<span>${l}</span><em class="cnt" id="cnt-${k}" style="display:none"></em></button>`).join('')}<div class="collapse"><button class="nav" id="col">${icon('chev', 15)}<span>Collapse</span></button></div></nav>
  <main>
   <section class="page" id="pg-workspace"><div class="stage" id="stage">
     <div id="v3"></div><canvas id="v2c"></canvas>
     <div class="nowebgl" id="nogl"><div><h3 class="serif" style="font-size:20px">3D engine could not load</h3><p class="muted" style="max-width:420px">Three.js is downloaded from a CDN. Connect to the internet once (or run <code>npm i three</code> inside this folder for fully offline use) and reload. The 2D plan works meanwhile.</p></div></div>
     <div class="vtools glass" id="tools">
       ${[['select', 'cursor', 'Select (S)'], ['boundary', 'edit', 'Edit land boundary (2D)'], ['measure', 'ruler', 'Measure distance'], ['design', 'layers', 'Edit layout – merge / split / resize / move plots'], ['addplot', 'plus', 'Draw a new plot (drag on free land)'], ['tree', 'tree', 'Add tree (click land in 3D)'], ['building', 'home', 'Add building (click land in 3D)'], ['delete', 'trash', 'Delete tree / building']].filter((t) => SHOW_3D || !['tree', 'building', 'delete'].includes(t[0])).map(([k, i, t]) => `<button data-tool="${k}" data-tip="${t}" class="${k === 'select' ? 'on' : ''}">${icon(i)}</button>`).join('')}<hr>
       <button id="b-undo" data-tip="Undo (Ctrl+Z)">${icon('undo')}</button><button id="b-redo" data-tip="Redo">${icon('redo')}</button><hr>
       <button id="t-wall" data-tip="Boundary wall on/off" class="on">${icon('wall')}</button><button id="t-house" data-tip="Houses on/off" class="on">${icon('home', 16)}</button><button id="t-lbl" data-tip="Plot labels on/off" class="on">${icon('label')}</button></div>
     <div class="vbar glass">
       <button data-m="2d" class="on">2D Plan</button>${SHOW_3D ? `<button data-m="3d">3D View</button>` : ''}<span class="sep"></span>
       ${SHOW_3D ? `<button id="b-sat" data-tip="Satellite look">${icon('sat', 15)}</button><button data-v="top" data-tip="Top view">${icon('top', 15)}</button><button data-v="front" data-tip="Front view">F</button><button data-v="side" data-tip="Side view">S</button><button data-v="street" data-tip="Street view">${icon('map', 15)}</button><span class="sep"></span>
       <button id="b-walk" data-tip="First-person walkthrough">${icon('walk', 15)} Walk</button><button id="b-pres" data-tip="Cinematic presentation">${icon('play', 14)} Present</button><span class="sep"></span>` : ''}
       <button data-v="iso" data-tip="Reset camera">${icon('reset', 15)}</button><button id="b-full" data-tip="Fullscreen">${icon('full', 15)}</button></div>
     <div class="dbar glass" id="dbar"></div><div class="filters glass" id="filters"></div><div class="hud glass" id="hud"></div><div class="legend glass" id="legend"></div>
     <aside class="plotpanel" id="pp"></aside>
     <div class="pres-ui"><h1 id="pr-t"></h1><p id="pr-s"></p><button class="btn" id="pr-x">Exit presentation (Esc)</button></div></div></section>
   ${['lands', 'planner', 'plots', 'dashboard', 'crm', 'visits', 'reports', 'admin'].map((k) => `<section class="page" id="pg-${k}"></section>`).join('')}
  </main>`;
  const tip = document.createElement('div'); tip.className = 'tip'; tip.id = 'tip'; document.body.appendChild(tip);
}
function fillHeader() {
  $('#psel').innerHTML = S.projects.filter((p) => p.status !== 'archived' || p.id === S.project?.id).map((p) => `<option value="${p.id}" ${p.id === S.project?.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  $('#usel').innerHTML = S.users.map((u) => `<option value="${u.id}" ${u.id === S.user.id ? 'selected' : ''}>${esc(u.name)} · ${u.role}</option>`).join(''); $('#av').textContent = S.user.name.split(' ').map((x) => x[0]).slice(0, 2).join('');
  const n = S.plots.filter((p) => p.status === 'Available').length; const c = $('#cnt-plots'); c.style.display = 'inline'; c.textContent = S.plots.length; const l = $('#cnt-crm'); l.style.display = 'inline'; l.textContent = S.leads.filter((x) => !['Converted', 'Lost'].includes(x.status)).length;
}
pages.lands = (el) => lands(el, (x) => go(x));
function go(p) {
  S.page = p; $$('main .page').forEach((e) => e.classList.toggle('on', e.id === 'pg-' + p)); $$('.nav[data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === p));
  if (p !== 'workspace') pages[p]($('#pg-' + p)); else { v3?.resize(); v2?.resize(); }
  v3?.setActive(p === 'workspace' && mode === '3d');
}

// ============================================================== WORKSPACE ====
const gates = () => S.project.layout?.gates || [];
const sceneData = () => ({ project: S.project, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: gates() });
const hud = (t) => { const h = $('#hud'); h.style.display = t ? 'block' : 'none'; h.innerHTML = t || ''; };
function showTip(p, e) {
  const t = $('#tip'); if (!p || !e) { t.style.display = 'none'; return; }
  t.style.display = 'block'; t.style.left = Math.min(innerWidth - 220, e.clientX + 14) + 'px'; t.style.top = e.clientY + 14 + 'px';
  t.innerHTML = `<b>${esc(p.plotNumber)}</b> · ${num(p.area, 1)} sq ft<br>${p.width} × ${p.length} ft · ${p.facing} facing<br>${esc(p.status)}${S.user ? ' · ' + short(derive(p).final) : ''}`;
}
function selectPlot(id) { S.sel = id || null; v3?.select(S.sel); v2?.draw(); renderPanel(); }
function applyFilters() {
  const fs = filterSet(); v3?.setFilter(fs); v2?.draw(); const c = $('#f-count'); if (c) c.textContent = fs ? `${fs.size} match` : `${S.plots.length} plots`; renderLegend();
}
function renderFilters() {
  const f = S.filter, blocks = [...new Set(S.plots.map((p) => p.block))].sort();
  $('#filters').innerHTML = `<select id="f-status"><option value="">Status</option>${E.STATUS_LIST.map((s) => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
  <select id="f-facing"><option value="">Facing</option>${['North', 'South', 'East', 'West'].map((s) => `<option ${f.facing === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
  <select id="f-block"><option value="">Block</option>${blocks.map((s) => `<option ${f.block === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
  <input id="f-min" type="number" placeholder="min ft²" value="${f.minArea || ''}"><input id="f-max" type="number" placeholder="max ft²" value="${f.maxArea || ''}"><input id="f-price" type="number" placeholder="≤ ₹ lakh" value="${f.maxPrice ? f.maxPrice / 1e5 : ''}">
  <label style="display:flex;gap:4px;align-items:center;font-weight:600"><input id="f-corner" type="checkbox" style="width:auto" ${f.corner ? 'checked' : ''}>Corner</label><button class="btn sm ghost" id="f-clear">Clear</button><b id="f-count" class="muted" style="margin-left:4px"></b>`;
  const rd = () => { S.filter = { status: $('#f-status').value, facing: $('#f-facing').value, block: $('#f-block').value, minArea: +$('#f-min').value || '', maxArea: +$('#f-max').value || '', maxPrice: ($('#f-price').value || 0) * 1e5 || '', corner: $('#f-corner').checked, text: S.filter.text || '' }; applyFilters(); };
  $$('#filters select,#filters input').forEach((i) => (i.onchange = rd)); $('#f-clear').onclick = () => { S.filter = {}; renderFilters(); applyFilters(); };
  applyFilters();
}
function renderLegend() {
  const st = stats(); $('#legend').innerHTML = E.STATUS_LIST.map((s) => `<button data-leg="${s}" class="${S.filter.status && S.filter.status !== s ? 'off' : ''}"><i style="background:${E.STATUS[s].c}"></i>${s}<b>${st.counts[s]}</b></button>`).join('') + `<span class="muted" style="padding:0 6px">|</span><span class="muted" style="padding-right:6px">${num(st.land)} sq ft</span>`;
  $$('#legend [data-leg]').forEach((b) => (b.onclick = () => { S.filter = { ...S.filter, status: S.filter.status === b.dataset.leg ? '' : b.dataset.leg }; const el = $('#f-status'); if (el) el.value = S.filter.status; applyFilters(); }));
}
function setMode(m) {
  mode = m; $$('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('#v3').style.display = m === '3d' ? 'block' : 'none'; $('#v2c').style.display = m === '2d' ? 'block' : 'none';
  v3?.setActive(m === '3d' && S.page === 'workspace'); if (m === '2d') { v3?.stopWalk?.(); setTimeout(() => { v2.resize(); v2.fit(); }, 20); } else v3?.resize();
  $('#nogl').style.display = m === '3d' && !has3d ? 'grid' : 'none';
}
function setTool(t) {
  if (t !== 'design' && t !== 'addplot' && S.multi.size) S.multi.clear();
  S.tool = t; $$('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t)); v3?.setTool(t); v2?.clearMeasure();
  if (t === 'design' || t === 'addplot') { setMode('2d'); selectPlot(null); hud(t === 'design' ? 'Click plots to select (click again to unselect) · drag a selected plot to <b>move</b> · drag its square handles to <b>resize</b> · <b>Shift+drag</b> to box-select' : 'Drag on free land inside the boundary to draw a new plot · green = valid, red = overlaps something'); }
  else if (t === 'boundary') { setMode('2d'); hud('Drag gold points to reshape the land · double-click an edge to add a point · right-click a point to remove'); }
  else if (['tree', 'building'].includes(t)) { setMode('3d'); hud(`Click on the land in 3D to place a ${t}`); } else if (t === 'measure') hud('Click two points to measure distance (feet)');
  else if (t === 'delete') { setMode('3d'); hud('Click a tree or building you added to delete it'); } else hud('');
  renderDbar(); v2?.draw();
}
async function onBoundary(poly) {
  if (!isAdmin()) { v2.draw(); return toast('Only Admin can edit the land boundary', true); }
  const area = Math.round(E.polyArea(poly)); Object.assign(S.project, await api.patch('/projects/' + S.project.id, { boundary: poly, totalArea: area }));
  const out = S.plots.filter((p) => !E.rectInPoly(E.plotRect(p), poly, 0)).length; v3?.rebuild(); v2.draw(); renderLegend(); hud(''); setTool('select');
  toast(`Boundary updated · ${num(area)} sq ft · boundary wall rebuilt in 3D${out ? ` · ${out} plot(s) now outside – regenerate layout` : ''}`);
}
function renderDbar() {
  const el = $('#dbar'); if (!el) return; const on = S.tool === 'design' || S.tool === 'addplot'; $('#stage').classList.toggle('editing', on); el.style.display = on ? 'flex' : 'none'; if (!on) return;
  const list = [...S.multi].map(plotById).filter(Boolean), n = list.length, area = list.reduce((a, p) => a + p.area, 0), adm = isAdmin();
  el.innerHTML = `<b style="font-family:Fraunces,serif;font-size:14px">✎ Edit layout</b><span class="chip">${n} selected${n ? ` · ${num(area, 1)} sq ft · ${list.map((p) => esc(p.plotNumber)).slice(0, 4).join(', ')}${n > 4 ? '…' : ''}` : ''}</span>
  <button class="btn sm gold" id="d-merge" ${adm && n > 1 ? '' : 'disabled'} data-tip="Merge selected plots into one">Merge</button><button class="btn sm" id="d-split" ${adm && n === 1 ? '' : 'disabled'}>Split</button><button class="btn sm" id="d-size" ${adm && n === 1 ? '' : 'disabled'}>Resize…</button><button class="btn sm" id="d-info" ${n === 1 ? '' : 'disabled'}>Details</button><button class="btn sm danger" id="d-del" ${adm && n ? '' : 'disabled'}>Remove</button>
  <span class="sep"></span><button class="btn sm ${S.tool === 'addplot' ? 'pri' : ''}" id="d-add" ${adm ? '' : 'disabled'}>+ Draw plot</button><button class="btn sm" id="d-num" ${adm ? '' : 'disabled'}>Renumber</button><button class="btn sm ghost" id="d-clr">Clear</button><button class="btn sm pri" id="d-done">Done</button>${adm ? '' : '<span class="muted" style="font-size:11px">Admin only</span>'}`;
  const ids = () => [...S.multi];
  $('#d-merge').onclick = () => mergeSelected(ids()); $('#d-split').onclick = () => splitModal(ids()[0]); $('#d-size').onclick = () => resizeModal(ids()[0]); $('#d-del').onclick = () => deleteModal(ids());
  $('#d-info').onclick = () => { const id = ids()[0]; setTool('select'); S.ptab = 'details'; selectPlot(id); }; $('#d-add').onclick = () => setTool(S.tool === 'addplot' ? 'design' : 'addplot');
  $('#d-num').onclick = renumberModal; $('#d-clr').onclick = () => { S.multi.clear(); renderDbar(); v2.draw(); }; $('#d-done').onclick = () => setTool('select');
}
function bindWorkspace() {
  const host3 = { data: sceneData, onSelect: selectPlot, onHover: showTip, onFeatureAdd: addFeature, onFeatureDelete: delFeature, onMeasure: (ft) => hud(`📏 Distance: <b>${ft.toFixed(1)} ft</b> (${(ft * 0.3048).toFixed(1)} m)`), onWalkEnd: () => { hud(''); $('#b-walk').classList.remove('on'); }, onPresentClick: exitPresent, onPresentEnd: exitPresent };
  const host2 = { multi: () => S.multi, check: (r, skip) => rectProblem(r, skip || []), onToggle: (id) => { if (!id) S.multi.clear(); else if (S.multi.has(id)) S.multi.delete(id); else S.multi.add(id); renderDbar(); v2.draw(); }, onRect: (id, r) => setPlotRect(id, r), onAddRect: (r) => { if (r.x1 - r.x0 < 8 || r.y1 - r.y0 < 8) return; addPlotModal(r); }, onMarquee: (ids) => { ids.forEach((i) => S.multi.add(i)); renderDbar(); v2.draw(); }, data: sceneData, filterSet, selected: () => S.sel, tool: () => S.tool, showHouses: () => S.project.settings?.showHouses !== false, onSelect: selectPlot, onHover: showTip, onBoundary, onLive: (a) => hud(`Land area: <b>${num(a)} sq ft</b>`), onMeasure: (ft) => hud(`📏 Distance: <b>${ft.toFixed(1)} ft</b> (${(ft * 0.3048).toFixed(1)} m)`) };
  v2 = createView2D($('#v2c'), host2); if (location.search.includes('debug')) Object.assign(window, { __S: S, __v2: v2, __setTool: setTool });
  if (SHOW_3D) import('./view3d.js').then((m) => { v3 = m.createView3D($('#v3'), host3); v3.rebuild(); applyFilters(); v3.setActive(S.page === 'workspace' && mode === '3d'); }).catch((e) => { console.error('3D init failed', e); has3d = false; $('#nogl').style.display = 'grid'; setMode('2d'); });
  $$('[data-tool]').forEach((b) => (b.onclick = () => setTool(b.dataset.tool)));
  $$('[data-m]').forEach((b) => (b.onclick = () => { if (!has3d && b.dataset.m === '3d') return $('#nogl').style.display = 'grid'; if (S.tool === 'boundary' && b.dataset.m === '3d') setTool('select'); setMode(b.dataset.m); }));
  $$('[data-v]').forEach((b) => (b.onclick = () => { if (!SHOW_3D) { v2.fit(); return; } if (mode !== '3d') setMode('3d'); if (S.sel && b.dataset.v === 'iso') { selectPlot(null); } v3?.setView(b.dataset.v); $('#b-walk').classList.remove('on'); }));
  $('#b-undo').onclick = () => undoRedo('undo'); $('#b-redo').onclick = () => undoRedo('redo');
  const tog = async (id, key, cur) => { if (!isAdmin()) return toast('Only Admin can change project display options', true); const s = { ...S.project.settings, [key]: !cur }; Object.assign(S.project, await api.patch('/projects/' + S.project.id, { settings: s })); $(id).classList.toggle('on', s[key] !== false); v3?.rebuild(); v2.draw(); toast(key === 'wall' ? (s[key] ? 'Boundary wall built' : 'Boundary wall removed') : 'Updated'); };
  $('#t-wall').onclick = () => tog('#t-wall', 'wall', S.project.settings?.wall !== false); $('#t-house').onclick = () => tog('#t-house', 'showHouses', S.project.settings?.showHouses !== false);
  let lbl = true; $('#t-lbl').onclick = () => { lbl = !lbl; $('#t-lbl').classList.toggle('on', lbl); v3?.setLabels(lbl); };
  if (SHOW_3D) $('#b-sat').onclick = () => { if (mode !== '3d') setMode('3d'); v3?.setSatellite(!v3.isSat()); $('#b-sat').classList.toggle('on', v3?.isSat()); };
  if (SHOW_3D) $('#b-walk').onclick = () => { if (!v3) return; if (v3.inWalk()) { v3.stopWalk(); return; } if (mode !== '3d') setMode('3d'); selectPlot(null); v3.startWalk(); $('#b-walk').classList.add('on'); hud('Walkthrough: <b>W A S D</b> / arrows to move · <b>Shift</b> run · drag to look · <b>Esc</b> exit'); };
  if (SHOW_3D) $('#b-pres').onclick = startPresent; $('#pr-x').onclick = exitPresent;
  $('#b-full').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : $('#stage').requestFullscreen?.(); };
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('presenting')) exitPresent(); setTimeout(() => { v3?.resize(); v2?.resize(); }, 100); });
  addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undoRedo(e.shiftKey ? 'redo' : 'undo'); } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') undoRedo('redo'); else if (e.key === 'Escape' && (S.tool === 'design' || S.tool === 'addplot')) { if (S.multi.size) { S.multi.clear(); renderDbar(); v2.draw(); } else setTool('select'); } else if ((e.key === 'Delete' || e.key === 'Backspace') && S.tool === 'design' && S.multi.size) deleteModal([...S.multi]); else if (e.key === 'Escape' && S.sel && !v3?.inWalk() && !v3?.inPresent()) selectPlot(null); });
}
function startPresent() {
  if (!v3) return; if (mode !== '3d') setMode('3d'); selectPlot(null); const st = stats(), av = S.plots.filter((p) => p.status === 'Available');
  $('#pr-t').textContent = S.project.name; $('#pr-s').textContent = `${st.counts.Available} plots available · ${num(av.length ? Math.min(...av.map((p) => p.area)) : 0)}–${num(av.length ? Math.max(...av.map((p) => p.area)) : 0)} sq ft · from ${short(av.length ? Math.min(...av.map((p) => derive(p).final)) : 0)} · ${S.project.location?.address || ''}`;
  document.body.classList.add('presenting'); document.documentElement.requestFullscreen?.().catch(() => {}); setTimeout(() => { v3.resize(); v3.startPresent(); }, 150);
}
function exitPresent() { if (!document.body.classList.contains('presenting')) return; document.body.classList.remove('presenting'); v3?.stopPresent(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); setTimeout(() => v3?.resize(), 150); }

// =========================================================== PLOT PANEL ====
function renderPanel() {
  const pp = $('#pp'), p = plotById(S.sel); if (!p) { pp.classList.remove('open'); return; }
  const d = derive(p), tab = S.ptab, can = canEdit();
  const kv = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  let body = '';
  if (tab === 'details') { const m = plotMetrics(p), sv = surroundings(p), ic = { road: '🛣', plot: '▦', amenity: '🌳', edge: '🧱' };
    body = `<div class="tiles"><div><i>${icon('grid', 16)}</i><b>${num(p.area, 1)}</b><span>sq ft</span></div><div><i>${icon('ruler', 16)}</i><b>${m.w} × ${m.h}</b><span>feet</span></div><div><i>${icon('sat', 16)}</i><b>${p.facing}</b><span>facing</span></div></div><canvas id="pp-map" style="width:100%;border-radius:12px;border:1px solid #e3e8f0"></canvas>
   <div class="sec">Size & shape</div><div class="kv">${kv('Dimensions', `${m.w} × ${m.h} ft`)}${kv('Area', num(p.area, 1) + ' sq ft')}${kv('Area (sq yd)', num(m.sqyd, 1))}${kv('Area (sq m)', num(m.sqm, 1))}${kv('Perimeter', num(m.perim, 1) + ' ft')}${kv('Shape', `${m.shape} · ${m.ratio}:1`)}</div>
   <div class="sec">Location</div><div class="kv">${kv('Plot No', esc(p.plotNumber))}${kv('Block / Row', `${esc(p.block)} / ${esc(p.row || '—')}`)}${kv('Facing', p.facing)}${kv('Road facing', esc(p.roadFacing))}${kv('Corner plot', p.corner ? 'Yes ◆' : 'No')}${kv('Owner', esc(p.owner || '—'))}</div>
   <div class="sec">What is around this plot</div><div class="nb">${sv.sides.map((x) => `<div><span>${ic[x.kind]} ${x.name}</span><b>${esc(x.text)}</b></div>`).join('')}</div>
   <div class="sec">Distances</div><div class="chips">${sv.near.slice(0, 4).map((x) => `<span class="chip">${esc(x.name)} · ${x.d} ft</span>`).join('')}${sv.gates.map((x) => `<span class="chip">${x.type === 'entry' ? 'Entry gate' : 'Exit gate'} · ${x.d} ft</span>`).join('')}</div>
   <div class="sec">Pricing</div><div class="kv">${kv('Rate', inr(p.pricePerSqFt) + ' / sq ft')}${kv('Rate / sq yd', inr(p.pricePerSqFt * 9))}${kv('Total price', inr(d.total))}${kv('Discount', inr(p.discount))}${kv('Final price', `<span style="color:#9a7414">${inr(d.final)}</span>`)}${kv('Paid / Balance', `${short(d.paid)} / ${short(d.remaining)}`)}</div>
   <div class="sec">3D features</div><div class="row"><label style="font-weight:500"><input type="checkbox" id="pp-wall" ${p.wall ? 'checked' : ''} ${can ? '' : 'disabled'} style="width:auto"> Boundary wall</label><select id="pp-house" ${can ? '' : 'disabled'}>${[['', 'No house'], ['villa', 'Villa'], ['bungalow', 'Bungalow'], ['modern', 'Modern house']].map(([v, l]) => `<option value="${v}" ${(p.house || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>${p.notes ? `<div class="sec">Notes</div><p style="margin:0">${esc(p.notes)}</p>` : ''}`; }
  else if (tab === 'sales') body = p.buyer ? `<div class="kv">${kv('Buyer', esc(p.buyer.name))}${kv('Phone', esc(p.buyer.phone))}${kv('Email', esc(p.buyer.email || '—'))}${kv('Sales person', esc(p.sales?.salesPerson || '—'))}${kv('Booking date', fdate(p.sales?.bookingDate))}${kv('Agreement date', fdate(p.sales?.agreementDate))}${kv('Sale date', fdate(p.sales?.saleDate))}${kv('Booking amount', inr(p.sales?.bookingAmount))}</div>
    <div class="sec">Payment</div><div class="bar"><i style="width:${Math.min(100, (d.paid / (d.final || 1)) * 100)}%;background:#22c55e"></i></div><div class="kv" style="margin-top:8px">${kv('Total', inr(d.final))}${kv('Paid', inr(d.paid))}${kv('Remaining', `<span style="color:#c0392b">${inr(d.remaining)}</span>`)}${kv('Payment status', d.payStatus)}</div>` : '<div class="empty">Not assigned to a buyer yet.<br>Use <b>Reserve</b> or <b>Book</b> below.</div>';
  else if (tab === 'pay') { const pays = S.payments.filter((x) => x.plotId === p.id).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
    body = `<div class="kv">${kv('Final price', inr(d.final))}${kv('Paid', inr(d.paid))}${kv('Remaining', inr(d.remaining))}${kv('Status', d.payStatus)}</div><div class="row" style="margin:10px 0"><button class="btn sm gold fit" id="pp-addpay" ${can ? '' : 'disabled'}>${icon('plus', 13)} Add payment</button></div>
    <table><thead><tr><th>Date</th><th>Method</th><th class="num">Amount</th><th></th></tr></thead><tbody>${pays.map((x) => `<tr><td>${fdate(x.paymentDate)}<br><small class="muted">${esc(x.notes || x.reference)}</small></td><td>${esc(x.paymentMethod)}</td><td class="num">${inr(x.amount)}</td><td>${isAdmin() ? `<button class="btn sm ghost danger" data-dp="${x.id}">✕</button>` : ''}</td></tr>`).join('') || '<tr><td colspan=4 class="empty">No payments</td></tr>'}</tbody></table>`; }
  else if (tab === 'hist') { const hs = plotHistory(p); body = hs.length ? hs.map((x) => `<div style="padding:8px 0;border-bottom:1px solid #eef1f6"><b>${esc(x.action)}</b> <small class="muted">· ${esc(x.user)} · ${new Date(x.at).toLocaleString('en-IN')}</small>${x.changes ? `<div class="muted" style="font-size:12px;margin-top:2px">${esc(x.changes)}</div>` : ''}</div>`).join('') : '<div class="empty">No changes recorded yet.</div>'; }
  else body = `<div class="row" style="margin-bottom:10px"><select id="doc-t" style="flex:1">${['Agreement', 'Registry document', 'Payment receipt', 'Buyer document'].map((x) => `<option>${x}</option>`).join('')}</select><label class="btn sm fit" style="margin:0">${icon('plus', 13)} Upload<input type="file" id="doc-f" hidden ${can ? '' : 'disabled'}></label></div>
    ${(p.documents || []).map((x, i) => `<div style="display:flex;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #eef1f6">${icon('file', 16)}<div style="flex:1"><a href="${esc(x.url)}" target="_blank">${esc(x.name)}</a><br><small class="muted">${esc(x.type)} · ${fdate(x.date)}</small></div><button class="btn sm ghost danger" data-dd="${i}">✕</button></div>`).join('') || '<div class="empty">No documents attached</div>'}`;
  const st = p.status, A = (s, t, cls = '') => `<button class="btn ${cls}" data-act="${s}" ${can ? '' : 'disabled'}>${t}</button>`;
  const foot = { Available: [A('Reserved', 'Reserve Plot', 'pri'), A('Booked', 'Book Plot', 'gold'), A('Sold', 'Mark as Sold')], Reserved: [A('Booked', 'Book Plot', 'gold'), A('Sold', 'Mark as Sold'), A('Available', 'Release')], 'Under Negotiation': [A('Reserved', 'Reserve Plot', 'pri'), A('Booked', 'Book Plot', 'gold'), A('Available', 'Release')], Booked: [A('Sold', 'Mark as Sold', 'pri'), A('Available', 'Release')], Sold: [], Hold: [A('Available', 'Release', 'pri')], Blocked: [A('Available', 'Unblock', 'pri')] }[st] || [];
  pp.innerHTML = `<div class="pp-h"><div class="t"><h2>${esc(p.plotNumber)}</h2>${badge(p.status)}<button class="x" id="pp-x">${icon('x', 15)}</button></div><div class="hchips"><span>Block ${esc(p.block)}</span><span>${esc(p.roadFacing)} road</span>${p.corner ? '<span class="gold">◆ Corner</span>' : ''}</div><div class="price">${inr(d.final)} <small>@ ${inr(p.pricePerSqFt)}/sq ft</small></div></div>
  <div class="pp-b"><div class="tabs">${[['details', 'Overview'], ['sales', 'Buyer'], ['pay', 'Payments'], ['docs', 'Docs'], ['hist', 'History']].map(([k, l]) => `<button data-pt="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>${body}</div>
  <div class="pp-f"><div class="pp-main">${foot.slice(0, 2).join('')}</div><div class="pp-tools">${foot.slice(2).join('')}<button class="tl" id="pp-edit" ${can ? '' : 'disabled'}>${icon('edit', 14)} Edit</button>${isAdmin() && st === 'Available' ? `<button class="tl" id="pp-split">Split</button><button class="tl" id="pp-size">Resize</button><button class="tl" id="pp-merge">Merge</button>` : ''}<button class="tl" id="pp-print">${icon('file', 14)} Print</button>${can ? `<select id="pp-more"><option value="">Set status…</option>${E.STATUS_LIST.filter((x) => x !== st).map((x) => `<option>${x}</option>`).join('')}</select>` : ''}</div></div>`;
  pp.classList.add('open');
  $('#pp-x').onclick = () => selectPlot(null); $$('[data-pt]', pp).forEach((b) => (b.onclick = () => { S.ptab = b.dataset.pt; renderPanel(); }));
  $$('[data-act]', pp).forEach((b) => (b.onclick = () => statusFlow(p.id, b.dataset.act))); $('#pp-edit').onclick = () => editPlotModal(p.id);
  const mo = $('#pp-more'); if (mo) mo.onchange = () => { const v = mo.value; mo.value = ''; if (v) statusFlow(p.id, v); }; const sp = $('#pp-split'); if (sp) sp.onclick = () => splitModal(p.id);
  const mp = $('#pp-map'); if (mp) drawMini(mp, p); $('#pp-print').onclick = () => printPlot(p);
  const sz = $('#pp-size'); if (sz) sz.onclick = () => resizeModal(p.id); const mg = $('#pp-merge'); if (mg) mg.onclick = () => { S.multi = new Set([p.id]); selectPlot(null); setTool('design'); hud('Click the plot(s) you want to merge with <b>' + esc(p.plotNumber) + '</b>, then press <b>Merge</b> in the bar above'); renderDbar(); v2.draw(); };
  const w = $('#pp-wall'); if (w) w.onchange = () => savePlot(p.id, { wall: w.checked }).then(() => toast(w.checked ? 'Boundary wall built in 3D' : 'Wall removed')); const h = $('#pp-house'); if (h) h.onchange = () => savePlot(p.id, { house: h.value || null }).then(() => toast(h.value ? 'House built in 3D' : 'House removed'));
  const ap = $('#pp-addpay'); if (ap) ap.onclick = () => modal({ title: `Add payment · ${p.plotNumber}`, fields: [{ name: 'amount', label: 'Amount (₹)', type: 'number', value: Math.min(d.remaining, 100000), req: true }, { name: 'paymentDate', label: 'Date', type: 'date', value: new Date().toISOString().slice(0, 10) }, { name: 'paymentMethod', label: 'Method', type: 'select', options: ['UPI', 'Bank Transfer', 'Cheque', 'Cash', 'Card'] }, { name: 'reference', label: 'Reference / Txn id' }, { name: 'notes', label: 'Notes', full: true }], onOk: async (v) => { await addPayment(p.id, v); toast('Payment recorded'); } });
  $$('[data-dp]', pp).forEach((b) => (b.onclick = () => delPayment(b.dataset.dp, p.id)));
  const df = $('#doc-f'); if (df) df.onchange = () => { const f = df.files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { const up = await api.post('/upload', { name: f.name, data: r.result.split(',')[1] }); await savePlot(p.id, { documents: [...(p.documents || []), { name: up.name, url: up.url, size: up.size, type: $('#doc-t').value, date: new Date().toISOString() }] }, { undo: false }); toast('Document attached'); }; r.readAsDataURL(f); };
  $$('[data-dd]', pp).forEach((b) => (b.onclick = () => savePlot(p.id, { documents: p.documents.filter((_, i) => i !== +b.dataset.dd) }, { undo: false })));
}

// ================================================================== BOOT ====
function bindShell() {
  $$('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go))); $('#col').onclick = () => $('#app').classList.toggle('slim'); $('#menu').onclick = () => $('#app').classList.toggle('slim');
  $('#psel').onchange = async (e) => { await loadProject(e.target.value); fullRefresh(); toast('Opened ' + S.project.name); };
  $('#usel').onchange = (e) => { S.user = S.users.find((u) => u.id === e.target.value); localStorage.setItem('uid', S.user.id); fillHeader(); renderPanel(); go(S.page); toast(`Switched to ${S.user.name} (${S.user.role})`); };
  $('#share').onclick = () => { const url = location.origin + '/project/' + S.project.slug; navigator.clipboard?.writeText(url); modal({ title: 'Public project link', html: `<p style="margin-top:0">Customers can explore the 3D project, view available plots, prices and dimensions, and request a callback / site visit. Buyer details are never exposed.</p><input readonly value="${url}" onclick="this.select()"><p><a href="${url}" target="_blank">Open public view ↗</a> <span class="muted">(link copied)</span></p>`, onOk: null }); };
  $('#gs').onkeydown = (e) => {
    if (e.key !== 'Enter') return; const q = e.target.value.trim(); if (!q) { S.filter = {}; renderFilters(); return; }
    const hit = S.plots.find((p) => p.plotNumber.toLowerCase() === q.toLowerCase()); go('workspace'); if (hit) { selectPlot(hit.id); return; }
    const f = E.parseSearch(q); if (!Object.keys(f).length) f.text = q; S.filter = f; renderFilters(); const fs = filterSet(); toast(`${fs ? fs.size : 0} plot(s) match — highlighted in the 3D model`);
  };
}
function fullRefresh() {
  fillHeader(); S.sel = null; $('#pp').classList.remove('open'); v3?.select(null); renderFilters(); v3?.rebuild(); v2?.fit(); applyFilters();
  $('#t-wall').classList.toggle('on', S.project.settings?.wall !== false); $('#t-house').classList.toggle('on', S.project.settings?.showHouses !== false); go(S.page);
}
on('nav', (p) => go(p)); on('design', () => { go('workspace'); setTool('design'); }); on('openPlot', (id) => { go('workspace'); if (mode !== '3d' && has3d) setMode('3d'); S.ptab = 'details'; selectPlot(id); });
on('plot', (id) => { v3?.refreshPlot(id); v2?.draw(); renderLegend(); if (S.sel === id) renderPanel(); fillHeader(); if (S.filter && Object.keys(S.filter).length) applyFilters(); });
on('layout', () => { fullRefresh(); }); on('plots', () => { v3?.rebuild(); renderFilters(); renderLegend(); fillHeader(); renderDbar(); renderPanel(); v2?.draw(); }); on('features', () => v3?.rebuild()); on('land', () => { v3?.rebuild(); v2?.draw(); }); on('users', fillHeader);

async function boot() {
  if (location.pathname.startsWith('/project/')) return publicBoot(location.pathname.split('/')[2]);
  try { await loadProject(localStorage.getItem('pid')); } catch { await loadProject(); }
  if (!S.project) { $('#app').innerHTML = '<div style="padding:40px">No project found. Reset demo data from the server.</div>'; return; }
  shell(); fillHeader(); bindShell(); renderFilters(); bindWorkspace(); if (!SHOW_3D) setMode('2d'); go(PAGES[0][0]); setTimeout(() => v2.fit(), 60);
  $('#t-wall').classList.toggle('on', S.project.settings?.wall !== false); $('#t-house').classList.toggle('on', S.project.settings?.showHouses !== false);
}

// ============================================================ PUBLIC VIEW ====
async function publicBoot(slug) {
  const res = await fetch('/api/public/' + slug); if (!res.ok) { $('#app').innerHTML = '<div style="padding:60px;text-align:center"><h2>Project not found</h2></div>'; return; }
  const d = await res.json(); Object.assign(S, { project: d.project, plots: d.plots, roads: d.roads, amenities: d.amenities, features: d.features, user: null });
  const app = $('#app'); app.style.cssText = 'display:block'; document.body.style.overflow = 'hidden';
  app.innerHTML = `<div class="pubhdr"><div class="logo">${icon('cube', 17)}</div><div><b class="serif" style="font-size:18px">${esc(d.project.name)}</b><div style="color:#b9c4d8;font-size:12px">${esc(d.project.location?.address || '')}</div></div><span style="flex:1"></span><button class="btn gold" id="pc-cb">Request callback</button></div>
  <div class="stage" style="top:54px"><div id="v3"></div><canvas id="v2c"></canvas><div class="legend glass" id="legend"></div><div class="vbar glass"><button data-m="3d" class="on">3D</button><button data-m="2d">2D Plan</button><button data-v="top">Top</button><button data-v="iso">Reset</button></div><aside class="plotpanel" id="pp"></aside></div>`;
  const tip = document.createElement('div'); tip.className = 'tip'; tip.id = 'tip'; document.body.appendChild(tip);
  const pubPanel = (id) => { const p = plotById(id), pp = $('#pp'); S.sel = id; v2?.draw(); if (!p) { pp.classList.remove('open'); v3?.select(null); return; } v3?.select(id); const avail = p.status === 'Available';
    pp.innerHTML = `<div class="pp-h"><div class="t"><h2>${esc(p.plotNumber)}</h2>${badge(p.status)}<button class="x" id="pp-x">${icon('x', 15)}</button></div><div class="sub">${num(p.area, 1)} sq ft · ${p.width} × ${p.length} ft · ${p.facing} facing</div><div class="price">${inr(p.finalPrice)}</div></div>
    <div class="pp-b"><div class="kv"><div><span>Rate</span><b>${inr(p.pricePerSqFt)} / sq ft</b></div><div><span>Block</span><b>${p.block}</b></div><div><span>Road facing</span><b>${esc(p.roadFacing)}</b></div><div><span>Corner</span><b>${p.corner ? 'Yes' : 'No'}</b></div></div></div>
    <div class="pp-f">${avail ? '<button class="btn gold" id="pc-call">Request callback</button><button class="btn pri" id="pc-visit">Schedule site visit</button>' : '<div class="muted" style="grid-column:1/-1">This plot is not available at the moment.</div>'}</div>`;
    pp.classList.add('open'); $('#pp-x').onclick = () => pubPanel(null); const cb = $('#pc-call'); if (cb) cb.onclick = () => pcForm(p, false); const vb = $('#pc-visit'); if (vb) vb.onclick = () => pcForm(p, true); };
  const pcForm = (p, visit) => modal({ title: visit ? 'Schedule a site visit' : 'Request a callback', fields: [{ name: 'name', label: 'Your name', req: true }, { name: 'phone', label: 'Phone', req: true }, ...(visit ? [{ name: 'visitDate', label: 'Preferred date', type: 'date', value: new Date().toISOString().slice(0, 10) }, { name: 'visitTime', label: 'Time', type: 'time', value: '11:00' }] : []), { name: 'message', label: 'Message', type: 'textarea', full: true }], ok: 'Send request', onOk: async (v) => { await fetch(`/api/public/${slug}/callback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...v, plotId: p?.id }) }); toast('Thank you! Our team will contact you shortly.'); } });
  $('#pc-cb').onclick = () => pcForm(null, false);
  const st = E.STATUS_LIST.map((s) => [s, S.plots.filter((p) => p.status === s).length]).filter((x) => x[1]); $('#legend').innerHTML = st.map(([s, n]) => `<button style="cursor:default"><i style="background:${E.STATUS[s].c}"></i>${s}<b>${n}</b></button>`).join('');
  const hostData = () => ({ project: S.project, plots: S.plots, roads: S.roads, amenities: S.amenities, features: S.features, gates: S.project.layout?.gates || [] });
  const tipf = (p, e) => { const t = $('#tip'); if (!p || !e) { t.style.display = 'none'; return; } t.style.display = 'block'; t.style.left = e.clientX + 14 + 'px'; t.style.top = e.clientY + 14 + 'px'; t.innerHTML = `<b>${esc(p.plotNumber)}</b> · ${num(p.area, 1)} sq ft<br>${esc(p.status)} · ${short(p.finalPrice)}`; };
  v2 = createView2D($('#v2c'), { data: hostData, filterSet: () => null, selected: () => S.sel, tool: () => 'select', onSelect: pubPanel, onHover: tipf });
  import('./view3d.js').then((m) => { v3 = m.createView3D($('#v3'), { data: hostData, onSelect: pubPanel, onHover: tipf }); v3.rebuild(); }).catch(() => { $('#v3').style.display = 'none'; $('#v2c').style.display = 'block'; setTimeout(() => { v2.resize(); v2.fit(); }, 30); });
  $$('[data-m]').forEach((b) => (b.onclick = () => { $$('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); $('#v3').style.display = b.dataset.m === '3d' ? 'block' : 'none'; $('#v2c').style.display = b.dataset.m === '2d' ? 'block' : 'none'; v3?.setActive(b.dataset.m === '3d'); setTimeout(() => { v2.resize(); v2.fit(); v3?.resize(); }, 20); }));
  $$('[data-v]').forEach((b) => (b.onclick = () => v3?.setView(b.dataset.v)));
}
boot();
