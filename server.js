// Zero-dependency Node.js server:  static files + REST API with JSON-file persistence.
//   node server.js        ->  http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed } from './seed.js';
import { uid } from './src/lib/engine.js';
import { loadEnv, aiEnabled, aiModel, TASKS, readLabels } from './ai.js';
import { importPdf } from './pdfImport.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist'), LEGACY = path.join(ROOT, 'legacy'), DATA = path.join(ROOT, 'data'), DB_FILE = path.join(DATA, 'db.json'), UP = path.join(DATA, 'uploads');
loadEnv(ROOT);
const PORT = process.env.PORT || 3000;
const CFG_FILE = path.join(DATA, 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')); } catch { return {}; } };
const pubDir = () => (fs.existsSync(path.join(DIST, 'index.html')) ? DIST : LEGACY);
fs.mkdirSync(UP, { recursive: true });

// ------------------------------------------------------------------ DB ----
let db;
const COLS = ['projects', 'plots', 'roads', 'amenities', 'features', 'leads', 'visits', 'payments', 'users', 'layouts', 'audit'];
function load() {
  let raw = null; try { raw = fs.readFileSync(DB_FILE, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') { console.error('✗ Cannot read ' + DB_FILE + ': ' + e.message + ' – refusing to start so your data is not overwritten'); process.exit(1); } }
  if (raw === null) { db = buildSeed(); save(true); console.log('✓ Demo project "Green Valley Residency" created'); }
  else { try { db = JSON.parse(raw); } catch (e) { const bad = DB_FILE + '.corrupt-' + Date.now(); fs.writeFileSync(bad, raw); console.error('✗ db.json is damaged (' + e.message + '). A copy was kept as ' + bad); try { db = JSON.parse(fs.readFileSync(DB_FILE + '.bak', 'utf8')); console.error('  → restored from db.json.bak'); } catch { console.error('  → no usable backup, refusing to start'); process.exit(1); } } }
  COLS.forEach((c) => (db[c] ||= []));
  ensureOccupations();
}
// every buyer gets a profession + domain (shown to neighbours); older data is upgraded deterministically
const JOBS = [['Software Engineer', 'IT & Software'], ['Doctor', 'Healthcare'], ['Chartered Accountant', 'Finance'], ['School Teacher', 'Education'], ['Civil Engineer', 'Construction'], ['Bank Manager', 'Banking'], ['Advocate', 'Legal'], ['Business Owner', 'Business & Trade'], ['Government Officer', 'Government'], ['Army Officer', 'Defence'], ['Professor', 'Education'], ['Architect', 'Design & Architecture'], ['Pharmacist', 'Healthcare'], ['Farmer & Agri-entrepreneur', 'Agriculture'], ['Marketing Manager', 'Marketing'], ['Data Analyst', 'IT & Software'], ['Dentist', 'Healthcare'], ['Hotel Manager', 'Hospitality'], ['Electrical Contractor', 'Construction'], ['Journalist', 'Media']];
const CITY = ['Lucknow', 'Kanpur', 'Delhi NCR', 'Pune', 'Bengaluru', 'Jaipur', 'Noida', 'Prayagraj'];
const hashStr = (t) => [...String(t)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function ensureOccupations() {
  let ch = false;
  for (const p of db.plots) if (p.buyer && p.buyer.name && !p.buyer.occupation) { const h = hashStr(p.buyer.name), j = JOBS[h % JOBS.length]; p.buyer.occupation = j[0]; p.buyer.domain = j[1]; p.buyer.city ||= CITY[(h >> 3) % CITY.length]; ch = true; }
  if (ch && db.plots.length) save(true);
}
let timer = null;
function save(now = false) {
  const w = () => {
    timer = null; const tmp = DB_FILE + '.tmp', json = JSON.stringify(db);
    for (let i = 0; i < 5; i++) {   // Windows can briefly lock the file (antivirus / OneDrive / indexer): retry instead of crashing
      try { fs.writeFileSync(tmp, json); if (fs.existsSync(DB_FILE)) { try { fs.copyFileSync(DB_FILE, DB_FILE + '.bak'); } catch { /* ignore */ } } fs.renameSync(tmp, DB_FILE); return; }
      catch (e) { if (i === 4) { console.error('✗ SAVE FAILED: ' + e.message); try { fs.writeFileSync(DB_FILE, json); return; } catch (e2) { console.error('✗ SAVE FAILED AGAIN: ' + e2.message); } } else { const t = Date.now(); while (Date.now() - t < 60) { /* wait */ } } }
    }
  };
  if (now) return w();
  clearTimeout(timer); timer = setTimeout(w, 150);
}
const flush = () => { if (timer) { clearTimeout(timer); try { save(true); } catch { /* ignore */ } } };
process.on('SIGINT', () => { flush(); process.exit(0); }); process.on('SIGTERM', () => { flush(); process.exit(0); }); process.on('exit', flush);
load();

// ---------------------------------------------------------------- RBAC ----
const WRITE = ['Super Admin', 'Admin', 'Sales Manager', 'Sales Executive'], ADMIN = ['Super Admin', 'Admin'];
const ADMIN_COLS = ['projects', 'users', 'roads', 'amenities', 'layouts'];
function who(req) { const u = db.users.find((x) => x.id === req.headers['x-user-id']); return u || { id: 'anon', name: 'Anonymous', role: 'Viewer' }; }
function can(user, method, col) {
  if (method === 'GET') return true;
  if (ADMIN_COLS.includes(col) || method === 'DELETE') return ADMIN.includes(user.role) || (method === 'DELETE' && ['leads', 'visits', 'features', 'payments'].includes(col) && user.role === 'Sales Manager');
  return WRITE.includes(user.role);
}

// --------------------------------------------------------------- audit ----
const TRACK = ['status', 'pricePerSqFt', 'discount', 'finalPrice', 'house', 'wall', 'plotNumber', 'area', 'owner'];
function log(user, action, entity, doc, changes = []) {
  db.audit.push({ id: uid('aud'), at: new Date().toISOString(), user: user.name, role: user.role, action, entity, entityId: doc.id, label: doc.plotNumber || doc.name || doc.customer || doc.id, changes });
  if (db.audit.length > 3000) db.audit.splice(0, db.audit.length - 3000);
}
function diff(a, b) {
  const out = [];
  for (const k of TRACK) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push({ field: k, old: a[k] ?? null, new: b[k] ?? null });
  if ((a.buyer?.name || null) !== (b.buyer?.name || null)) out.push({ field: 'buyer', old: a.buyer?.name || null, new: b.buyer?.name || null });
  return out;
}

// ------------------------------------------------------------- helpers ----
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = (req, lim = 15e6) => new Promise((ok, no) => { let n = 0; const c = []; req.on('data', (d) => { n += d.length; if (n > lim) { no(new Error('Payload too large')); req.destroy(); } else c.push(d); }); req.on('end', () => { try { ok(c.length ? JSON.parse(Buffer.concat(c).toString()) : {}); } catch { no(new Error('Invalid JSON')); } }); });
const clean = (v) => { if (typeof v === 'string') return v.replace(/[<>]/g, '').slice(0, 2000); if (Array.isArray(v)) return v.map(clean); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])); return v; };
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const strip = (p, share) => ({ ...p, buyer: share && p.buyer ? { name: p.buyer.name.split(' ')[0] + ' ' + (p.buyer.name.split(' ')[1] || '').charAt(0) + '.', occupation: p.buyer.occupation, domain: p.buyer.domain, city: p.buyer.city } : null, sales: {}, payment: null, documents: [], owner: undefined, notes: undefined });

const PROJECT_COLS = ['plots', 'roads', 'amenities', 'features', 'leads', 'visits', 'payments', 'layouts'];
function bootstrap(pid) {
  const project = db.projects.find((p) => p.id === pid) || db.projects.find((p) => p.status !== 'archived') || db.projects[0];
  const out = { projects: db.projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug, status: p.status, boundary: p.boundary, geo: p.location?.geo || null, totalArea: p.totalArea })), users: db.users, project: project || null, audit: db.audit.slice(-300).reverse() };
  PROJECT_COLS.forEach((c) => (out[c] = project ? db[c].filter((x) => x.projectId === project.id) : []));
  out.layouts = out.layouts.map(({ data, ...m }) => m);
  return out;
}
function snapshot(pid, name, user) {
  const pr = db.projects.find((p) => p.id === pid);
  const data = { plots: db.plots.filter((x) => x.projectId === pid), roads: db.roads.filter((x) => x.projectId === pid), amenities: db.amenities.filter((x) => x.projectId === pid), layout: pr.layout, boundary: pr.boundary };
  const v = { id: uid('lay'), projectId: pid, name, createdAt: new Date().toISOString(), createdBy: user.name, score: pr.layout?.score ?? null, stats: pr.layout?.stats ?? null, plotCount: data.plots.length, sold: data.plots.filter((p) => p.status === 'Sold').length, data: JSON.parse(JSON.stringify(data)) };
  db.layouts.push(v); return v;
}
// plots that carry sales activity: replacing the layout would drop them (their payments / leads / visits would be left pointing at nothing)
function committedOf(pid) { return db.plots.filter((x) => x.projectId === pid && x.status !== 'Available'); }
function lossGuard(res, pid, body) {
  const c = committedOf(pid); if (!c.length || body.confirmReplace === true) return false;
  const ids = new Set(c.map((x) => x.id)), paid = db.payments.filter((p) => ids.has(p.plotId)).reduce((a, p) => a + Number(p.amount || 0), 0);
  send(res, 409, { error: `${c.length} plot(s) with sales activity would be reset to Available`, code: 'COMMITTED', committed: c.length, paid }); return true;
}
function replaceLayout(pid, d) {
  for (const c of ['plots', 'roads', 'amenities']) db[c] = db[c].filter((x) => x.projectId !== pid).concat((d[c] || []).map((x) => ({ ...x, projectId: pid })));
  const pr = db.projects.find((p) => p.id === pid); if (d.layout) pr.layout = d.layout; if (d.boundary) pr.boundary = d.boundary; pr.updatedAt = new Date().toISOString();
}
function syncPaid(plotId) {
  const pl = db.plots.find((p) => p.id === plotId); if (!pl) return;
  pl.payment = { ...(pl.payment || {}), paid: db.payments.filter((p) => p.plotId === plotId).reduce((s, p) => s + Number(p.amount || 0), 0) };
}

// ------------------------------------------------- nearby places (OSM) ----
const AI_HITS = new Map(), NB = new Map(), UA = { 'User-Agent': 'PlotWise-LandManagement/2.0 (self-hosted)' };
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
async function nearbyElements(lat, lng, r) {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)},${r}`, hit = NB.get(key); if (hit && Date.now() - hit.t < 864e5) return hit.v;
  const a = `(around:${r},${lat},${lng})`, nm = '["name"]';
  const q = `[out:json][timeout:20];(nwr["amenity"~"^(school|college|university|hospital|marketplace|bus_station)$"]${nm}${a};nwr["amenity"="clinic"]["healthcare"]${nm}${a};nwr["shop"~"^(mall|supermarket)$"]${nm}${a};nwr["railway"="station"]${nm}${a};nwr["tourism"~"^(attraction|museum|zoo)$"]${nm}${a};nwr["historic"]${nm}${a};nwr["leisure"="park"]${nm}${a};nwr["amenity"="place_of_worship"]["wikidata"]${nm}${a};nwr["aeroway"="aerodrome"]${nm}(around:25000,${lat},${lng}););out center tags 400;`;
  let v = null;
  for (const ep of OVERPASS) {
    try { const rs = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...UA }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(22000) }); if (!rs.ok) continue; const j = await rs.json(); if (j.elements) { v = j.elements; break; } } catch {}
  }
  if (!v) {   // fallback: Nominatim keyword search around the point (slower, fewer results)
    const d = r / 111000, vb = `${lng - d},${lat + d},${lng + d},${lat - d}`; v = [];
    for (const [qq, k] of [['school', 'amenity'], ['college', 'amenity'], ['hospital', 'amenity'], ['mall', 'shop'], ['railway station', 'railway'], ['tourist attraction', 'tourism']]) {
      try { const rs = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&bounded=1&viewbox=${vb}&q=${encodeURIComponent(qq)}`, { headers: UA, signal: AbortSignal.timeout(10000) }); if (!rs.ok) continue; for (const x of await rs.json()) v.push({ type: 'node', id: x.place_id, lat: +x.lat, lon: +x.lon, tags: { name: (x.name || x.display_name.split(',')[0]), [x.category || k]: x.type } }); } catch {}
      await new Promise((ok) => setTimeout(ok, 1100));
    }
    if (!v.length) throw new Error('Could not reach the OpenStreetMap places service. Check the internet connection of the server.');
  }
  NB.set(key, { t: Date.now(), v }); return v;
}

const aiRate = (id) => { const now = Date.now(), h = (AI_HITS.get(id) || []).filter((t) => now - t < 60000); if (h.length >= 40) return false; h.push(now); AI_HITS.set(id, h); return true; };
// ----------------------------------------------------------------- API ----
async function api(req, res, url) {
  const user = who(req), m = req.method, seg = url.pathname.split('/').filter(Boolean).slice(1); // after 'api'
  if (m === 'POST' && seg[0] === 'import' && seg[1] === 'pdf') {   // raw PDF bytes in, plots out (admin only)
    if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Only Admin can import a layout' });
    const chunks = []; let n = 0; for await (const d of req) { n += d.length; if (n > 80e6) return send(res, 413, { error: 'PDF is larger than 80 MB' }); chunks.push(d); }
    const buf = Buffer.concat(chunks); if (buf.slice(0, 5).toString() !== '%PDF-') return send(res, 400, { error: 'That file is not a PDF' });
    try { return send(res, 200, await importPdf(buf)); } catch (e) { return send(res, e.status || 500, { error: e.status ? e.message : 'Could not read this PDF: ' + e.message }); }
  }
  if (m === 'POST' && seg[0] === 'import' && seg[1] === 'labels') {   // one picture tile in, plot numbers out (AI vision; key stays on the server)
    if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Only Admin can import a layout' });
    if (!aiEnabled()) return send(res, 503, { error: 'AI is not set up. Add AI_API_KEY to the .env file and restart the server.' });
    if (!aiRate(user.id)) return send(res, 429, { error: 'Too many AI requests. Wait a minute and try again.' });
    const chunks = []; let n = 0; for await (const d of req) { n += d.length; if (n > 8e6) return send(res, 413, { error: 'Tile is larger than 8 MB' }); chunks.push(d); }
    const buf = Buffer.concat(chunks), mime = buf[0] === 0xff ? 'image/jpeg' : buf[1] === 0x50 ? 'image/png' : null; if (!mime) return send(res, 400, { error: 'Not a JPEG/PNG tile' });
    try { return send(res, 200, { labels: await readLabels(buf, mime) }); } catch (e) { return send(res, e.status || 502, { error: e.message }); }
  }
  const body = ['POST', 'PUT', 'PATCH'].includes(m) ? clean(await readBody(req)) : {};
  const [a, b, c] = seg;

  // ---- public (no login; private buyer data stripped)
  if (a === 'public') {
    const p = db.projects.find((x) => x.slug === b && x.status !== 'archived'); if (!p) return send(res, 404, { error: 'Project not found' });
    if (c === 'callback' && m === 'POST') {
      const lead = { id: uid('lead'), projectId: p.id, name: body.name || 'Website visitor', phone: body.phone || '', email: body.email || '', interestedPlot: body.plotId || null, budget: 0, status: 'New', source: 'Public Link', followUp: new Date().toISOString().slice(0, 10), notes: body.message || (body.visitDate ? `Site visit request ${body.visitDate}` : 'Callback request'), createdAt: new Date().toISOString() };
      db.leads.push(lead);
      if (body.visitDate) db.visits.push({ id: uid('visit'), projectId: p.id, customer: lead.name, plotId: body.plotId || null, date: body.visitDate, time: body.visitTime || '11:00', salesPerson: 'Unassigned', status: 'Scheduled', notes: 'Requested via public link' });
      log({ name: 'Public visitor', role: 'Public' }, 'Callback / visit request', 'lead', lead); save(); return send(res, 201, { ok: true });
    }
    return send(res, 200, { project: { ...p, owner: undefined, createdBy: undefined }, plots: db.plots.filter((x) => x.projectId === p.id).map((x) => strip(x, p.settings?.shareNeighbours)), roads: db.roads.filter((x) => x.projectId === p.id), amenities: db.amenities.filter((x) => x.projectId === p.id), features: db.features.filter((x) => x.projectId === p.id) });
  }

  if (a === 'ai' && m === 'GET') return send(res, 200, { enabled: aiEnabled(), model: aiEnabled() ? aiModel() : null });
  if (a === 'ai' && m === 'POST') {
    if (!TASKS[b]) return send(res, 404, { error: 'Unknown AI task' });
    const now = Date.now(), hist = (AI_HITS.get(user.id) || []).filter((t) => now - t < 60000); if (hist.length >= 40) return send(res, 429, { error: 'Too many AI requests – wait a minute.' }); hist.push(now); AI_HITS.set(user.id, hist);
    try { const out = await TASKS[b](body); log(user, 'AI: ' + b, 'ai', { id: b }); return send(res, 200, out); } catch (e) { return send(res, e.status || 500, { error: e.message || 'AI failed' }); }
  }
  if (a === 'nearby' && m === 'GET') {
    const lat = +url.searchParams.get('lat'), lng = +url.searchParams.get('lng'), r = Math.min(8000, Math.max(500, +url.searchParams.get('r') || 4500));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return send(res, 400, { error: 'lat/lng required' });
    try { return send(res, 200, { elements: await nearbyElements(lat, lng, r) }); } catch (e) { return send(res, 502, { error: e.message || 'Places service unavailable' }); }
  }
  if (a === 'config' && m === 'GET') { const c = readCfg(); return send(res, 200, { aiEnabled: aiEnabled(), mapsKey: process.env.GOOGLE_MAPS_API_KEY || c.mapsKey || '', mapsFromEnv: !!process.env.GOOGLE_MAPS_API_KEY }); }
  if (a === 'config' && m === 'POST') { if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Admin only' }); fs.writeFileSync(CFG_FILE, JSON.stringify({ ...readCfg(), mapsKey: String(body.mapsKey || '').trim() })); return send(res, 200, { ok: true }); }
  if (a === 'bootstrap') return send(res, 200, bootstrap(url.searchParams.get('projectId')));
  if (a === 'portfolio') {                                  // light-weight data for every land (thumbnails + totals)
    return send(res, 200, db.projects.map((p) => {
      const plots = db.plots.filter((x) => x.projectId === p.id);
      return { id: p.id, name: p.name, slug: p.slug, status: p.status, location: p.location, totalArea: p.totalArea, boundary: p.boundary, unit: p.unit, owner: p.owner, score: p.layout?.score ?? null, gates: p.layout?.gates || [],
        roads: db.roads.filter((x) => x.projectId === p.id), amenities: db.amenities.filter((x) => x.projectId === p.id),
        plots: plots.map((x) => ({ id: x.id, plotNumber: x.plotNumber, geometry: x.geometry, status: x.status, area: x.area, finalPrice: x.finalPrice, payment: x.payment })) };
    }));
  }

  if (a === 'upload' && m === 'POST') {
    if (!WRITE.includes(user.role)) return send(res, 403, { error: 'Not allowed' });
    const ext = path.extname(body.name || '').toLowerCase();
    if (!['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx', '.xls', '.xlsx', '.txt'].includes(ext)) return send(res, 400, { error: 'File type not allowed' });
    const buf = Buffer.from(String(body.data || ''), 'base64'); if (!buf.length || buf.length > 8e6) return send(res, 400, { error: 'File empty or larger than 8 MB' });
    const fn = uid('f') + ext; fs.writeFileSync(path.join(UP, fn), buf);
    return send(res, 201, { url: '/uploads/' + fn, name: path.basename(body.name), size: buf.length });
  }

  if (a === 'reset-demo' && m === 'POST') { if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Admin only' }); db = buildSeed(); ensureOccupations(); save(true); return send(res, 200, bootstrap()); }

  // ---- layouts / versions
  if (a === 'projects' && c === 'layout' && m === 'POST') {
    if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Admin only' });
    if (lossGuard(res, b, body)) return;
    const v = snapshot(b, body.backupName || 'Auto-saved before new layout', user);
    replaceLayout(b, body); log(user, 'Applied new layout', 'project', db.projects.find((p) => p.id === b), [{ field: 'layout', old: v.name, new: body.layout?.versionName || 'new' }]);
    save(); return send(res, 200, bootstrap(b));
  }
  if (a === 'projects' && c === 'save-version' && m === 'POST') { const v = snapshot(b, body.name || 'Saved version', user); save(); const { data, ...meta } = v; return send(res, 201, meta); }
  if (a === 'layouts' && c === 'restore' && m === 'POST') {
    if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Admin only' });
    const v = db.layouts.find((x) => x.id === b); if (!v) return send(res, 404, { error: 'Version not found' });
    if (lossGuard(res, v.projectId, body)) return;
    snapshot(v.projectId, 'Auto-saved before restoring "' + v.name + '"', user); replaceLayout(v.projectId, v.data);
    log(user, 'Restored layout version', 'project', db.projects.find((p) => p.id === v.projectId), [{ field: 'layout', old: null, new: v.name }]); save(); return send(res, 200, bootstrap(v.projectId));
  }
  if (a === 'layouts' && c === 'compare' && m === 'GET') return send(res, 404, {});
  if (a === 'projects' && c === 'duplicate' && m === 'POST') {
    if (!ADMIN.includes(user.role)) return send(res, 403, { error: 'Admin only' });
    const src = db.projects.find((p) => p.id === b); if (!src) return send(res, 404, { error: 'Not found' });
    const np = { ...JSON.parse(JSON.stringify(src)), id: uid('prj'), name: src.name + ' (Copy)', status: 'active', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    np.slug = slugify(np.name) + '-' + Math.random().toString(36).slice(2, 5);
    db.projects.push(np);
    for (const col of ['plots', 'roads', 'amenities', 'features']) db[col].filter((x) => x.projectId === b).forEach((x) => db[col].push({ ...JSON.parse(JSON.stringify(x)), id: uid(col.slice(0, 3)), projectId: np.id, ...(col === 'plots' ? { status: 'Available', buyer: null, sales: {}, payment: { paid: 0 }, discount: 0, house: null, wall: false } : {}) }));
    log(user, 'Duplicated project', 'project', np); save(); return send(res, 201, np);
  }
  if (a === 'bulk' && m === 'POST') {                       // atomic multi-op (split / merge)
    if (!WRITE.includes(user.role)) return send(res, 403, { error: 'Not allowed' });
    for (const op of body.ops || []) {
      const arr = db[op.col]; if (!arr || !COLS.includes(op.col)) continue;
      if (op.op === 'create') arr.push(op.doc);
      else if (op.op === 'delete') { const i = arr.findIndex((x) => x.id === op.id); if (i >= 0) arr.splice(i, 1); }
      else if (op.op === 'update') { const i = arr.findIndex((x) => x.id === op.id); if (i >= 0) arr[i] = { ...arr[i], ...op.doc }; }
    }
    log(user, body.label || 'Bulk change', 'plot', { id: 'bulk', name: body.label || 'bulk' }); save(); return send(res, 200, { ok: true });
  }

  // ---- generic CRUD
  if (!COLS.includes(a)) return send(res, 404, { error: 'Unknown endpoint' });
  if (!can(user, m, a)) return send(res, 403, { error: `Role "${user.role}" is not allowed to ${m} ${a}` });
  const arr = db[a];
  if (m === 'GET') {
    let r = arr; for (const [k, v] of url.searchParams) r = r.filter((x) => String(x[k]) === v);
    return send(res, 200, b ? r.find((x) => x.id === b) || null : r);
  }
  if (m === 'POST') {
    const doc = { ...body, id: body.id || uid(a.slice(0, 3)), createdAt: body.createdAt || new Date().toISOString() };
    if (a === 'projects') { doc.slug = slugify(doc.name || 'project') + (db.projects.some((p) => p.slug === slugify(doc.name || '')) ? '-' + Math.random().toString(36).slice(2, 5) : ''); doc.status ||= 'active'; doc.updatedAt = doc.createdAt; doc.createdBy = user.id; }
    arr.push(doc);
    if (a === 'payments') { syncPaid(doc.plotId); log(user, `Payment ₹${doc.amount} received`, 'payment', { id: doc.id, plotNumber: db.plots.find((p) => p.id === doc.plotId)?.plotNumber }); }
    else if (!['audit'].includes(a)) log(user, `Created ${a.replace(/s$/, '')}`, a.replace(/s$/, ''), doc);
    save(); return send(res, 201, doc);
  }
  const i = arr.findIndex((x) => x.id === b); if (i < 0) return send(res, 404, { error: 'Not found' });
  if (m === 'PUT' || m === 'PATCH') {
    const old = arr[i], nw = { ...old, ...body, id: old.id, updatedAt: new Date().toISOString() }; arr[i] = nw;
    if (a === 'plots') { const ch = diff(old, nw); if (ch.length) log(user, `Changed Plot ${nw.plotNumber}`, 'plot', nw, ch); }
    else if (a === 'projects') log(user, 'Updated project', 'project', nw);
    else if (a !== 'audit') log(user, `Updated ${a.replace(/s$/, '')}`, a.replace(/s$/, ''), nw);
    if (a === 'payments') syncPaid(nw.plotId);
    save(); return send(res, 200, nw);
  }
  if (m === 'DELETE') {
    const [old] = arr.splice(i, 1);
    if (a === 'payments') syncPaid(old.plotId);
    if (a === 'projects') { PROJECT_COLS.forEach((c) => (db[c] = db[c].filter((x) => x.projectId !== old.id))); }
    log(user, `Deleted ${a.replace(/s$/, '')}`, a.replace(/s$/, ''), old); save(); return send(res, 200, { ok: true });
  }
  send(res, 405, { error: 'Method not allowed' });
}

// -------------------------------------------------------------- static ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const THREE_LOCAL = path.join(ROOT, 'node_modules', 'three');
function importMap() {
  const local = fs.existsSync(path.join(THREE_LOCAL, 'build', 'three.module.js'));
  const map = local ? { three: '/lib/three/build/three.module.js', 'three/addons/': '/lib/three/examples/jsm/' }
    : { three: 'https://unpkg.com/three@0.160.0/build/three.module.js', 'three/addons/': 'https://unpkg.com/three@0.160.0/examples/jsm/' };
  return `<script type="importmap">${JSON.stringify({ imports: map })}</script>`;
}
function serveFile(res, file, headers = {}) {
  fs.readFile(file, (e, buf) => {
    if (e) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...headers }); res.end(buf);
  });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let p = decodeURIComponent(url.pathname);
    if (p.startsWith('/uploads/')) return serveFile(res, path.join(UP, path.basename(p)), { 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' });
    if (p.startsWith('/lib/three/')) { const f = path.join(THREE_LOCAL, p.slice('/lib/three/'.length)); if (f.startsWith(THREE_LOCAL)) return serveFile(res, f); }
    const PUB = pubDir(), legacy = PUB === LEGACY;
    const sendIndex = () => { let html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'); if (legacy) html = html.replace('<!--IMPORTMAP-->', importMap()); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(html); };
    if (p === '/' || p.startsWith('/project/')) return sendIndex();
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    if (!legacy && !fs.existsSync(f)) return sendIndex();           // SPA fallback
    serveFile(res, f);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: e.message }); }
});
server.listen(PORT, () => console.log(`\n  🏡 Land Plotting & Sales System running →  http://localhost:${PORT}\n`));
process.on('SIGINT', () => { save(true); process.exit(0); });
