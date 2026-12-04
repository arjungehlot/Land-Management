// Lands portfolio: every land with a live plan thumbnail, add a new land and divide it into plots automatically.
import * as E from './engine.js';
import { drawThumb } from './view2d.js';
import { S, $, $$, esc, num, short, icon, api, toast, modal, loadProject, emit, isAdmin } from './core.js';
import { priceFor, geoImport } from './pages.js';

const SC = { Sold: '#ef4444', Booked: '#f59e0b', Reserved: '#3b82f6', Available: '#22c55e' };
const sold = (pl) => pl.filter((p) => ['Sold', 'Booked'].includes(p.status));

export function lands(el, nav) {
  el.innerHTML = '<div class="head"><div><h2>Lands</h2><p>All your lands — divide each one into plots, view the plan and edit the design</p></div><span class="spacer"></span><div id="ln-sum" class="lsum"></div>' + (isAdmin() ? `<button class="btn gold fit" id="ln-add">${icon('plus', 15)} Add land</button>` : '') + '</div><div id="ln-b" class="lgrid"><div class="empty">Loading lands…</div></div>';
  const add = $('#ln-add', el); if (add) add.onclick = () => addLand(nav);
  api.get('/portfolio').then((all) => {
    all = all.filter((p) => p.status !== 'archived');
    const T = { n: all.length, area: all.reduce((a, p) => a + (p.totalArea || 0), 0), plots: all.reduce((a, p) => a + p.plots.length, 0), sold: all.reduce((a, p) => a + sold(p.plots).length, 0) };
    $('#ln-sum', el).innerHTML = [[T.n, T.n === 1 ? 'land' : 'lands'], [num(T.area) + ' sq ft', 'total area'], [T.plots, 'plots'], [T.sold, 'sold / booked']].map(([v, l]) => `<span class="chip"><b>${v}</b>&nbsp;${l}</span>`).join('');
    const box = $('#ln-b', el);
    box.innerHTML = all.map((p) => {
      const n = p.plots.length, cnt = {}; p.plots.forEach((x) => (cnt[x.status] = (cnt[x.status] || 0) + 1));
      const val = p.plots.filter((x) => x.status === 'Sold').reduce((a, x) => a + (x.finalPrice || 0), 0), avg = n ? p.plots.reduce((a, x) => a + x.area, 0) / n : 0;
      return `<div class="land ${p.id === S.project.id ? 'cur' : ''}" data-id="${p.id}"><canvas data-th="${p.id}"></canvas><div class="lb"><div style="display:flex;align-items:center;gap:8px"><h3>${esc(p.name)}</h3>${p.id === S.project.id ? '<span class="badge">open</span>' : ''}</div><div class="muted" style="font-size:12px">${esc(p.location?.address || '—')}</div>
      <div class="mini"><div><span>Land</span><b>${num(p.totalArea)}<small class="muted"> ft²</small></b></div><div><span>Plots</span><b>${n || '—'}</b></div><div><span>Avg plot</span><b>${n ? num(avg) + ' ft²' : '—'}</b></div></div>
      ${n ? `<div class="stk">${Object.keys(SC).map((k) => `<i style="width:${((cnt[k] || 0) / n) * 100}%;background:${SC[k]}"></i>`).join('')}</div><div class="muted" style="font-size:12px">${sold(p.plots).length} of ${n} sold / booked · revenue <b>${short(val)}</b></div>` : '<div class="muted" style="font-size:12px;color:#b45309">Not divided into plots yet</div>'}
      <div class="acts"><button class="btn sm pri" data-act="open">Open plan</button>${isAdmin() ? `<button class="btn sm" data-act="edit">Edit design</button><button class="btn sm gold" data-act="divide">${n ? 'Re-divide' : 'Divide into plots'}</button>` : ''}</div></div></div>`;
    }).join('') || '<div class="empty">No lands yet. Click “Add land”.</div>';
    all.forEach((p) => { const c = $(`[data-th="${p.id}"]`, box); if (c) drawThumb(c, { boundary: p.boundary, plots: p.plots, roads: p.roads, amenities: p.amenities }, 340, 190); });
    $$('.land', box).forEach((card) => {
      const id = card.dataset.id, open = async (after) => { if (id !== S.project.id) { await loadProject(id); emit('layout'); } after(); };
      $('canvas', card).onclick = () => open(() => nav('workspace'));
      $$('[data-act]', card).forEach((b) => (b.onclick = () => open(() => { const a = b.dataset.act; if (a === 'open') nav('workspace'); else if (a === 'divide') nav('planner'); else emit('design'); })));
    });
  });
}

// ------------------------------------------------------------- add land ----
function addLand(nav) {
  if (!isAdmin()) return toast('Only Admin can add lands', true);
  let pv = null;
  const m = modal({ title: 'Add land & divide into plots', wide: true, extra: '<button type="button" class="btn gold" id="aw-prev">Preview division</button><button type="button" class="btn pri" id="aw-go" disabled>Create land</button>',
    html: '<div style="display:grid;grid-template-columns:1fr 1.05fr;gap:16px"><div id="aw-form"></div><div><canvas id="aw-c" style="width:100%;border-radius:10px;background:#e9eef3;aspect-ratio:4/3"></canvas><div id="aw-s" class="muted" style="margin-top:8px;font-size:12.5px">Fill the details and press <b>Preview division</b> to see how this land is cut into plots, roads, garden, club, parking and water tank.</div></div></div>' });
  const F = $('#aw-form', m.el);
  F.innerHTML = `<div class="frm">${[
    { name: 'name', label: 'Land / project name', value: 'Sharma Nagar Phase 2', full: true }, { name: 'address', label: 'Location / address', full: true },
    { name: 'shape', label: 'Land shape', type: 'select', value: 'rect', full: true, options: [['rect', 'Rectangle (enter area)'], ['pts', 'Custom corners (x,y in feet)'], ['file', 'Import GeoJSON / KML file']] },
    { name: 'area', label: 'Land area', type: 'number', value: 50000, step: 'any' }, { name: 'unit', label: 'Unit', type: 'select', options: Object.entries(E.UNITS).map(([k, v]) => [k, v.label]) },
    { name: 'aspect', label: 'Length : width', type: 'number', value: 1.5, step: '0.1' }, { name: 'basePrice', label: 'Base rate (₹/sq ft)', type: 'number', value: 1850 },
    { name: 'pts', label: 'Corners — one “x,y” per line, in feet, in order', type: 'textarea', full: true, value: '0,0\n300,0\n300,170\n150,230\n0,170', ph: '0,0' },
    { name: 'divBy', label: 'Divide by', type: 'select', options: [['size', 'Plot size (sq ft)'], ['count', 'Number of plots']] }, { name: 'divVal', label: 'Value', type: 'number', value: 1000, step: 'any' },
    { name: 'roadWidth', label: 'Internal road width (ft)', type: 'number', value: 20 }, { name: 'parkPct', label: 'Garden %', type: 'number', value: 8 },
    { name: 'clubPct', label: 'Club house %', type: 'number', value: 3 }, { name: 'mixed', type: 'check', text: 'Mix of plot sizes', value: true, label: 'Sizes' }].map((f) => { if (f.name === 'pts') f.label = f.label; return fldHtml(f); }).join('')}
  <div class="full" id="aw-file"><label class="f">GeoJSON / KML file</label><input type="file" id="aw-fi" accept=".geojson,.json,.kml"></div></div>`;
  const q = (n) => F.querySelector(`[name="${n}"]`), val = (n) => q(n).value;
  const sync = () => { const sh = val('shape'); ['area', 'aspect'].forEach((n) => (q(n).closest('div').style.display = sh === 'rect' ? '' : 'none')); q('pts').closest('div').style.display = sh === 'pts' ? '' : 'none'; $('#aw-file', F).style.display = sh === 'file' ? '' : 'none'; q('unit').closest('div').style.display = sh === 'rect' ? '' : 'none'; };
  q('shape').onchange = sync; sync();
  const boundary = async () => {
    const sh = val('shape');
    if (sh === 'rect') { const sq = E.toSqft(+val('area'), val('unit')); if (!(sq > 500)) throw new Error('Enter a valid land area'); return E.rectBoundary(sq, +val('aspect') || 1.5); }
    if (sh === 'pts') { const pts = val('pts').split(/\n/).map((l) => l.trim().split(/[,\s]+/).map(Number)).filter((a) => a.length >= 2 && a.every(Number.isFinite)).map(([x, y]) => ({ x, y })); if (pts.length < 3) throw new Error('Enter at least 3 corners'); const b = E.bbox(pts); return pts.map((p) => ({ x: E.r1(p.x - b.minX), y: E.r1(p.y - b.minY) })); }
    const f = $('#aw-fi', F).files[0]; if (!f) throw new Error('Choose a GeoJSON or KML file'); return geoImport(await f.text(), f.name).boundary;
  };
  const params = (B) => { const A = E.polyArea(B); const byCount = val('divBy') === 'count', req = byCount ? Math.max(2, Math.round(+val('divVal'))) : Math.max(2, Math.round((A * 0.5) / Math.max(150, +val('divVal')))); return { requiredPlots: req, plotArea: byCount ? Math.round((A * 0.5) / req) : +val('divVal'), roadWidth: +val('roadWidth') || 20, parkPct: +val('parkPct') || 0, clubPct: +val('clubPct') || 0, mixed: q('mixed').checked }; };
  $('#aw-prev', m.el).onclick = async () => {
    const btn = $('#aw-prev', m.el); btn.disabled = true; btn.textContent = 'Dividing…'; await new Promise((r) => setTimeout(r, 30));
    try { const B = await boundary(), P = params(B); pv = { B, P, L: E.generateLayout(B, P) }; const L = pv.L, ar = L.plots.map((p) => p.area);
      drawThumb($('#aw-c', m.el), { boundary: B, plots: L.plots, roads: L.roads, amenities: L.amenities }, 520, 390);
      $('#aw-s', m.el).innerHTML = `<div class="row" style="flex-wrap:wrap;gap:6px"><span class="chip"><b>${L.plots.length}</b> plots</span><span class="chip">avg <b>${num(ar.reduce((a, b) => a + b, 0) / ar.length)}</b> ft²</span><span class="chip">${num(Math.min(...ar))}–${num(Math.max(...ar))} ft²</span><span class="chip">land <b>${num(E.polyArea(B))}</b> ft²</span><span class="chip">score <b>${L.score}</b></span></div>${(L.warnings || []).map((w) => `<div style="color:#b45309;margin-top:4px">⚠ ${esc(w)}</div>`).join('')}`;
      $('#aw-go', m.el).disabled = false; }
    catch (e) { toast(e.message, true); } btn.disabled = false; btn.textContent = 'Preview division';
  };
  F.addEventListener('input', () => { $('#aw-go', m.el).disabled = true; pv = null; });
  $('#aw-go', m.el).onclick = async () => {
    if (!pv) return; const go = $('#aw-go', m.el); go.disabled = true; go.textContent = 'Creating…';
    try {
      const { B, P, L } = pv, A = Math.round(E.polyArea(B)), base = +val('basePrice') || 1850;
      const doc = { name: val('name') || 'New land', unit: val('unit'), customFactor: 1, owner: S.user.name, location: { address: val('address'), lat: null, lng: null }, totalArea: A, boundary: B, northDirection: 0, surroundings: { north: 'Main Road', south: 'Residential Area', east: 'Open Land', west: 'Market' }, settings: { ...E.DEFAULTS, ...P, wall: true, showHouses: true, basePrice: base, trees: true }, layout: null };
      const np = await api.post('/projects', doc);
      const docs = L.plots.map((x) => { const { rect, ...r } = x, rate = priceFor(x, base), total = Math.round(x.area * rate); return { ...r, projectId: np.id, pricePerSqFt: rate, totalPrice: total, discount: 0, finalPrice: total, status: 'Available', owner: S.user.name, buyer: null, sales: {}, payment: { paid: 0 }, documents: [], wall: false, house: null, notes: '' }; });
      await api.post(`/projects/${np.id}/layout`, { plots: docs, roads: L.roads.map((r) => ({ ...r, projectId: np.id })), amenities: L.amenities.map((a) => ({ ...a, projectId: np.id })), layout: { gates: L.gates, score: L.score, breakdown: L.breakdown, stats: L.stats, summary: L.summary, generatedAt: new Date().toISOString() }, backupName: 'Initial layout' });
      m.close(); await loadProject(np.id); emit('layout'); toast(`${doc.name}: ${docs.length} plots created`); nav('workspace');
    } catch (e) { go.disabled = false; go.textContent = 'Create land'; }
  };
}
// render one modal field (same look as core.fld)
function fldHtml(f) {
  const v = f.value ?? ''; let inp;
  if (f.type === 'select') inp = `<select name="${f.name}">${f.options.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
  else if (f.type === 'textarea') inp = `<textarea name="${f.name}" rows="4">${esc(v)}</textarea>`;
  else if (f.type === 'check') inp = `<label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''} style="width:auto"> ${esc(f.text || '')}</label>`;
  else inp = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${f.step ? `step="${f.step}"` : ''}>`;
  return `<div class="${f.full ? 'full' : ''}"><label class="f">${esc(f.type === 'check' ? '' : f.label || '')}</label>${inp}</div>`;
}
