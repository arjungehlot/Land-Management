// Shared application store (plain mutable state + subscribe) and all business actions.
// React components read S after calling useStore(); every mutation ends with notify().
import { useSyncExternalStore } from 'react';
import * as E from './engine.js';

export const S = { user: null, users: [], projects: [], project: null, plots: [], roads: [], amenities: [], features: [], leads: [], visits: [], payments: [], audit: [], layouts: [],
  sel: null, multi: new Set(), filter: {}, tool: 'select', ptab: 'details', undo: [], redo: [], toasts: [], modalCfg: null, config: { mapsKey: '' }, ready: false };

let ver = 0; const subs = new Set(); const bus = new EventTarget();
export const notify = () => { ver++; subs.forEach((f) => f()); };
export const useStore = () => { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver); return S; };
export const emit = (n, d) => { bus.dispatchEvent(new CustomEvent(n, { detail: d })); notify(); };
export const on = (n, f) => { const h = (e) => f(e.detail); bus.addEventListener(n, h); return () => bus.removeEventListener(n, h); };

// ------------------------------------------------------------- helpers ----
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inr = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
export const short = (n) => { n = n || 0; return n >= 1e7 ? '₹' + +(n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + +(n / 1e5).toFixed(2) + ' L' : inr(n); };
export const num = (n, d = 0) => (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: d });
export const fdate = (s) => (s ? new Date(s).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const today = () => new Date().toISOString().slice(0, 10);
export const initials = (n) => String(n || '?').split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase();

// ------------------------------------------------------------------ API ----
export async function req(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: { 'content-type': 'application/json', 'x-user-id': S.user?.id || '' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(url.startsWith('/ai') ? 60000 : 20000) });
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
  window.__projects = d.projects; Object.assign(S, { projects: d.projects, users: d.users, project: d.project, plots: d.plots, roads: d.roads, amenities: d.amenities, features: d.features, leads: d.leads, visits: d.visits, payments: d.payments, audit: d.audit, layouts: d.layouts });
  S.user = S.users.find((u) => u.id === (S.user?.id || localStorage.getItem('uid'))) || S.users[0];
  if (S.project) localStorage.setItem('pid', S.project.id);
  S.sel = null; S.multi = new Set(); S.undo = []; S.redo = []; S.filter = {}; notify();
}
export async function loadConfig() { try { S.config = await api.get('/config'); } catch { /* ignore */ } notify(); }
export async function refreshAudit() { S.audit = (await api.get('/bootstrap?projectId=' + S.project.id)).audit; notify(); }
export function setUser(id) { S.user = S.users.find((u) => u.id === id) || S.user; localStorage.setItem('uid', S.user.id); notify(); }

// --------------------------------------------------------------- toast ----
export function toast(msg, err = false) {
  const t = { id: Math.random().toString(36).slice(2), msg, err }; S.toasts = [...S.toasts, t]; notify();
  setTimeout(() => { S.toasts = S.toasts.filter((x) => x.id !== t.id); notify(); }, 3800);
}

// --------------------------------------------------------------- modal ----
// modal({ title, fields:[{name,label,type,value,options,full,req,ph,step,text}], html, ok, wide, onOk(values, close), extra })
export function modal(cfg) { S.modalCfg = cfg; notify(); return { close: closeModal }; }
export function closeModal() { S.modalCfg = null; notify(); }
export const confirmBox = (title, text, ok, fn) => modal({ title, html: text, ok, onOk: fn });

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
  notify(); return p;
}
export async function undoRedo(dir) {
  const from = dir === 'undo' ? S.undo : S.redo, to = dir === 'undo' ? S.redo : S.undo, e = from.pop(); if (!e) return toast('Nothing to ' + dir);
  if (e.t === 'plot') await savePlot(e.id, dir === 'undo' ? e.before : e.after, { undo: false });
  else if (e.t === 'bulk') { await api.post('/bulk', { label: (dir === 'undo' ? 'Undo: ' : 'Redo: ') + e.label, ops: dir === 'undo' ? e.back : e.fwd }); await reloadLayoutData(); S.multi.clear(); S.sel = null; notify(); }
  else if (e.t === 'feat') {
    const add = (e.op === 'add') === (dir === 'undo') ? false : true;
    if (add) { const d = await api.post('/features', e.doc); S.features.push(d); } else { await api.del('/features/' + e.doc.id); S.features = S.features.filter((x) => x.id !== e.doc.id); }
    notify();
  }
  to.push(e); toast((dir === 'undo' ? 'Undone' : 'Redone'));
}
export async function addFeature(type, x, y) {
  const d = await api.post('/features', { projectId: S.project.id, type, x, y }); S.features.push(d); S.undo.push({ t: 'feat', op: 'add', doc: d }); S.redo = []; notify(); toast(`${type === 'tree' ? 'Tree' : 'Building'} added`);
}
export async function delFeature(id) {
  const d = S.features.find((f) => f.id === id); await api.del('/features/' + id); S.features = S.features.filter((f) => f.id !== id); S.undo.push({ t: 'feat', op: 'del', doc: d }); S.redo = []; notify(); toast('Removed');
}
export async function addPayment(plotId, v) {
  await api.post('/payments', { projectId: S.project.id, plotId, amount: +v.amount, paymentDate: v.paymentDate || today(), paymentMethod: v.paymentMethod || 'UPI', reference: v.reference || '', notes: v.notes || '' });
  const d = await api.get('/bootstrap?projectId=' + S.project.id); S.payments = d.payments; Object.assign(plotById(plotId), d.plots.find((p) => p.id === plotId)); notify();
}
export async function delPayment(id, plotId) {
  await api.del('/payments/' + id); S.payments = S.payments.filter((p) => p.id !== id); Object.assign(plotById(plotId), await api.get('/plots/' + plotId)); notify();
}

// status flows (reserve / book / sold ...) -----------------------------------
export const DOMAINS = ['IT & Software', 'Healthcare', 'Education', 'Finance', 'Banking', 'Government', 'Defence', 'Legal', 'Construction', 'Design & Architecture', 'Business & Trade', 'Agriculture', 'Marketing', 'Hospitality', 'Media', 'Other'];
const buyerFields = (p) => [
  { name: 'name', label: 'Buyer name', value: p.buyer?.name, req: true }, { name: 'phone', label: 'Buyer phone', value: p.buyer?.phone, req: true },
  { name: 'occupation', label: 'Occupation / profession', value: p.buyer?.occupation, ph: 'e.g. Doctor, Software Engineer' }, { name: 'domain', label: 'Domain', type: 'select', options: DOMAINS, value: p.buyer?.domain || 'Other' },
  { name: 'email', label: 'Email', type: 'email', value: p.buyer?.email }, { name: 'city', label: 'Living in', value: p.buyer?.city, ph: 'City' }];
export function statusFlow(id, target) {
  const p = plotById(id), d = derive(p); if (!canEdit()) return toast('Your role cannot change plot status', true);
  const buyer = (v) => ({ name: v.name, phone: v.phone, email: v.email || '', occupation: v.occupation || '', domain: v.domain || 'Other', city: v.city || '' });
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
  await reloadLayoutData(); S.multi.clear(); S.sel = null; notify();
}
const needAdmin = () => (isAdmin() ? true : (toast('Only Admin can change the layout design', true), false));
const roadRectOf = (r) => r.rect || E.roadRect(r);
// returns an error text when the rectangle collides with something (or leaves the land), else null
export function rectProblem(rect, ignore = []) {
  if (rect.x1 - rect.x0 < 8 || rect.y1 - rect.y0 < 8) return 'Plot would be smaller than 8 ft – too small';
  { const cur = ignore.length === 1 ? plotById(ignore[0]) : null, o = cur && E.plotRect(cur), e = 0.05;   // making a plot smaller can never create a new overlap — always allowed
    if (o && rect.x0 >= o.x0 - e && rect.x1 <= o.x1 + e && rect.y0 >= o.y0 - e && rect.y1 <= o.y1 + e) return null; }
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
  await savePlot(id, E.rectToPlotFields(p, rect)); notify(); if (!quiet) toast(`${p.plotNumber}: ${num(S.plots.find((x) => x.id === id).area, 1)} sq ft`); return true;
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
// ---- move several plots together / close the gaps between selected plots ----
async function commitRects(label, list, rects) {
  const fix = (p, f) => { const m = { ...p, ...f }; return { ...f, totalPrice: Math.round(m.area * m.pricePerSqFt), finalPrice: Math.round(m.area * m.pricePerSqFt) - (m.discount || 0) }; };
  const fwd = [], back = [];
  for (const p of list) { const f = fix(p, E.rectToPlotFields(p, rects.get(p.id))), b = {}; for (const k in f) b[k] = clone(p[k] ?? null); fwd.push({ op: 'update', col: 'plots', id: p.id, doc: f }); back.push({ op: 'update', col: 'plots', id: p.id, doc: b }); }
  await bulk(label, fwd, back);
}
const movable = (ids) => { const all = ids.map(plotById).filter(Boolean), list = all.filter((p) => p.status === 'Available'); if (all.length - list.length) toast(`${all.length - list.length} sold / booked plot(s) are left where they are`); return list; };
export async function moveSelected(ids, dx, dy) {
  if (!needAdmin()) return false; const list = movable(ids); if (!list.length) return toast('Only Available plots can be moved', true), false;
  const rects = new Map(list.map((p) => { const r = E.plotRect(p); return [p.id, { x0: r.x0 + dx, x1: r.x1 + dx, y0: r.y0 + dy, y1: r.y1 + dy }]; }));
  const skip = ids.filter((i) => !list.some((p) => p.id === i));
  for (const p of list) {
    const n = rects.get(p.id), why = rectProblem({ x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 }, ids.filter((i) => !skip.includes(i)));
    const hit = !why && S.plots.find((q) => skip.includes(q.id) && E.rectOverlap({ x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 }, E.plotRect(q)));
    if (why || hit) { toast(`Cannot move – plot ${p.plotNumber}: ${why || 'overlaps plot ' + hit.plotNumber}`, true); return false; }
  }
  await commitRects(`Move ${list.length} plots`, list, rects); S.multi = new Set(list.map((p) => p.id)); notify(); return true;
}
// ---- auto-align: straighten the selected plots into neat, touching rows / columns ----
export async function alignPlots(ids) {
  if (!needAdmin()) return; const list = movable(ids); if (list.length < 2) return toast('Select at least 2 Available plots', true);
  const info = list.map((p) => {
    const c = E.plotCorners(p), d = (a, b) => Math.hypot(b.x - a.x, b.y - a.y), a0 = Math.abs(Math.atan2(c[1].y - c[0].y, c[1].x - c[0].x)) * 180 / Math.PI;
    let w = (d(c[0], c[1]) + d(c[3], c[2])) / 2, h = (d(c[1], c[2]) + d(c[0], c[3])) / 2; if (a0 > 45 && a0 < 135) [w, h] = [h, w];
    const xs = c.map((q) => q.x), ys = c.map((q) => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { p, w, h, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, x0, y0 };
  });
  const med = (a) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const xs = info.map((i) => i.cx), ys = info.map((i) => i.cy), spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
  const tall = spanY >= spanX, tolBase = med(info.map((i) => (tall ? i.w : i.h)));
  // group plots into columns (tall selection) or rows (wide selection)
  const key = tall ? 'cx' : 'cy', groups = []; [...info].sort((a, b) => a[key] - b[key]).forEach((i) => { const g = groups.find((x) => Math.abs(x.c - i[key]) < tolBase * 0.6); if (g) { g.m.push(i); g.c = g.m.reduce((a, q) => a + q[key], 0) / g.m.length; } else groups.push({ c: i[key], m: [i] }); });
  const rects = new Map();
  for (const g of groups) {
    const size = med(g.m.map((i) => (tall ? i.w : i.h))), r2 = (v) => Math.round(v * 2) / 2;
    if (tall) { const x0 = r2(med(g.m.map((i) => i.cx - size / 2))); let y = Math.min(...g.m.map((i) => i.y0)); g.m.sort((a, b) => a.cy - b.cy).forEach((i) => { const h = r2(i.h); rects.set(i.p.id, { x0, x1: x0 + r2(size), y0: y, y1: y + h }); y += h; }); }
    else { const y0 = r2(med(g.m.map((i) => i.cy - size / 2))); let x = Math.min(...g.m.map((i) => i.x0)); g.m.sort((a, b) => a.cx - b.cx).forEach((i) => { const w = r2(i.w); rects.set(i.p.id, { x0: x, x1: x + w, y0, y1: y0 + r2(size) }); x += w; }); }
  }
  const skip = ids.filter((i) => !list.some((p) => p.id === i)), bad = [], good = new Map(), shrink = (n) => ({ x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 });
  for (const p of list) {
    const n = rects.get(p.id), t = shrink(n), why = rectProblem(t, ids.filter((i) => !skip.includes(i))) || ((q) => q && 'overlaps plot ' + q.plotNumber)(S.plots.find((q) => skip.includes(q.id) && E.rectOverlap(t, E.plotRect(q))));
    if (why) bad.push(`${p.plotNumber}: ${why}`); else good.set(p.id, n);
  }
  const okList = list.filter((p) => good.has(p.id)); if (!okList.length) return toast(`Could not align – ${bad[0]}`, true);
  await commitRects(`Align ${okList.length} plots`, okList, good); S.multi = new Set(ids); notify();
  toast(`${okList.length} plots aligned in ${groups.length} ${tall ? 'column' : 'row'}${groups.length > 1 ? 's' : ''}${bad.length ? ` · ${bad.length} left as they were (${bad[0]})` : ''}`);
}
export async function closeGaps(ids, anchor = 'sw') {
  if (!needAdmin()) return; const list = movable(ids); if (list.length < 2) return toast('Select at least 2 Available plots', true);
  const orig = new Map(list.map((p) => [p.id, E.plotRect(p)])), rects = new Map(list.map((p) => [p.id, { ...orig.get(p.id) }])), EPS = 0.6, skip = ids.filter((i) => !list.some((p) => p.id === i));
  const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1e-6, Math.min(a1 - a0, b1 - b0));
  const ok = (n) => { const t = { x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 }; return !rectProblem(t, ids.filter((i) => !skip.includes(i))) && !S.plots.some((q) => skip.includes(q.id) && E.rectOverlap(t, E.plotRect(q))); };
  let moved = 0;
  const pass = (lo, hi, plo, phi, fromLow) => {
    const order = [...list].sort((p, q) => (fromLow ? 1 : -1) * (orig.get(p.id)[lo] - orig.get(q.id)[lo]));
    for (const p of order) {
      const o = orig.get(p.id); let par = null;
      for (const q of list) { if (q === p) continue; const t = orig.get(q.id), side = fromLow ? o[lo] - t[hi] : t[lo] - o[hi]; if (side < -EPS || ov(o[plo], o[phi], t[plo], t[phi]) <= 0.5) continue; if (!par || side < par.side) par = { q, side }; }
      if (!par) continue; const cur = rects.get(p.id), pr = rects.get(par.q.id), len = cur[hi] - cur[lo], n = { ...cur };
      if (fromLow) { n[lo] = pr[hi]; n[hi] = n[lo] + len; } else { n[hi] = pr[lo]; n[lo] = n[hi] - len; }
      if (Math.abs(n[lo] - cur[lo]) < 0.01) continue;
      const bad = list.some((q) => q !== p && E.rectOverlap({ x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 }, rects.get(q.id)));
      if (!bad && ok(n)) { rects.set(p.id, n); moved++; }
    }
  };
  pass('x0', 'x1', 'y0', 'y1', anchor.includes('w')); pass('y0', 'y1', 'x0', 'x1', anchor.includes('s'));
  const ch = list.filter((p) => { const a = orig.get(p.id), b = rects.get(p.id); return Math.abs(a.x0 - b.x0) > 0.01 || Math.abs(a.y0 - b.y0) > 0.01; });
  if (!ch.length) return toast('No gaps to remove between these plots');
  await commitRects(`Remove gaps (${ch.length} plots)`, ch, rects); S.multi = new Set(ids); notify(); toast(`Gaps removed – ${ch.length} plots moved`);
}

// set the same size on every selected plot (blank field = keep that side as it is)
export function bulkResizeModal(ids) {
  if (!needAdmin()) return; const all = ids.map(plotById).filter(Boolean), list = all.filter((p) => p.status === 'Available');
  if (!list.length) return toast('Only Available plots can be resized', true);
  const skippedSold = all.length - list.length, ex = E.plotRect(list[0]);
  modal({ title: `Set size · ${list.length} plots`, html: `<p style="margin-top:0">The size you enter is applied to <b>all ${list.length} selected plots</b> (e.g. 30 × 50). Leave a box empty to keep that side unchanged.${skippedSold ? `<br><span style="color:#b45309">${skippedSold} sold / booked plot(s) are skipped.</span>` : ''}</p>`,
    fields: [{ name: 'w', label: 'Width (ft)', type: 'number', step: 'any', ph: 'keep' }, { name: 'h', label: 'Length / depth (ft)', type: 'number', step: 'any', ph: 'keep' },
      { name: 'mode', label: 'Width and length mean', type: 'select', value: 'face', options: [['face', 'Width across the road side · length = depth (by facing)'], ['plan', 'Width = East–West · length = North–South (as on plan)']], full: true },
      { name: 'anchor', label: 'Keep fixed', type: 'select', value: 'sw', options: [['sw', 'South-West corner'], ['se', 'South-East corner'], ['nw', 'North-West corner'], ['ne', 'North-East corner'], ['c', 'Centre']], full: true },
      { name: 'pack', label: 'Neighbouring plots', type: 'select', value: '1', options: [['1', 'Move together – no gaps appear (recommended)'], ['0', 'Leave every plot where it is']], full: true }], ok: 'Apply to all',
    onOk: async (v) => {
      v.anchor = v.anchor || 'sw'; v.mode = v.mode || 'face'; const W = v.w === '' ? null : +v.w, H = v.h === '' ? null : +v.h; if ((W === null && H === null) || (W !== null && !(W >= 8)) || (H !== null && !(H >= 8))) { toast('Enter a size of at least 8 ft', true); return false; }
      const rects = new Map(), bad = [];
      for (const p of list) {
        const r = E.plotRect(p), ew = r.x1 - r.x0, ns = r.y1 - r.y0, wFace = p.facing === 'North' || p.facing === 'South';
        let nw = ew, nh = ns;
        if (v.mode === 'plan') { if (W !== null) nw = W; if (H !== null) nh = H; } else if (wFace) { if (W !== null) nw = W; if (H !== null) nh = H; } else { if (W !== null) nh = W; if (H !== null) nw = H; }
        const n = { ...r };
        if (v.anchor === 'c') { const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; Object.assign(n, { x0: cx - nw / 2, x1: cx + nw / 2, y0: cy - nh / 2, y1: cy + nh / 2 }); }
        else { if (v.anchor.includes('w')) n.x1 = r.x0 + nw; else n.x0 = r.x1 - nw; if (v.anchor.includes('s')) n.y1 = r.y0 + nh; else n.y0 = r.y1 - nh; }
        rects.set(p.id, n);
      }
      if (v.pack !== '0' && v.anchor !== 'c') {
        // each plot follows its nearest neighbour on the fixed side, keeping the gap it had before (roads / walkways stay), so shrinking never opens new gaps
        const orig = new Map(list.map((p) => [p.id, E.plotRect(p)])), EPS = 0.6;
        const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1e-6, Math.min(a1 - a0, b1 - b0));
        const pass = (lo, hi, plo, phi, fromLow) => {
          const order = [...list].sort((p, q) => (fromLow ? 1 : -1) * (orig.get(p.id)[lo] - orig.get(q.id)[lo]));
          for (const p of order) {
            const o = orig.get(p.id); let par = null, best = 0;
            for (const q of list) { if (q === p) continue; const t = orig.get(q.id), side = fromLow ? o[lo] - t[hi] : t[lo] - o[hi]; if (side < -EPS || side > 4) continue; /* only follow touching plots, never across a road */ const k = ov(o[plo], o[phi], t[plo], t[phi]); if (k <= 0.5) continue; if (!par || side < par.side - 0.01 || (Math.abs(side - par.side) <= 0.01 && k > best)) { par = { q, side }; best = k; } }
            if (!par) continue; const r = rects.get(p.id), pr = rects.get(par.q.id), len = r[hi] - r[lo], gap = Math.max(0, par.side);
            if (fromLow) { r[lo] = pr[hi] + gap; r[hi] = r[lo] + len; } else { r[hi] = pr[lo] - gap; r[lo] = r[hi] - len; }
          }
        };
        pass('x0', 'x1', 'y0', 'y1', v.anchor.includes('w'));
        pass('y0', 'y1', 'x0', 'x1', v.anchor.includes('s'));
      }
      const e = 0.05, inside = (n, o) => n.x0 >= o.x0 - e && n.x1 <= o.x1 + e && n.y0 >= o.y0 - e && n.y1 <= o.y1 + e;
      for (const p of list) {
        const n = rects.get(p.id); let why = null;
        if (!inside(n, E.plotRect(p))) { why = rectProblem({ x0: n.x0 + 0.1, x1: n.x1 - 0.1, y0: n.y0 + 0.1, y1: n.y1 - 0.1 }, ids); /* 0.1 ft tolerance: plots touching a road edge are valid */ if (!why) { const o = list.find((q) => q.id !== p.id && rects.has(q.id) && E.rectOverlap(n, rects.get(q.id))); if (o) why = `Overlaps plot ${o.plotNumber}`; } }
        if (why) bad.push(`${p.plotNumber}: ${why}`);
      }
      const okList = list.filter((p) => !bad.some((b) => b.startsWith(p.plotNumber + ':')));
      if (!okList.length) { toast(`Nothing resized – ${bad[0]}`, true); return false; }
      const fix = (p, f) => { const m = { ...p, ...f }; return { ...f, totalPrice: Math.round(m.area * m.pricePerSqFt), finalPrice: Math.round(m.area * m.pricePerSqFt) - (m.discount || 0) }; };
      const fwd = [], back = [];
      for (const p of okList) { const f = fix(p, E.rectToPlotFields(p, rects.get(p.id))), b = {}; for (const k in f) b[k] = clone(p[k] ?? null); fwd.push({ op: 'update', col: 'plots', id: p.id, doc: f }); back.push({ op: 'update', col: 'plots', id: p.id, doc: b }); }
      await bulk(`Set size on ${okList.length} plots`, fwd, back);
      toast(`${okList.length} plots resized${bad.length ? ` · ${bad.length} skipped (${bad[0]}${bad.length > 1 ? '…' : ''})` : ''}`, bad.length > 0 && okList.length === 0);
    } });
}
export function splitModal(id) {
  const p = plotById(id); if (!needAdmin()) return; if (p.status !== 'Available') return toast('Only Available plots can be split', true);
  const r = E.plotRect(p);
  modal({ title: `Split plot ${p.plotNumber}`, html: `<p style="margin-top:0">${num(p.area, 1)} sq ft · ${r1n(r.x1 - r.x0)} ft (E–W) × ${r1n(r.y1 - r.y0)} ft (N–S). The plot is cut into separate plots, each with its own number, price and status.</p>`,
    fields: [{ name: 'parts', label: 'Split into (number of plots, 2–60)', type: 'number', step: '1', value: 2 },
      { name: 'axis', label: 'Cut direction', type: 'select', options: [['x', 'Vertical line(s) – side by side (E–W)'], ['y', 'Horizontal line(s) – front / back (N–S)']], value: (p.facing === 'North' || p.facing === 'South') ? 'x' : 'y' },
      { name: 'ratio', label: 'Custom ratio (optional) e.g. 40:60', ph: 'equal parts', full: true }], ok: 'Split plot',
    onOk: async (v) => {
      const n = Math.round(+v.parts); if (!(n >= 2 && n <= 60)) { toast('Enter a number between 2 and 60', true); return false; } let fracs; if (v.ratio.trim()) { fracs = v.ratio.split(/[:,\/ ]+/).map(Number).filter((x) => x > 0); if (fracs.length !== n) { toast(`Ratio needs ${n} numbers`, true); return false; } }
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
  const c = E.rectCenter(rect); let tpl = [...S.plots].sort((a, b) => { const da = E.rectCenter(E.plotRect(a)), db = E.rectCenter(E.plotRect(b)); return Math.hypot(da.x - c.x, da.y - c.y) - Math.hypot(db.x - c.x, db.y - c.y); })[0];
  if (!tpl) tpl = { projectId: S.project.id, block: 'A', row: 'A', facing: 'North', roadFacing: 'main', corner: false, owner: S.project.owner || '', pricePerSqFt: +(S.project.settings?.basePrice) || 1850 };   // first plot of an empty land: start from project defaults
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
