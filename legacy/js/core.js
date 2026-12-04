// Shared application core: state, API, helpers, modal/toast, plot business actions, exports.
import * as E from './engine.js';

export const S = { user: null, users: [], projects: [], project: null, plots: [], roads: [], amenities: [], features: [], leads: [], visits: [], payments: [], audit: [], layouts: [],
  page: 'workspace', sel: null, multi: new Set(), filter: {}, tool: 'select', ptab: 'details', undo: [], redo: [] };
const bus = new EventTarget();
export const emit = (n, d) => bus.dispatchEvent(new CustomEvent(n, { detail: d }));
export const on = (n, f) => bus.addEventListener(n, (e) => f(e.detail));

// ------------------------------------------------------------- helpers ----
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const short = (n) => { n = n || 0; return n >= 1e7 ? '₹' + +(n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + +(n / 1e5).toFixed(2) + ' L' : inr(n); };
export const num = (n, d = 0) => (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
export const fdate = (s) => (s ? new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const today = () => new Date().toISOString().slice(0, 10);
export const badge = (st) => `<span class="badge b-${st.split(' ')[0]}"><i></i>${esc(st)}</span>`;
export const unit = () => E.UNITS[S.project?.unit || 'sqft'];

const ICONS = {
  cube: 'M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 0v10m0 0 9-5m-9 5L3 7m9 15V12', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', map: 'M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Zm0 0v16m6-14v16', chart: 'M4 20V10m6 10V4m6 16v-8m6 8H2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.87M14 3.13a4 4 0 0 1 0 7.75M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', cal: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8M8 17h8', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z', search: 'M21 21l-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', layers: 'M12 2 2 7l10 5 10-5-10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  cursor: 'M5 3l14 7-6 2-2 6L5 3Z', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z', ruler: 'M3 17 17 3l4 4L7 21l-4-4Zm5-1 2 2m1-5 2 2m1-5 2 2', tree: 'M12 22v-6m0 0a6 6 0 1 0-4-10.5A5 5 0 0 0 7 16h10a5 5 0 0 0-1-10', home: 'M3 11 12 3l9 8v10h-6v-6H9v6H3V11Z',
  trash: 'M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15', undo: 'M3 7v6h6M3 13a9 9 0 1 0 3-7', redo: 'M21 7v6h-6m6 0a9 9 0 1 1-3-7', sat: 'M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 12h2m14 0h2M12 3v2m0 14v2', top: 'M3 3h18v18H3zM3 12h18M12 3v18', walk: 'M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM9 22l2-7-3-3 2-6 3 2 3 1M11 15l3 3 1 4', play: 'M5 3l14 9-14 9V3Z', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5m11-5v5h-5', reset: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5',
  wall: 'M3 5h18v4H3zM3 9h9v5H3zM12 9h9v5h-9zM3 14h18v5H3z', tag: 'M3 12V3h9l9 9-9 9-9-9Zm5-5h.01', x: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14', check: 'M20 6 9 17l-5-5', chev: 'm9 6 6 6-6 6', menu: 'M3 6h18M3 12h18M3 18h18', share: 'M4 12v8h16v-8M16 6l-4-4-4 4m4-4v14', down: 'M12 3v12m0 0-4-4m4 4 4-4M4 21h16', label: 'M4 4h16v10H9l-5 5V4Z', magic: 'M5 3v4m-2-2h4m12 2v4m-2-2h4M13 7l-9 9 4 4 9-9-4-4Z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
export const icon = (n, s = 17) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[n] || ICONS.cube}"/></svg>`;

// ------------------------------------------------------------------ API ----
export async function req(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: { 'content-type': 'application/json', 'x-user-id': S.user?.id || '' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { toast(j.error || r.statusText, true); throw new Error(j.error || r.statusText); }
  return j;
}
export const api = { get: (u) => req('GET', u), post: (u, b) => req('POST', u, b || {}), patch: (u, b) => req('PATCH', u, b), del: (u) => req('DELETE', u) };
export const ROLES = ['Super Admin', 'Admin', 'Sales Manager', 'Sales Executive', 'Viewer'];
export const canEdit = () => ['Super Admin', 'Admin', 'Sales Manager', 'Sales Executive'].includes(S.user?.role);
export const isAdmin = () => ['Super Admin', 'Admin'].includes(S.user?.role);

export async function loadProject(pid) {
  const d = await api.get('/bootstrap' + (pid ? `?projectId=${pid}` : ''));
  Object.assign(S, { projects: d.projects, users: d.users, project: d.project, plots: d.plots, roads: d.roads, amenities: d.amenities, features: d.features, leads: d.leads, visits: d.visits, payments: d.payments, audit: d.audit, layouts: d.layouts });
  S.user = S.users.find((u) => u.id === (S.user?.id || localStorage.getItem('uid'))) || S.users[0];
  if (S.project) localStorage.setItem('pid', S.project.id);
  S.sel = null; S.undo = []; S.redo = [];
}
export async function refreshAudit() { S.audit = (await api.get('/bootstrap?projectId=' + S.project.id)).audit; }

// --------------------------------------------------------------- toast ----
export function toast(msg, err = false) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 3600);
}

// --------------------------------------------------------------- modal ----
export function fld(f) {
  const v = f.value ?? '', cls = f.full ? 'full' : '';
  let inp;
  if (f.type === 'select') inp = `<select name="${f.name}">${f.options.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
  else if (f.type === 'textarea') inp = `<textarea name="${f.name}" rows="2">${esc(v)}</textarea>`;
  else if (f.type === 'check') inp = `<label style="display:flex;gap:8px;align-items:center;font-weight:500"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''} style="width:auto"> ${esc(f.text || '')}</label>`;
  else inp = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${f.step ? `step="${f.step}"` : ''} ${f.req ? 'required' : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}>`;
  return `<div class="${cls}"><label class="f">${esc(f.label || '')}</label>${inp}</div>`;
}
export function modal({ title, fields, html, ok = 'Save', wide, onOk, extra = '', cancel = true }) {
  const m = $('#modal'); m.className = 'on';
  m.innerHTML = `<form class="mbox ${wide ? 'wide' : ''}"><div class="mh"><h3>${esc(title)}</h3><span style="flex:1"></span><button type="button" class="btn ghost sm" data-x>${icon('x')}</button></div>
  <div class="mb">${html || ''}${fields ? `<div class="frm">${fields.map(fld).join('')}</div>` : ''}</div>
  <div class="mf">${extra}${cancel ? '<button type="button" class="btn" data-x>Cancel</button>' : ''}${onOk ? `<button class="btn pri" type="submit">${esc(ok)}</button>` : ''}</div></form>`;
  const close = () => { m.className = ''; m.innerHTML = ''; };
  m.onmousedown = (e) => { if (e.target === m) close(); };
  $$('[data-x]', m).forEach((b) => (b.onclick = close));
  const form = $('form', m);
  form.onsubmit = async (e) => {
    e.preventDefault(); if (!onOk) return;
    const fd = new FormData(form), v = Object.fromEntries(fd.entries());
    $$('input[type=checkbox]', form).forEach((c) => (v[c.name] = c.checked));
    try { const r = await onOk(v, close); if (r !== false) close(); } catch (err) { console.error(err); }
  };
  return { close, el: m, form };
}
export const confirmBox = (title, text, ok, fn) => modal({ title, html: `<p style="margin:0">${text}</p>`, ok, onOk: fn });

// ----------------------------------------------------- plot computations ----
export const plotById = (id) => S.plots.find((p) => p.id === id);
export function derive(p) {
  const total = Math.round(p.area * p.pricePerSqFt), fin = total - (p.discount || 0), paid = p.payment?.paid || 0;
  return { total, final: fin, paid, remaining: Math.max(0, fin - paid), payStatus: paid <= 0 ? 'Pending' : paid >= fin ? 'Paid' : 'Partial' };
}
export function stats() {
  const c = Object.fromEntries(E.STATUS_LIST.map((s) => [s, 0])); let sales = 0, collected = 0;
  for (const p of S.plots) { c[p.status]++; const d = derive(p); if (['Sold', 'Booked'].includes(p.status)) sales += d.final; collected += d.paid; }
  const sold = S.plots.filter((p) => ['Sold', 'Booked'].includes(p.status)).reduce((a, p) => a + derive(p).remaining, 0);
  return { counts: c, total: S.plots.length, sales, collected, outstanding: sold, land: S.project?.totalArea || 0 };
}
export function filterSet() {
  const f = S.filter, keys = Object.keys(f).filter((k) => f[k] !== '' && f[k] !== undefined && f[k] !== null && f[k] !== false); if (!keys.length) return null;
  return new Set(S.plots.filter((p) => matches(p, f)).map((p) => p.id));
}
export function matches(p, f) {
  const d = derive(p);
  return (!f.status || p.status === f.status) && (!f.facing || p.facing === f.facing) && (!f.minArea || p.area >= +f.minArea) && (!f.maxArea || p.area <= +f.maxArea) &&
    (!f.maxPrice || d.final <= +f.maxPrice) && (!f.corner || p.corner) && (!f.block || p.block === f.block) && (!f.roadFacing || p.roadFacing === f.roadFacing) &&
    (!f.text || p.plotNumber.toLowerCase().includes(String(f.text).toLowerCase()) || (p.buyer?.name || '').toLowerCase().includes(String(f.text).toLowerCase()));
}

export async function savePlot(id, patch, { undo = true } = {}) {
  const p = plotById(id), np = { ...patch };
  if ('area' in patch || 'pricePerSqFt' in patch || 'discount' in patch) { const m = { ...p, ...patch }; np.totalPrice = Math.round(m.area * m.pricePerSqFt); np.finalPrice = np.totalPrice - (m.discount || 0); }
  const before = {}; for (const k in np) before[k] = JSON.parse(JSON.stringify(p[k] ?? null));
  const res = await api.patch('/plots/' + id, np); Object.assign(p, res);
  if (undo) { S.undo.push({ t: 'plot', id, before, after: np }); S.redo = []; }
  emit('plot', id); return p;
}
export async function undoRedo(dir) {
  const from = dir === 'undo' ? S.undo : S.redo, to = dir === 'undo' ? S.redo : S.undo, e = from.pop(); if (!e) return toast('Nothing to ' + dir);
  if (e.t === 'plot') await savePlot(e.id, dir === 'undo' ? e.before : e.after, { undo: false });
  else if (e.t === 'bulk') { await api.post('/bulk', { label: (dir === 'undo' ? 'Undo: ' : 'Redo: ') + e.label, ops: dir === 'undo' ? e.back : e.fwd }); await reloadLayoutData(); S.multi.clear(); S.sel = null; emit('plots'); }
  else if (e.t === 'feat') {
    const add = (e.op === 'add') === (dir === 'undo') ? false : true;
    if (add) { const d = await api.post('/features', e.doc); S.features.push(d); } else { await api.del('/features/' + e.doc.id); S.features = S.features.filter((x) => x.id !== e.doc.id); }
    emit('features');
  }
  to.push(e); toast((dir === 'undo' ? 'Undone' : 'Redone'));
}
export async function addFeature(type, x, y) {
  const d = await api.post('/features', { projectId: S.project.id, type, x, y }); S.features.push(d); S.undo.push({ t: 'feat', op: 'add', doc: d }); S.redo = []; emit('features'); toast(`${type === 'tree' ? 'Tree' : 'Building'} added`);
}
export async function delFeature(id) {
  const d = S.features.find((f) => f.id === id); await api.del('/features/' + id); S.features = S.features.filter((f) => f.id !== id); S.undo.push({ t: 'feat', op: 'del', doc: d }); S.redo = []; emit('features'); toast('Removed');
}
export async function addPayment(plotId, v) {
  await api.post('/payments', { projectId: S.project.id, plotId, amount: +v.amount, paymentDate: v.paymentDate || today(), paymentMethod: v.paymentMethod || 'UPI', reference: v.reference || '', notes: v.notes || '' });
  const d = await api.get('/bootstrap?projectId=' + S.project.id); S.payments = d.payments; Object.assign(plotById(plotId), d.plots.find((p) => p.id === plotId)); emit('plot', plotId);
}
export async function delPayment(id, plotId) {
  await api.del('/payments/' + id); S.payments = S.payments.filter((p) => p.id !== id); Object.assign(plotById(plotId), await api.get('/plots/' + plotId)); emit('plot', plotId);
}

// status flows (reserve / book / sold ...) -----------------------------------
const buyerFields = (p) => [
  { name: 'name', label: 'Buyer name', value: p.buyer?.name, req: true }, { name: 'phone', label: 'Buyer phone', value: p.buyer?.phone, req: true },
  { name: 'email', label: 'Email', type: 'email', value: p.buyer?.email, full: true }];
export function statusFlow(id, target) {
  const p = plotById(id), d = derive(p); if (!canEdit()) return toast('Your role cannot change plot status', true);
  const buyer = (v) => ({ name: v.name, phone: v.phone, email: v.email || '' });
  const sp = S.users.filter((u) => u.role !== 'Viewer').map((u) => u.name);
  if (target === 'Available') return confirmBox(`Release Plot ${p.plotNumber}`, `Status goes back to <b>Available</b> and buyer details are cleared. Existing payment records are kept for your accounts.`, 'Release', async () => { await savePlot(id, { status: 'Available', buyer: null, sales: {} }); toast('Plot released'); });
  if (['Hold', 'Blocked'].includes(target)) return savePlot(id, { status: target }).then(() => toast(`Plot ${p.plotNumber} → ${target}`));
  const common = [{ name: 'discount', label: 'Discount (₹)', type: 'number', value: p.discount || 0 }, { name: 'salesPerson', label: 'Sales person', type: 'select', options: sp, value: p.sales?.salesPerson || S.user.name }];
  if (target === 'Under Negotiation') return modal({ title: `Negotiation · Plot ${p.plotNumber}`, fields: [...buyerFields(p), ...common], ok: 'Mark Under Negotiation', onOk: async (v) => { await savePlot(id, { status: target, buyer: buyer(v), discount: +v.discount, sales: { ...p.sales, salesPerson: v.salesPerson } }); toast('Plot under negotiation'); } });
  if (target === 'Reserved') return modal({ title: `Reserve Plot ${p.plotNumber}`, fields: [...buyerFields(p), { name: 'amount', label: 'Token amount (₹)', type: 'number', value: p.sales?.bookingAmount || 50000 }, ...common], ok: 'Reserve Plot',
    onOk: async (v) => { await savePlot(id, { status: 'Reserved', buyer: buyer(v), discount: +v.discount, sales: { ...p.sales, bookingDate: today(), bookingAmount: +v.amount, salesPerson: v.salesPerson } }); if (+v.amount > 0 && d.paid === 0) await addPayment(id, { amount: v.amount, paymentMethod: 'UPI', notes: 'Token amount' }); toast(`Plot ${p.plotNumber} reserved`); } });
  if (target === 'Booked') return modal({ title: `Book Plot ${p.plotNumber}`, fields: [...buyerFields(p), { name: 'amount', label: 'Booking amount (₹)', type: 'number', value: p.sales?.bookingAmount || Math.round(d.final * 0.1 / 1000) * 1000 }, { name: 'date', label: 'Booking date', type: 'date', value: p.sales?.bookingDate || today() }, ...common,
    { name: 'method', label: 'Payment method', type: 'select', options: ['UPI', 'Bank Transfer', 'Cheque', 'Cash', 'Card'] }], ok: 'Confirm Booking',
    onOk: async (v) => { await savePlot(id, { status: 'Booked', buyer: buyer(v), discount: +v.discount, wall: true, sales: { ...p.sales, bookingDate: v.date, bookingAmount: +v.amount, salesPerson: v.salesPerson } }); if (+v.amount > 0 && d.paid < +v.amount) await addPayment(id, { amount: +v.amount - d.paid, paymentMethod: v.method, paymentDate: v.date, notes: 'Booking amount' }); toast(`Plot ${p.plotNumber} booked · boundary wall added in 3D`); } });
  if (target === 'Sold') return modal({ title: `Mark Plot ${p.plotNumber} as Sold`, fields: [...buyerFields(p), { name: 'agreementDate', label: 'Agreement date', type: 'date', value: p.sales?.agreementDate || today() }, { name: 'saleDate', label: 'Sale date', type: 'date', value: p.sales?.saleDate || today() }, ...common,
    { name: 'house', label: 'Build in 3D', type: 'select', options: [['', 'Empty plot'], ['villa', 'Villa (2 floors)'], ['bungalow', 'Bungalow'], ['modern', 'Modern house']], value: p.house || 'villa' }, { name: 'wall', type: 'check', text: 'Boundary wall around plot', value: true, label: ' ' }], ok: 'Mark as Sold',
    onOk: async (v) => { await savePlot(id, { status: 'Sold', buyer: buyer(v), discount: +v.discount, house: v.house || null, wall: !!v.wall, sales: { ...p.sales, agreementDate: v.agreementDate, saleDate: v.saleDate, bookingDate: p.sales?.bookingDate || v.saleDate, salesPerson: v.salesPerson } }); toast(`Plot ${p.plotNumber} sold${v.house ? ' · house built in 3D' : ''}`); } });
}
export function editPlotModal(id) {
  const p = plotById(id); if (!canEdit()) return toast('Your role cannot edit plots', true);
  modal({ title: `Edit Plot ${p.plotNumber}`, wide: true, fields: [
    { name: 'plotNumber', label: 'Plot number', value: p.plotNumber }, { name: 'block', label: 'Block', value: p.block },
    { name: 'facing', label: 'Facing', type: 'select', options: ['North', 'South', 'East', 'West'], value: p.facing }, { name: 'roadFacing', label: 'Road facing', value: p.roadFacing },
    { name: 'pricePerSqFt', label: 'Rate (₹ / sq ft)', type: 'number', value: p.pricePerSqFt }, { name: 'discount', label: 'Discount (₹)', type: 'number', value: p.discount || 0 },
    { name: 'owner', label: 'Land owner', value: p.owner }, { name: 'corner', type: 'check', text: 'Corner plot', value: p.corner, label: 'Corner' },
    { name: 'house', label: 'House in 3D', type: 'select', options: [['', 'No house'], ['villa', 'Villa (2 floors)'], ['bungalow', 'Bungalow'], ['modern', 'Modern house']], value: p.house || '' },
    { name: 'wall', type: 'check', text: 'Boundary wall around plot', value: p.wall, label: 'Wall' }, { name: 'notes', label: 'Notes', type: 'textarea', value: p.notes, full: true }],
    onOk: async (v) => { await savePlot(id, { plotNumber: v.plotNumber, block: v.block, facing: v.facing, roadFacing: v.roadFacing, pricePerSqFt: +v.pricePerSqFt, discount: +v.discount, owner: v.owner, corner: v.corner, house: v.house || null, wall: v.wall, notes: v.notes }); toast('Plot updated'); } });
}

// ------------------------------------------------ layout editing (design) ----
export async function reloadLayoutData() {
  const d = await api.get('/bootstrap?projectId=' + S.project.id);
  Object.assign(S, { plots: d.plots, roads: d.roads, amenities: d.amenities, project: d.project, layouts: d.layouts, audit: d.audit });
}
const clone = (o) => JSON.parse(JSON.stringify(o));
async function bulk(label, ops, back) {
  await api.post('/bulk', { label, ops }); S.undo.push({ t: 'bulk', label, fwd: ops, back }); S.redo = [];
  await reloadLayoutData(); S.multi.clear(); S.sel = null; emit('plots');
}
const needAdmin = () => (isAdmin() ? true : (toast('Only Admin can change the layout design', true), false));
const roadRectOf = (r) => r.rect || E.roadRect(r);
// returns an error text when the rectangle collides with something (or leaves the land), else null
export function rectProblem(rect, ignore = []) {
  if (rect.x1 - rect.x0 < 8 || rect.y1 - rect.y0 < 8) return 'Plot would be smaller than 8 ft – too small';
  if (!E.rectInPoly(rect, S.project.boundary, 0)) return 'Plot would go outside the land boundary';
  const hit = S.plots.find((p) => !ignore.includes(p.id) && E.rectOverlap(rect, E.plotRect(p)));
  if (hit) return `Overlaps plot ${hit.plotNumber}`;
  if (S.roads.some((r) => E.rectOverlap(rect, roadRectOf(r)))) return 'Overlaps a road';
  if (S.amenities.some((a) => E.rectOverlap(rect, a.rect))) return 'Overlaps park / club / parking area';
  return null;
}
export async function setPlotRect(id, rect, quiet) {
  if (!needAdmin()) return false; const p = plotById(id);
  if (p.status !== 'Available') { toast(`Plot ${p.plotNumber} is ${p.status} – only Available plots can be reshaped`, true); return false; }
  const bad = rectProblem(rect, [id]); if (bad) { toast(bad, true); return false; }
  await savePlot(id, E.rectToPlotFields(p, rect)); emit('plots'); if (!quiet) toast(`${p.plotNumber}: ${num(S.plots.find((x) => x.id === id).area, 1)} sq ft`); return true;
}
export function resizeModal(id) {
  const p = plotById(id), r = E.plotRect(p); if (!needAdmin()) return;
  if (p.status !== 'Available') return toast('Only Available plots can be resized', true);
  modal({ title: `Resize plot ${p.plotNumber}`, html: `<p style="margin-top:0">Current size: <b>${p.width} × ${p.length} ft</b> (${num(p.area, 1)} sq ft). Edges grow towards the free side – choose which corner stays fixed.</p>`,
    fields: [{ name: 'w', label: 'East–West size (ft)', type: 'number', step: 'any', value: r1n(r.x1 - r.x0) }, { name: 'h', label: 'North–South size (ft)', type: 'number', step: 'any', value: r1n(r.y1 - r.y0) },
      { name: 'anchor', label: 'Keep fixed', type: 'select', options: [['sw', 'South-West corner'], ['se', 'South-East corner'], ['nw', 'North-West corner'], ['ne', 'North-East corner'], ['c', 'Centre']], full: true }], ok: 'Resize',
    onOk: async (v) => { const w = +v.w, h = +v.h, n = { ...r }; if (v.anchor === 'c') { const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; Object.assign(n, { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 }); } else { if (v.anchor.includes('w')) n.x1 = r.x0 + w; else n.x0 = r.x1 - w; if (v.anchor.includes('s')) n.y1 = r.y0 + h; else n.y0 = r.y1 - h; }
      const ok = await setPlotRect(id, n); return ok; } });
}
const r1n = (v) => Math.round(v * 100) / 100;
export function splitModal(id) {
  const p = plotById(id); if (!needAdmin()) return; if (p.status !== 'Available') return toast('Only Available plots can be split', true);
  const r = E.plotRect(p);
  modal({ title: `Split plot ${p.plotNumber}`, html: `<p style="margin-top:0">${num(p.area, 1)} sq ft · ${r1n(r.x1 - r.x0)} ft (E–W) × ${r1n(r.y1 - r.y0)} ft (N–S). The plot is cut into separate plots, each with its own number, price and status.</p>`,
    fields: [{ name: 'parts', label: 'Split into', type: 'select', options: [['2', '2 plots'], ['3', '3 plots'], ['4', '4 plots']] },
      { name: 'axis', label: 'Cut direction', type: 'select', options: [['x', 'Vertical line(s) – side by side (E–W)'], ['y', 'Horizontal line(s) – front / back (N–S)']], value: (p.facing === 'North' || p.facing === 'South') ? 'x' : 'y' },
      { name: 'ratio', label: 'Custom ratio (optional) e.g. 40:60', ph: 'equal parts', full: true }], ok: 'Split plot',
    onOk: async (v) => {
      const n = +v.parts; let fracs; if (v.ratio.trim()) { fracs = v.ratio.split(/[:,\/ ]+/).map(Number).filter((x) => x > 0); if (fracs.length !== n) { toast(`Ratio needs ${n} numbers`, true); return false; } }
      const parts = E.splitPlot(p, n, { axis: v.axis, fracs }).map((x) => ({ ...x, projectId: S.project.id })); const small = parts.find((x) => Math.min(x.width, x.length) < 12);
      if (small) toast(`Note: plot ${small.plotNumber} is only ${small.width} × ${small.length} ft – use Undo if this is too small`);
      await bulk(`Split plot ${p.plotNumber}`, [{ op: 'delete', col: 'plots', id: p.id }, ...parts.map((x) => ({ op: 'create', col: 'plots', doc: x }))], [...parts.map((x) => ({ op: 'delete', col: 'plots', id: x.id })), { op: 'create', col: 'plots', doc: clone(p) }]);
      toast(`Split into ${parts.map((x) => x.plotNumber).join(', ')}`); } });
}
export async function mergeSelected(ids) {
  if (!needAdmin()) return; const list = ids.map(plotById).filter(Boolean);
  if (list.length < 2) return toast('Select at least 2 plots (click plots in Edit mode)', true);
  const bad = list.find((p) => p.status !== 'Available'); if (bad) return toast(`Plot ${bad.plotNumber} is ${bad.status} – only Available plots can be merged`, true);
  const go = async (m) => {
    m.projectId = S.project.id; m.totalPrice = Math.round(m.area * m.pricePerSqFt); m.finalPrice = m.totalPrice;
    await bulk('Merge plots ' + list.map((p) => p.plotNumber).join(' + '), [...list.map((p) => ({ op: 'delete', col: 'plots', id: p.id })), { op: 'create', col: 'plots', doc: m }], [{ op: 'delete', col: 'plots', id: m.id }, ...list.map((p) => ({ op: 'create', col: 'plots', doc: clone(p) }))]);
    toast(`Merged into plot ${m.plotNumber} · ${num(m.area, 1)} sq ft`);
  };
  try { await go(E.mergePlots(list)); }
  catch (e) {
    if (e.code !== 'NOT_RECT') return toast(e.message, true);
    const m = E.mergePlots(list, true), sum = list.reduce((a, p) => a + p.area, 0), gap = m.area - sum, prob = rectProblem(E.plotRect(m), list.map((p) => p.id));
    if (prob) return toast('These plots cannot be merged into one rectangle: ' + prob, true);
    modal({ title: 'Merge into one plot?', html: `<p style="margin-top:0">The selected plots are not exactly side-by-side. Merging will create a single <b>${m.width} × ${m.length} ft</b> plot of <b>${num(m.area, 1)} sq ft</b>, absorbing <b>${num(gap, 1)} sq ft</b> of free space between them.</p>`, ok: 'Merge anyway', onOk: async () => { await go(m); } });
  }
}
export function deleteModal(ids) {
  if (!needAdmin()) return; const list = ids.map(plotById).filter(Boolean); const bad = list.find((p) => p.status !== 'Available'); if (bad) return toast(`Plot ${bad.plotNumber} is ${bad.status} – cannot be removed`, true);
  modal({ title: `Remove ${list.length} plot${list.length > 1 ? 's' : ''}`, html: `<p style="margin-top:0">${list.map((p) => p.plotNumber).join(', ')} · ${num(list.reduce((a, p) => a + p.area, 0), 1)} sq ft</p>`, fields: [{ name: 'mode', label: 'What happens to the land?', type: 'select', options: [['garden', 'Convert to a pocket garden'], ['parking', 'Convert to parking'], ['open', 'Leave as open land']], full: true }], ok: 'Remove',
    onOk: async (v) => { const am = v.mode === 'open' ? [] : list.map((p) => ({ id: E.uid('amn'), projectId: S.project.id, type: v.mode, name: v.mode === 'garden' ? 'Pocket Garden' : 'Parking', rect: E.plotRect(p), area: Math.round(p.area) }));
      await bulk('Remove plots ' + list.map((p) => p.plotNumber).join(', '), [...list.map((p) => ({ op: 'delete', col: 'plots', id: p.id })), ...am.map((a) => ({ op: 'create', col: 'amenities', doc: a }))], [...am.map((a) => ({ op: 'delete', col: 'amenities', id: a.id })), ...list.map((p) => ({ op: 'create', col: 'plots', doc: clone(p) }))]); toast('Removed ' + list.length + ' plot(s)'); } });
}
export function addPlotModal(rect) {
  if (!needAdmin()) return; const bad = rectProblem(rect); if (bad) return toast(bad, true);
  const c = E.rectCenter(rect), tpl = [...S.plots].sort((a, b) => { const da = E.rectCenter(E.plotRect(a)), db = E.rectCenter(E.plotRect(b)); return Math.hypot(da.x - c.x, da.y - c.y) - Math.hypot(db.x - c.x, db.y - c.y); })[0];
  if (!tpl) return toast('Generate a layout first', true);
  const f = E.rectToPlotFields(tpl, rect);
  modal({ title: 'Add new plot', html: `<p style="margin-top:0">${f.width} × ${f.length} ft · <b>${num(f.area, 1)} sq ft</b></p>`, fields: [{ name: 'no', label: 'Plot number', value: `N-${String(S.plots.length + 1).padStart(2, '0')}` }, { name: 'rate', label: 'Rate (₹/sq ft)', type: 'number', value: tpl.pricePerSqFt }, { name: 'facing', label: 'Facing', type: 'select', options: ['North', 'South', 'East', 'West'], value: tpl.facing }], ok: 'Add plot',
    onOk: async (v) => { const doc = { ...E.newPlotFrom({ ...tpl, facing: v.facing, pricePerSqFt: +v.rate }, rect, v.no), projectId: S.project.id, block: tpl.block }; await bulk('Add plot ' + v.no, [{ op: 'create', col: 'plots', doc }], [{ op: 'delete', col: 'plots', id: doc.id }]); toast('Plot ' + v.no + ' added'); } });
}
export function renumberModal() {
  if (!needAdmin()) return;
  modal({ title: 'Renumber plots', html: '<p style="margin-top:0">Re-assigns plot numbers in block / row order (useful after merging or splitting). Existing buyers and payments stay attached to their plots.</p>', fields: [{ name: 'scheme', label: 'Numbering', type: 'select', options: [['block', 'Block-wise (A-01, A-02 …)'], ['row', 'Row-wise'], ['sequential', 'Sequential (P-01 …)'], ['custom', 'Custom prefix']] }, { name: 'prefix', label: 'Prefix', value: 'P' }, { name: 'start', label: 'Start from', type: 'number', value: 1 }], ok: 'Renumber',
    onOk: async (v) => { const bi = new Map(), ri = new Map(); S.plots.forEach((p) => { if (!bi.has(p.blockKey)) bi.set(p.blockKey, bi.size); if (!ri.has(p.blockKey + '|' + p.rowKey)) ri.set(p.blockKey + '|' + p.rowKey, ri.size); });
      const list = clone(S.plots).sort((a, b) => bi.get(a.blockKey) - bi.get(b.blockKey) || ri.get(a.blockKey + '|' + a.rowKey) - ri.get(b.blockKey + '|' + b.rowKey) || (a.idx ?? 0) - (b.idx ?? 0) || E.plotRect(a).x0 - E.plotRect(b).x0 || E.plotRect(b).y0 - E.plotRect(a).y0);
      E.numberPlots(list, v.scheme, v.prefix, +v.start || 1); const fields = ['plotNumber', 'block', 'row'], pick = (p) => Object.fromEntries(fields.map((k) => [k, p[k]]));
      const ch = list.filter((n) => { const o = plotById(n.id); return fields.some((k) => o[k] !== n[k]); });
      await bulk('Renumber plots', ch.map((n) => ({ op: 'update', col: 'plots', id: n.id, doc: pick(n) })), ch.map((n) => ({ op: 'update', col: 'plots', id: n.id, doc: pick(plotById(n.id)) }))); toast(`${ch.length} plot numbers updated`); } });
}

// --------------------------------------------------------------- export ----
export function download(name, mime, content) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
export const toCSV = (rows) => rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
const tableHTML = (rows) => `<table border="1" cellspacing="0" cellpadding="5" style="border-collapse:collapse;font-family:Arial;font-size:12px"><thead><tr>${rows[0].map((h) => `<th style="background:#0d1b33;color:#fff">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export function exportRows(kind, title, rows) {
  const base = `${S.project.name.replace(/\W+/g, '_')}_${title.replace(/\W+/g, '_')}`;
  if (kind === 'csv') download(base + '.csv', 'text/csv;charset=utf-8', '﻿' + toCSV(rows));
  else if (kind === 'xls') download(base + '.xls', 'application/vnd.ms-excel', `<html><head><meta charset="utf-8"></head><body><h3>${esc(S.project.name)} – ${esc(title)}</h3>${tableHTML(rows)}</body></html>`);
  else { const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to export PDF', true); w.document.write(`<html><head><title>${esc(title)}</title><style>body{font-family:Arial;padding:24px}h2{margin:0 0 4px}p{color:#666;margin:0 0 14px}</style></head><body><h2>${esc(S.project.name)}</h2><p>${esc(title)} · ${new Date().toLocaleString('en-IN')} · ${esc(S.project.location?.address || '')}</p>${tableHTML(rows)}<script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); }
}
