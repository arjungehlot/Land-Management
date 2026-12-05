// ============================================================================
//  3D LAND ENGINE  (Three.js)  –  procedural scene built from the plan data:
//  terrain, roads + markings, street lights, selectable plots, houses, compound
//  walls, boundary wall + gates, garden / club / water tank / parking, trees and
//  the surrounding area. 1 three.js unit = 1 foot.
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STATUS, plotRect, rectCenter, bbox, roadRect } from './engine.js';
import { siteGeometry } from './siteLayers.js';

const UNIT = new THREE.BoxGeometry(1, 1, 1);
const ROOF = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4); ROOF.rotateY(Math.PI / 4);
const FACE_ROT = { North: Math.PI, South: 0, East: Math.PI / 2, West: -Math.PI / 2 };
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function createView3D(el, host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); const SKY = new THREE.Color('#cfe3f4'); scene.background = SKY; scene.fog = new THREE.Fog(SKY, 900, 3200);
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 8000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI / 2.04; controls.minDistance = 25; controls.maxDistance = 2200; controls.screenSpacePanning = false;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a9a7b, 0.95); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; scene.add(sun, sun.target);
  const world = new THREE.Group(); scene.add(world);

  let lite = false, C = { x: 0, y: 0 }, bb = null, SIZE = 400, data = null, active = true, dead = false, sat = false, labelsOn = true, filter = null, selId = null, hoverId = null, tool = 'select';
  let plotObjs = new Map(), featureObjs = [], labelGroup = null, ground = null, landMat = null, outerMat = null, roadMats = [], tweens = null, saved = null, walk = null, pres = null, measure = { pts: [], obj: null };
  const clock = new THREE.Clock(); const satTex = {};

  const X = (x) => x - C.x, Z = (y) => -(y - C.y);
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, ...o });
  function box(w, h, d, m, x, y, z, parent, shadow = true) {
    const o = new THREE.Mesh(UNIT, m); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o;
  }
  function textTex(lines, o = {}) {
    const c = document.createElement('canvas'); c.width = o.w || 256; c.height = o.h || 128; const g = c.getContext('2d');
    if (o.bg !== null) { g.fillStyle = o.bg || 'rgba(255,255,255,.88)'; g.beginPath(); g.roundRect(2, 2, c.width - 4, c.height - 4, 18); g.fill(); }
    if (o.stripe) { g.fillStyle = o.stripe; g.beginPath(); g.roundRect(2, 2, 14, c.height - 4, [18, 0, 0, 18]); g.fill(); }
    g.textAlign = 'center'; g.fillStyle = o.color || '#0d1b33';
    lines.forEach((l, i) => { g.font = `${l.w || 700} ${l.s}px Inter,Arial,sans-serif`; g.fillStyle = l.c || o.color || '#0d1b33'; g.fillText(l.t, c.width / 2 + (o.stripe ? 6 : 0), l.y); });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function sprite(text, sub, scale = 1, color = '#0d1b33', bg = 'rgba(255,255,255,.92)') {
    const w = Math.max(280, text.length * 26 + 60), t = textTex([{ t: text, s: 46, y: sub ? 62 : 80, c: color }, ...(sub ? [{ t: sub, s: 26, y: 100, w: 500, c: '#5b6a82' }] : [])], { w, h: 128, bg });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set((w / 128) * 9 * scale, 9 * scale, 1); return s;
  }
  function inRoad(x, y, ex = 0, skip = null) { return (data.roads || []).some((r) => r !== skip && (() => { const q = r.rect || roadRect(r); return x > q.x0 - ex && x < q.x1 + ex && y > q.y0 - ex && y < q.y1 + ex; })()); }
  function satTexture(key, base, spots) {
    if (satTex[key]) return satTex[key];
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); const rnd = mulberry(key.length * 31 + 7);
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1400; i++) { g.fillStyle = spots[Math.floor(rnd() * spots.length)] + (Math.floor(rnd() * 60) + 25).toString(16).padStart(2, '0'); const s = 4 + rnd() * 26; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, s, s * (0.4 + rnd() * 0.6), rnd() * 3, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return (satTex[key] = t);
  }

  // ------------------------------------------------------------ rebuild ----
  function clear(g) { g.traverse((o) => { if (o.geometry && o.geometry !== UNIT && o.geometry !== ROOF) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); }); while (g.children.length) g.remove(g.children[0]); }
  let places = [], placeGroup = null;
  function buildPlaces() {
    placeGroup = new THREE.Group(); world.add(placeGroup); if (!places.length || !data?.project) return;
    const R = SIZE * 0.78 + 150;
    places.forEach((pl, i) => {
      let dx = pl.x - C.x, dy = pl.y - C.y; const d = Math.hypot(dx, dy) || 1, k = d > R ? R / d : 1; dx *= k; dy *= k;
      const wx = dx, wz = -dy, col = pl.color || '#2563eb', h = 70 + (i % 3) * 18, m = pl.distLabel || '';
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, h, 6), new THREE.MeshBasicMaterial({ color: col })); pole.position.set(wx, h / 2, wz); placeGroup.add(pole);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(3.2, 12, 12), new THREE.MeshBasicMaterial({ color: col })); dot.position.set(wx, 1, wz); placeGroup.add(dot);
      const s = sprite(`${pl.icon || ''} ${pl.name}`.trim().slice(0, 34), `${m}${pl.dir ? ' · ' + pl.dir : ''}`, 0.8, col); s.position.set(wx, h + 9, wz); placeGroup.add(s);
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 2, 0), new THREE.Vector3(wx, 2, wz)]);
      const ln = new THREE.Line(g, new THREE.LineDashedMaterial({ color: col, dashSize: 14, gapSize: 10, transparent: true, opacity: 0.55 })); ln.computeLineDistances(); placeGroup.add(ln);
    });
  }
  function rebuild() {
    clear(world); plotObjs.clear(); featureObjs = []; roadMats = [];
    data = host.data(); if (!data || !data.project) return;
    const P = data.project, S = P.settings || {}; bb = bbox([...P.boundary, ...(data.plots || []).map((q) => rectCenter(plotRect(q)))]); C = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
    const Wd = bb.maxX - bb.minX, Hd = bb.maxY - bb.minY; SIZE = Math.max(Wd, Hd);
    labelGroup = new THREE.Group(); world.add(labelGroup);
    lite = (data.plots || []).length > 500; buildGround(P); buildRoads(); buildPlots(S); buildAmenities(); buildGates(); if (S.wall !== false && (!lite || S.wall === true || (S.site?.wall && S.site.wall !== 'no'))) buildWall(); buildSite(S); if (!lite) { buildSurroundings(P); buildTrees(S); } buildFeatures(); buildPlaces();
    sun.position.set(SIZE * 0.7, SIZE * 1.05, SIZE * 0.55); sun.target.position.set(0, 0, 0);
    const sc = sun.shadow.camera; sc.left = -SIZE * 0.85; sc.right = SIZE * 0.85; sc.top = SIZE * 0.85; sc.bottom = -SIZE * 0.85; sc.near = 10; sc.far = SIZE * 4; sc.updateProjectionMatrix();
    scene.fog.near = SIZE * 2; scene.fog.far = SIZE * 7; controls.maxDistance = SIZE * 4; camera.far = SIZE * 14; camera.updateProjectionMatrix();
    if (!rebuild.once) { rebuild.once = true; setView('iso', true); }
    applyFilter(); labelGroup.visible = labelsOn;
  }

  function buildGround(P) {
    outerMat = new THREE.MeshStandardMaterial({ color: '#a8c58e', roughness: 1 });
    const og = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 14, SIZE * 14), outerMat); og.rotation.x = -Math.PI / 2; og.position.y = -3.1; og.receiveShadow = true; world.add(og);
    const shape = new THREE.Shape(P.boundary.map((p) => new THREE.Vector2(p.x - C.x, p.y - C.y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }); geo.rotateX(-Math.PI / 2); geo.translate(0, -3, 0);
    landMat = new THREE.MeshStandardMaterial({ color: P.settings?.imported ? '#454b55' : '#c8d6a3', roughness: 1 });
    ground = new THREE.Mesh(geo, [landMat, mat('#8b6b4a')]); ground.receiveShadow = true; world.add(ground);
    applySat();
  }
  function applySat() {
    if (!landMat) return;
    if (sat) {
      const t1 = satTexture('landsat', '#7d8f4e', ['#5f7a3a', '#a39a63', '#8aa24f', '#6d6a45']).clone(); t1.needsUpdate = true; t1.repeat.set(1 / 230, 1 / 230);
      landMat.map = t1; landMat.color.set('#ffffff'); const t2 = satTexture('outersat', '#4f6b3a', ['#3b5a2c', '#6a7d3f', '#8a8a5a', '#54703a']).clone(); t2.needsUpdate = true; t2.repeat.set(SIZE * 14 / 1100, SIZE * 14 / 1100); outerMat.map = t2; outerMat.color.set('#ffffff');
      scene.background = new THREE.Color('#9fb8d0'); scene.fog.color.set('#9fb8d0');
    } else { landMat.map = null; landMat.color.set('#c8d6a3'); outerMat.map = null; outerMat.color.set('#a8c58e'); scene.background = SKY; scene.fog.color.copy(SKY); }
    landMat.needsUpdate = outerMat.needsUpdate = true;
  }

  function buildRoads() {
    const asphalt = mat('#4a515c', { roughness: 0.95 }), white = new THREE.MeshBasicMaterial({ color: '#f3f4f6' }), yellow = new THREE.MeshBasicMaterial({ color: '#f2c94c' });
    const dashes = [];
    (data.roads || []).forEach((r) => {
      const dx = r.b.x - r.a.x, dy = r.b.y - r.a.y, L = Math.hypot(dx, dy), horiz = Math.abs(dx) >= Math.abs(dy), mx = (r.a.x + r.b.x) / 2, my = (r.a.y + r.b.y) / 2;
      const top = r.type === 'main' ? 0.17 : r.type === 'internal' ? 0.15 : 0.13;
      box(horiz ? L : r.width, top, horiz ? r.width : L, asphalt, X(mx), top / 2, Z(my), world, false).receiveShadow = true;
      if (r.type === 'secondary') return;
      const n = Math.floor(L / 11);
      for (let i = 1; i < n; i++) { const t = i / n, px = r.a.x + dx * t, py = r.a.y + dy * t; if (inRoad(px, py, 2, r)) continue; dashes.push({ x: px, y: py, horiz, main: r.type === 'main' }); }
    });
    const m = new THREE.InstancedMesh(UNIT, white, Math.max(1, dashes.length)); const o = new THREE.Object3D();
    dashes.forEach((d, i) => { o.position.set(X(d.x), 0.22, Z(d.y)); o.scale.set(d.horiz ? 5 : 0.45, 0.05, d.horiz ? 0.45 : 5); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.count = dashes.length; world.add(m);
    // street lights
    const lights = [];
    (data.roads || []).forEach((r) => {
      const dx = r.b.x - r.a.x, dy = r.b.y - r.a.y, L = Math.hypot(dx, dy), horiz = Math.abs(dx) >= Math.abs(dy), n = Math.floor(L / 52);
      for (let i = 1; i < n; i++) { const t = i / n, side = i % 2 ? 1 : -1, off = r.width / 2 - 0.9, px = r.a.x + dx * t + (horiz ? 0 : side * off), py = r.a.y + dy * t + (horiz ? side * off : 0); if (inRoad(px, py, -0.5, r) || !pointIn(px, py)) continue; lights.push([px, py]); }
    });
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.3, 15, 6), mat('#2b3445'), Math.max(1, lights.length)), head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.95, 8, 6), new THREE.MeshStandardMaterial({ color: '#fff4c9', emissive: '#ffd36b', emissiveIntensity: 0.9 }), Math.max(1, lights.length));
    lights.forEach(([x, y], i) => { o.scale.set(1, 1, 1); o.position.set(X(x), 7.7, Z(y)); o.updateMatrix(); pole.setMatrixAt(i, o.matrix); o.position.y = 15.4; o.updateMatrix(); head.setMatrixAt(i, o.matrix); });
    pole.count = head.count = lights.length; pole.castShadow = true; world.add(pole, head);
  }
  const pointIn = (x, y) => { const B = data.project.boundary; let ins = false; for (let i = 0, j = B.length - 1; i < B.length; j = i++) { const a = B[i], b = B[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) ins = !ins; } return ins; };

  // ----------------------------------------------------------- plots ----
  function labelTexture(p) {
    const st = STATUS[p.status] || STATUS.Available;
    return textTex([{ t: p.plotNumber, s: 54, y: 62 }, { t: `${Math.round(p.area)} sq ft`, s: 28, y: 100, w: 600, c: '#52617a' }], { w: 256, h: 128, stripe: st.c });
  }
  function buildPlots(S) { data.plots.forEach((p) => buildPlot(p, S)); }
  function buildPlot(p, S = data.project.settings || {}) {
    const old = plotObjs.get(p.id); if (old) { clear(old.group); world.remove(old.group); }
    const r = plotRect(p), c = rectCenter(r), dx = r.x1 - r.x0, dz = r.y1 - r.y0, st = STATUS[p.status] || STATUS.Available;
    const g = new THREE.Group(); g.position.set(X(c.x), 0, Z(c.y)); g.rotation.y = ((p.rot || 0) * Math.PI) / 180; g.userData.plotId = p.id; world.add(g);
    const m = mat(st.c, { roughness: 0.7 }); let slab; if (p.poly && p.poly.length === 4) { const sh = new THREE.Shape(p.poly.map((q) => new THREE.Vector2(q.x - c.x, q.y - c.y))); slab = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), m); slab.rotation.x = -Math.PI / 2; g.add(slab); } else slab = box(dx - 1, 0.5, dz - 1, m, 0, 0.25, 0, g); slab.userData.plotId = p.id;
    const NS = p.facing === 'North' || p.facing === 'South', F = NS ? dx : dz, D = NS ? dz : dx, fr = new THREE.Group(); fr.position.y = 0.5; fr.rotation.y = FACE_ROT[p.facing] ?? 0; g.add(fr);
    const wallOn = p.wall && !lite, houseOn = p.house && (p.houseBuilt || (S.showHouses !== false && !lite));
    if (houseOn) buildHouse(fr, p, F, D);
    if (wallOn) buildPlotWall(fr, F, D);
    let lbl = null;
    if (lite) { plotObjs.set(p.id, { group: g, slab, mat: m, lbl: { visible: true }, fr, p, r, c }); if (hoverId === p.id || selId === p.id) paint(p.id); return; }
    lbl = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: labelTexture(p), transparent: true, depthWrite: false }));
    const lw = Math.max(8, Math.min(dx * 0.9, dz * 1.7, 22)); lbl.scale.set(lw, lw, 1); lbl.rotation.x = -Math.PI / 2; const fv = { North: [0, -1], South: [0, 1], East: [1, 0], West: [-1, 0] }[p.facing] || [0, 1];
    const off = houseOn ? D * 0.3 : 0; lbl.position.set(fv[0] * off, 0.62, fv[1] * off); lbl.renderOrder = 3; g.add(lbl);
    plotObjs.set(p.id, { group: g, slab, mat: m, lbl, fr, p, r, c });
    if (hoverId === p.id || selId === p.id) paint(p.id);
  }
  const PAL = { wall: ['#f3ede2', '#e8d9c0', '#dfe7ee', '#f0d9d0', '#e6efe0', '#efe4d2'], roof: ['#b5543a', '#7d4b3a', '#4d5a6a', '#8a3b32', '#5f6f52'] };
  function buildHouse(fr, p, F, D) {
    const rnd = mulberry([...p.id].reduce((a, ch) => a + ch.charCodeAt(0), 0)), style = p.house;
    const hw = Math.min(F * 0.68, F - 7), hd = D * 0.46, zc = -D / 2 + D * 0.1 + hd / 2, fh = 10, fl = style === 'villa' ? 2 : 1, h = fl * fh, wc = PAL.wall[Math.floor(rnd() * PAL.wall.length)], rc = PAL.roof[Math.floor(rnd() * PAL.roof.length)];
    const body = mat(wc), glass = new THREE.MeshStandardMaterial({ color: '#9fd3f2', roughness: 0.15, metalness: 0.4, emissive: '#2a4a63', emissiveIntensity: 0.25 }), zf = zc + hd / 2;
    const grp = new THREE.Group(); grp.userData.plotId = p.id; fr.add(grp);
    box(hw, h, hd, body, 0, h / 2, zc, grp);
    if (style === 'modern') {
      box(hw + 1.4, 0.8, hd + 1.4, mat('#3a4150'), 0, h + 0.4, zc, grp);
      if (fl === 1) box(hw * 0.55, 6, hd * 0.6, mat('#d9dde4'), -hw * 0.12, h + 3.8, zc, grp);
      box(hw * 0.5, h * 0.62, 0.3, glass, hw * 0.12, h * 0.5, zf + 0.12, grp, false);
    } else {
      const rh = style === 'villa' ? 8 : 6.5, rf = new THREE.Mesh(ROOF, mat(rc, { roughness: 0.75 })); rf.scale.set(hw + 2.2, rh, hd + 2.2); rf.position.set(0, h + rh / 2, zc); rf.castShadow = true; grp.add(rf);
      box(hw * 0.28, 3.5, hd * 0.28, mat('#8a7566'), hw * 0.25, h + rh * 0.55, zc - hd * 0.1, grp);
    }
    box(2.8, 6.6, 0.4, mat('#6b4a32'), -hw * 0.22, 3.3, zf + 0.15, grp, false);
    for (let f = 0; f < fl; f++) [-1, 1].forEach((s) => { if (f === 0 && s === -1) return; box(3.4, 3.4, 0.3, glass, s * hw * 0.3, f * fh + fh * 0.58, zf + 0.12, grp, false); });
    if (fl === 2) box(3.4, 3.4, 0.3, glass, -hw * 0.3, fh * 1.58, zf + 0.12, grp, false);
    box(hw * 0.5, 0.15, D * 0.2, mat('#c9c3b6'), -hw * 0.22, 0.1, zf + D * 0.1, grp, false);    // front path
  }
  function buildPlotWall(fr, F, D) {
    const m = mat('#efe9dc'), t = 0.8, hgt = 4.6, ix = F / 2 - 0.9, iz = D / 2 - 0.9, gw = Math.min(8, F * 0.36);
    box(t, hgt, D - 1.8, m, -ix, hgt / 2, 0, fr); box(t, hgt, D - 1.8, m, ix, hgt / 2, 0, fr); box(F - 1.8, hgt, t, m, 0, hgt / 2, -iz, fr);
    const fw = (F - 1.8 - gw) / 2; box(fw, hgt, t, m, -(gw / 2 + fw / 2), hgt / 2, iz, fr); box(fw, hgt, t, m, gw / 2 + fw / 2, hgt / 2, iz, fr);
    [-1, 1].forEach((s) => box(1.3, hgt + 2, 1.3, mat('#d8cfba'), s * (gw / 2), (hgt + 2) / 2, iz, fr));
  }

  // ------------------------------------------------------ amenities ----
  function buildAmenities() {
    const rnd = mulberry(11);
    (data.amenities || []).forEach((a) => {
      const r = a.rect, w = r.x1 - r.x0, d = r.y1 - r.y0, cx = X((r.x0 + r.x1) / 2), cz = Z((r.y0 + r.y1) / 2), g = new THREE.Group(); g.position.set(cx, 0, cz); world.add(g);
      if (a.type === 'garden') {
        box(w - 1, 0.35, d - 1, mat('#74b562'), 0, 0.17, 0, g, false);
        if (w > 60) {
          box(w - 8, 0.4, 4, mat('#e6dcc3'), 0, 0.2, 0, g, false); box(4, 0.4, d - 8, mat('#e6dcc3'), 0, 0.2, 0, g, false);
          const pr = Math.min(w, d) * 0.22, pond = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: '#4fa3df', roughness: 0.1, metalness: 0.3 })); pond.scale.set(pr * 1.3, pr, 1); pond.rotation.x = -Math.PI / 2; pond.position.set(w * 0.22, 0.46, d * 0.05); g.add(pond);
          const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.07, 40), mat('#d8cfba')); ring.scale.set(pr * 1.3, pr, 1); ring.rotation.x = -Math.PI / 2; ring.position.copy(pond.position); ring.position.y = 0.5; g.add(ring);
          for (let i = 0; i < 4; i++) box(5, 1.2, 1.6, mat('#8a5a3b'), -w * 0.3 + i * 8, 0.9, d * 0.28, g);
          for (let i = 0; i < Math.min(26, Math.floor(w / 6)); i++) { const px = (rnd() - 0.5) * (w - 10), pz = (rnd() - 0.5) * (d - 8); if (Math.abs(px) < 4 || Math.abs(pz) < 4 || ((px - w * 0.22) / (pr * 1.5)) ** 2 + ((pz - d * 0.05) / (pr * 1.2)) ** 2 < 1) continue; trees.push([cx + px, cz + pz, 0.8 + rnd() * 0.6]); }
          const s = sprite('Central Garden', `${Math.round(a.area).toLocaleString('en-IN')} sq ft`, 0.9, '#2f6b2a'); s.position.set(0, 22, 0); labelGroup.add(s); s.position.add(g.position);
        } else { for (let i = 0; i < 3; i++) trees.push([cx + (rnd() - 0.5) * w * 0.6, cz + (rnd() - 0.5) * d * 0.6, 0.8 + rnd() * 0.4]); }
      } else if (a.type === 'club') {
        box(w - 1, 0.35, d - 1, mat('#cfd6df'), 0, 0.17, 0, g, false);
        const bw = w * 0.62, bd = d * 0.5, hh = 24, glass = new THREE.MeshStandardMaterial({ color: '#7fc2ea', roughness: 0.1, metalness: 0.5, emissive: '#1d3e58', emissiveIntensity: 0.3 });
        box(bw, hh, bd, mat('#f2ede4'), -w * 0.1, hh / 2, -d * 0.12, g); box(bw + 4, 1.6, bd + 4, mat('#37404f'), -w * 0.1, hh + 0.8, -d * 0.12, g);
        box(bw * 0.9, 4.5, 0.3, glass, -w * 0.1, 7, -d * 0.12 + bd / 2 + 0.2, g, false); box(bw * 0.9, 4.5, 0.3, glass, -w * 0.1, 17, -d * 0.12 + bd / 2 + 0.2, g, false);
        box(bw * 0.4, 1, 10, mat('#c8a45d'), -w * 0.1, 11, -d * 0.12 + bd / 2 + 5, g); [-1, 1].forEach((s) => box(1, 11, 1, mat('#c8a45d'), -w * 0.1 + s * bw * 0.18, 5.5, -d * 0.12 + bd / 2 + 9, g));
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.3, d * 0.28), new THREE.MeshStandardMaterial({ color: '#35b6e8', roughness: 0.05, metalness: 0.2 })); pool.rotation.x = -Math.PI / 2; pool.position.set(w * 0.3, 0.5, d * 0.28); g.add(pool);
        box(w * 0.3 + 2, 0.3, d * 0.28 + 2, mat('#ede3cd'), w * 0.3, 0.3, d * 0.28, g, false);
        const s = sprite('Club House', null, 0.95, '#5b3a99'); s.position.set(cx, 36, cz); labelGroup.add(s);
      } else if (a.type === 'tank') {
        box(w - 1, 0.35, d - 1, mat('#cdd3da'), 0, 0.17, 0, g, false);
        const rr = Math.min(w, d) * 0.3, legM = mat('#9aa6b5');
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 24, 6), legM); l.position.set(sx * rr * 0.7, 12, sz * rr * 0.7); l.castShadow = true; g.add(l); });
        const tk = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 13, 24), mat('#3f82c4', { roughness: 0.5, metalness: 0.2 })); tk.position.y = 30; tk.castShadow = true; g.add(tk);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rr * 1.05, 5, 24), mat('#2e6aa8')); cap.position.y = 39; cap.castShadow = true; g.add(cap);
        box(rr * 1.3, 7, rr * 1.1, mat('#e1e5ea'), 0, 3.5, rr * 1.6, g);
        const s = sprite('Water Tank', 'Utility', 0.85, '#1f5d98'); s.position.set(cx, 52, cz); labelGroup.add(s);
      } else if (a.type === 'parking') {
        box(w - 1, 0.25, d - 1, mat('#555d69'), 0, 0.12, 0, g, false);
        const lm = new THREE.MeshBasicMaterial({ color: '#f1f3f5' }), cm = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#eceff1', '#37474f', '#8e24aa'];
        const sw = 9, rows = [-d * 0.25, d * 0.25]; let cars = 0;
        rows.forEach((rz) => { for (let x = -w / 2 + 3; x < w / 2 - 3; x += sw) { box(0.3, 0.05, 15, lm, x, 0.3, rz, g, false); if (rnd() < 0.6 && cars < 40) { cars++; const c = mat(cm[Math.floor(rnd() * cm.length)], { roughness: 0.4, metalness: 0.3 }); box(4.2, 1.9, 9.5, c, x + sw / 2, 1.1, rz, g); box(3.6, 1.5, 4.8, mat('#222a35', { roughness: 0.2 }), x + sw / 2, 2.7, rz, g); } } });
        const s = sprite('Parking', null, 0.8, '#455063'); s.position.set(cx, 18, cz); labelGroup.add(s);
      }
    });
  }
  const trees = [];

  // ----------------------------------------------- site progress: street lights + drainage ----
  let siteCache = null;
  function buildSite(S) {
    const st = S.site || {}, wantL = st.lights && st.lights !== 'no', wantD = st.drain && st.drain !== 'no'; if (!wantL && !wantD) return;
    const key = (data.plots || []).length + ':' + (data.project.boundary || []).length + ':' + (data.plots || []).reduce((a, p) => a + (p.geometry?.[0]?.x || 0), 0).toFixed(0);
    if (!siteCache || siteCache.key !== key) siteCache = { key, ...siteGeometry(data.plots || [], data.project.boundary) };
    if (wantD) {
      const done = st.drain === 'done', pos = [], W = 0.9;
      siteCache.drains.forEach(([x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * W, ny = (dx / L) * W, a = [X(x0 + nx), 0.45, Z(y0 + ny)], b = [X(x0 - nx), 0.45, Z(y0 - ny)], c = [X(x1 - nx), 0.45, Z(y1 - ny)], d = [X(x1 + nx), 0.45, Z(y1 + ny)]; pos.push(...a, ...b, ...c, ...a, ...c, ...d); });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: done ? '#2f7fb8' : '#d98b2b', roughness: 0.4, side: THREE.DoubleSide })); m.receiveShadow = true; world.add(m);
    }
    if (wantL) {
      const done = st.lights === 'done', pts = siteCache.lights.filter((_, i) => done || i % 2 === 0), n = pts.length; if (!n) return;
      const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 22, 6), mat('#4b535e'), n), lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(1.7, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: done ? '#ffcf4d' : '#6b6b6b', emissiveIntensity: done ? 1.2 : 0.1 }), n), arm = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 0.5, 0.5), mat('#4b535e'), n), M = new THREE.Matrix4();
      pts.forEach((p, i) => { M.makeTranslation(X(p.x), 11, Z(p.y)); pole.setMatrixAt(i, M); M.makeTranslation(X(p.x) + 2.4, 22.2, Z(p.y)); arm.setMatrixAt(i, M); M.makeTranslation(X(p.x) + 4.6, 21.3, Z(p.y)); lamp.setMatrixAt(i, M); });
      [pole, arm, lamp].forEach((o) => { o.castShadow = false; world.add(o); });
    }
  }

  // ----------------------------------------------------------- gates & wall ----
  function buildGates() {
    (data.project.layout?.gates || data.gates || []).forEach((gt) => {
      const g = new THREE.Group(); g.position.set(X(gt.x), 0, Z(gt.y)); world.add(g); const hw = gt.width / 2 + 3.2, col = gt.type === 'entry' ? '#16a34a' : '#dc2626';
      [-1, 1].forEach((s) => { box(3.6, 15, 3.6, mat('#d8c7a0'), 0, 7.5, s * hw, g); box(4.4, 1.4, 4.4, mat('#c8a45d'), 0, 15.6, s * hw, g); });
      box(2.2, 2.6, hw * 2 + 3.6, mat('#2b3445'), 0, 14, 0, g);
      const sg = sprite(gt.type === 'entry' ? 'ENTRY' : 'EXIT', null, 0.8, '#fff', col); sg.position.set(0, 20.5, 0); g.add(sg);
      const stub = box(70, 0.15, gt.width, mat('#4a515c'), gt.type === 'entry' ? -35 : 35, 0.07, 0, g, false); stub.receiveShadow = true;
    });
  }
  function buildWall() {
    const B = data.project.boundary, gates = data.project.layout?.gates || [], m = mat('#d9c9a6'), cap = mat('#b79f73');
    B.forEach((a, i) => {
      const b = B[(i + 1) % B.length], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (L < 1) return;
      let gaps = []; gates.forEach((gt) => { const t = ((gt.x - a.x) * dx + (gt.y - a.y) * dy) / (L * L), px = a.x + dx * t, py = a.y + dy * t; if (t > 0 && t < 1 && Math.hypot(gt.x - px, gt.y - py) < 2) gaps.push([Math.max(0, t * L - gt.width / 2 - 3.5), Math.min(L, t * L + gt.width / 2 + 3.5)]); });
      gaps.sort((p, q) => p[0] - q[0]); let s = 0; const segs = [];
      gaps.forEach(([g0, g1]) => { if (g0 > s) segs.push([s, g0]); s = g1; }); if (s < L) segs.push([s, L]);
      segs.forEach(([s0, s1]) => {
        const len = s1 - s0, mid = (s0 + s1) / 2, px = a.x + (dx / L) * mid, py = a.y + (dy / L) * mid, w = new THREE.Group(); w.position.set(X(px), 0, Z(py)); w.rotation.y = Math.atan2(dy, dx); world.add(w);
        if (data.project.settings?.site?.wall === 'building') w.scale.y = 0.45;
        box(len, 7, 1.2, m, 0, 3.5, 0, w); box(len, 0.8, 1.9, cap, 0, 7.4, 0, w);
        for (let k = 0; k <= Math.ceil(len / 32); k++) { const pxl = -len / 2 + (k * len) / Math.ceil(len / 32); box(2, 8.4, 2, cap, pxl, 4.2, 0, w); }
      });
    });
  }

  // --------------------------------------------------- surroundings ----
  function buildSurroundings(P) {
    const sv = P.surroundings || {}, off = 70;
    const Wd = bb.maxX - bb.minX, Hd = bb.maxY - bb.minY, rnd = mulberry(3);
    const fr = { north: (t, s) => [C.x + t, bb.maxY + s], south: (t, s) => [C.x + t, bb.minY - s], east: (t, s) => [bb.maxX + s, C.y + t], west: (t, s) => [bb.minX - s, C.y + t] };
    for (const side of ['north', 'south', 'east', 'west']) {
      const label = (sv[side] || '').trim(); if (!label) continue; const lt = label.toLowerCase(), horiz = side === 'north' || side === 'south', len = (horiz ? Wd : Hd) + 280;
      const sb = (t, s, along, h, depth, color, y0 = 0) => { const [px, py] = fr[side](t, s); return box(horiz ? along : depth, h, horiz ? depth : along, mat(color), X(px), y0 + h / 2, Z(py), world); };
      const flat = (t, s, along, depth, color, h = 0.2) => { const [px, py] = fr[side](t, s); return box(horiz ? along : depth, h, horiz ? depth : along, mat(color), X(px), h / 2, Z(py), world, false); };
      let kind = 'building';
      if (/highway|road|street|marg|रोड|सड़क|railway|rail/.test(lt)) kind = /rail/.test(lt) ? 'rail' : 'road'; else if (/resid|colony|housing|आवास|society/.test(lt)) kind = 'resid'; else if (/school|college|univers|स्कूल/.test(lt)) kind = 'school';
      else if (/hospital|clinic|अस्पताल/.test(lt)) kind = 'hospital'; else if (/market|shop|commercial|mall|बाज़ार|बाजार/.test(lt)) kind = 'shops'; else if (/temple|mandir|church|mosque|मंदिर/.test(lt)) kind = 'temple'; else if (/park|garden|ground|उद्यान|पार्क/.test(lt)) kind = 'park'; else if (/river|lake|canal|water|नदी|तालाब/.test(lt)) kind = 'river';
      if (kind === 'road') { flat(0, off - 28, len, /highway/.test(lt) ? 46 : 34, '#444b56', 0.2); for (let t = -len / 2; t < len / 2; t += 18) flat(t, off - 28, 8, 0.8, '#f3f4f6', 0.3); }
      else if (kind === 'rail') { flat(0, off - 20, len, 14, '#8a8174', 0.3); [-3, 3].forEach((q) => flat(0, off - 20 + q, len, 0.8, '#59606b', 0.7)); }
      else if (kind === 'river') { const [px, py] = fr[side](0, off - 20); const m = box(horiz ? len : 50, 0.3, horiz ? 50 : len, new THREE.MeshStandardMaterial({ color: '#4d9fd6', roughness: 0.1, metalness: 0.2 }), X(px), 0.1, Z(py), world, false); m.receiveShadow = true; }
      else if (kind === 'resid') { for (let t = -Wd * 0.45; t < Wd * 0.45; t += 44) { const h = 14 + rnd() * 10, c = PAL.wall[Math.floor(rnd() * 6)]; sb(t, off + 25, 30, h, 34, c); const [px, py] = fr[side](t, off + 25); const rf = new THREE.Mesh(ROOF, mat(PAL.roof[Math.floor(rnd() * 5)])); rf.scale.set(horiz ? 33 : 37, 7, horiz ? 37 : 33); rf.position.set(X(px), h + 3.5, Z(py)); world.add(rf); } flat(0, off - 12, len, 22, '#444b56', 0.2); }
      else if (kind === 'school') { sb(0, off + 36, 130, 26, 44, '#f1d9a8'); sb(-90, off + 36, 40, 34, 44, '#d4a76a'); sb(0, off + 36 + 24, 134, 1.2, 4, '#b64b3a', 26); flat(30, off + 85, 120, 60, '#c7a77a', 0.3); const [fx, fy] = fr[side](-40, off + 6); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 30, 6), mat('#e5e7eb')); pole.position.set(X(fx), 15, Z(fy)); world.add(pole); box(9, 5, 0.3, mat('#ff9933'), X(fx) + 5, 27, Z(fy), world); flat(0, off - 12, len, 22, '#444b56', 0.2); }
      else if (kind === 'hospital') { sb(0, off + 40, 110, 52, 50, '#f4f6f8'); sb(0, off + 40, 20, 1.5, 4, '#dc2626', 52.5); sb(0, off + 40, 4, 1.5, 20, '#dc2626', 52.5); flat(0, off - 12, len, 22, '#444b56', 0.2); }
      else if (kind === 'shops') { const cols = ['#e57373', '#64b5f6', '#ffb74d', '#81c784', '#ba68c8', '#4db6ac']; for (let t = -Wd * 0.45, i = 0; t < Wd * 0.45; t += 44, i++) { sb(t, off + 22, 40, 20, 34, '#eadfce'); sb(t, off + 22 - 17, 40, 2, 8, cols[i % 6], 14); } flat(0, off - 14, len, 24, '#444b56', 0.2); }
      else if (kind === 'temple') { sb(0, off + 40, 60, 3, 60, '#e9ddc4'); sb(0, off + 40, 36, 22, 36, '#f2e3c0'); const [px, py] = fr[side](0, off + 40); const sh = new THREE.Mesh(new THREE.ConeGeometry(15, 34, 8), mat('#e0b04b')); sh.position.set(X(px), 22 + 17, Z(py)); sh.castShadow = true; world.add(sh); }
      else if (kind === 'park') { flat(0, off + 40, Math.min(len, 340), 100, '#6fb25c', 0.3); for (let i = 0; i < 16; i++) trees.push([X(fr[side]((rnd() - 0.5) * 300, off + 40 + (rnd() - 0.5) * 80)[0]), Z(fr[side]((rnd() - 0.5) * 300, off + 40)[1]), 1 + rnd() * 0.5]); }
      else { sb(0, off + 36, 100, 30, 56, '#d8dde5'); flat(0, off - 12, len, 22, '#444b56', 0.2); }
      const [lx, ly] = fr[side](0, off + (kind === 'road' || kind === 'rail' || kind === 'river' ? -10 : 40)); const dir = { north: 'North', south: 'South', east: 'East', west: 'West' }[side];
      const s = sprite(label, dir, 1.15); s.position.set(X(lx), 62, Z(ly)); labelGroup.add(s);
    }
  }

  // ----------------------------------------------------------- trees ----
  function buildTrees(S) {
    if (S.trees === false) { trees.length = 0; return; }
    const rnd = mulberry(5), B = data.project.boundary;
    B.forEach((a, i) => { const b = B[(i + 1) % B.length], L = Math.hypot(b.x - a.x, b.y - a.y); for (let t = 12; t < L - 6; t += 26 + rnd() * 10) { const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, px = a.x + ux * t, py = a.y + uy * t; const nx = uy, ny = -ux; [10, 17].forEach((o, k) => { if (rnd() < 0.5 + k * 0.1) trees.push([X(px + nx * o), Z(py + ny * o), 0.8 + rnd() * 0.7]); }); } });
    (data.project.outsideTrees || []).forEach((q) => trees.push(q));
    const n = trees.length; if (!n) return; const o = new THREE.Object3D(), col = new THREE.Color();
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.7, 5, 6), mat('#6b4a32'), n), crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat('#4f9a45', { roughness: 0.9 }), n);
    trees.forEach(([x, z, s], i) => { o.position.set(x, 2.5 * s, z); o.scale.set(s, s, s); o.rotation.set(0, 0, 0); o.updateMatrix(); trunk.setMatrixAt(i, o.matrix); o.position.set(x, 7.2 * s, z); o.scale.set(3.6 * s, 4.3 * s, 3.6 * s); o.rotation.y = rnd() * 6; o.updateMatrix(); crown.setMatrixAt(i, o.matrix); col.setHSL(0.27 + rnd() * 0.07, 0.42 + rnd() * 0.15, 0.26 + rnd() * 0.12); crown.setColorAt(i, col); });
    trunk.castShadow = crown.castShadow = true; world.add(trunk, crown); trees.length = 0;
  }

  // -------------------------------------------------- user features ----
  function buildFeatures() {
    (data.features || []).forEach((f) => {
      const g = new THREE.Group(); g.position.set(X(f.x), 0, Z(f.y)); g.userData.featureId = f.id; world.add(g);
      const add = (o) => { o.userData.featureId = f.id; g.add(o); };
      if (f.type === 'tree') { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 6, 6), mat('#6b4a32')); t.position.y = 3; t.castShadow = true; add(t); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat('#3f9a3c')); c.scale.set(4.4, 5.2, 4.4); c.position.y = 9; c.castShadow = true; add(c); }
      else { const b = box(26, 16, 22, mat('#e8d9c0'), 0, 8, 0, g); b.userData.featureId = f.id; const rf = new THREE.Mesh(ROOF, mat('#8a3b32')); rf.scale.set(29, 7, 25); rf.position.y = 19.5; rf.castShadow = true; add(rf); }
      featureObjs.push(g);
    });
  }

  // ------------------------------------------------------- interaction ----
  function paint(id) {
    const o = plotObjs.get(id); if (!o) return; const c = new THREE.Color((STATUS[o.p.status] || STATUS.Available).c);
    o.mat.emissive.copy(id === selId ? c : id === hoverId ? new THREE.Color('#ffffff') : new THREE.Color('#000000')); o.mat.emissiveIntensity = id === selId ? 0.45 : id === hoverId ? 0.35 : 0;
  }
  function applyFilter() {
    plotObjs.forEach((o, id) => {
      const dim = filter && !filter.has(id); o.mat.transparent = !!dim; o.mat.opacity = dim ? 0.22 : 1; o.mat.needsUpdate = true; o.fr.visible = !dim; o.lbl.visible = !dim; o.mat.userData.glow = !!(filter && !dim); if (!o.mat.userData.glow) paint(id);
    });
  }
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(UNIT), new THREE.LineBasicMaterial({ color: '#f5c451' })); outline.visible = false; scene.add(outline);
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function setMouse(e) { const r = renderer.domElement.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera); }
  function pickPlot(e) {
    setMouse(e); const hits = ray.intersectObjects([...plotObjs.values()].map((o) => o.group), true);
    for (const h of hits) { let o = h.object; while (o && !o.userData.plotId) o = o.parent; if (o && plotObjs.get(o.userData.plotId)?.fr.visible !== false) return o.userData.plotId; }
    return null;
  }
  function groundPoint(e) { setMouse(e); const v = new THREE.Vector3(); return ray.ray.intersectPlane(plane, v) ? { x: v.x + C.x, y: -v.z + C.y } : null; }
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; if (walk) { walk.drag = { x: e.clientX, y: e.clientY }; } });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (walk && walk.drag) { walk.yaw -= (e.clientX - walk.drag.x) * 0.0032; walk.pitch = Math.max(-1.2, Math.min(1.2, walk.pitch - (e.clientY - walk.drag.y) * 0.0032)); walk.drag = { x: e.clientX, y: e.clientY }; return; }
    if (e.buttons || walk) return; const id = tool === 'select' ? pickPlot(e) : null;
    if (id !== hoverId) { const pr = hoverId; hoverId = id; if (pr) paint(pr); if (id) paint(id); renderer.domElement.style.cursor = id ? 'pointer' : tool === 'select' ? 'grab' : 'crosshair'; }
    host.onHover?.(id ? plotObjs.get(id).p : null, e);
  });
  renderer.domElement.addEventListener('pointerleave', () => { if (hoverId) { const pr = hoverId; hoverId = null; paint(pr); } host.onHover?.(null); });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (walk) { walk.drag = null; return; }
    const was = down; down = null; if (!was || Math.hypot(e.clientX - was.x, e.clientY - was.y) > 5) return;
    if (pres) { host.onPresentClick?.(); return; }
    if (tool === 'measure') { const p = groundPoint(e); if (!p) return; if (measure.pts.length >= 2) clearMeasure(); measure.pts.push(p); drawMeasure(); if (measure.pts.length === 2) host.onMeasure?.(Math.hypot(measure.pts[1].x - measure.pts[0].x, measure.pts[1].y - measure.pts[0].y)); return; }
    if (tool === 'tree' || tool === 'building') { const p = groundPoint(e); if (p && pointIn(p.x, p.y)) host.onFeatureAdd?.(tool, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10); return; }
    if (tool === 'delete') { setMouse(e); const hits = ray.intersectObjects(featureObjs, true); for (const h of hits) { let o = h.object; while (o && !o.userData.featureId) o = o.parent; if (o) { host.onFeatureDelete?.(o.userData.featureId); return; } } return; }
    host.onSelect?.(pickPlot(e));
  });
  function drawMeasure() {
    if (measure.obj) { scene.remove(measure.obj); clear(measure.obj); }
    const g = new THREE.Group(); measure.obj = g; scene.add(g);
    measure.pts.forEach((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8), new THREE.MeshBasicMaterial({ color: '#e11d48' })); m.position.set(X(p.x), 1.6, Z(p.y)); g.add(m); });
    if (measure.pts.length === 2) { const [a, b] = measure.pts, l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(X(a.x), 1.6, Z(a.y)), new THREE.Vector3(X(b.x), 1.6, Z(b.y))]), new THREE.LineBasicMaterial({ color: '#e11d48' })); g.add(l);
      const s = sprite(Math.hypot(b.x - a.x, b.y - a.y).toFixed(1) + ' ft', null, 0.7, '#fff', '#e11d48'); s.position.set(X((a.x + b.x) / 2), 9, Z((a.y + b.y) / 2)); g.add(s); }
  }
  function clearMeasure() { measure.pts = []; if (measure.obj) { scene.remove(measure.obj); clear(measure.obj); measure.obj = null; } }

  // ------------------------------------------------------------ camera ----
  function tween(pos, tgt, dur = 1000) { tweens = { t0: performance.now(), dur, p0: camera.position.clone(), t0v: controls.target.clone(), p1: pos, t1: tgt }; }
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function setView(name, instant) {
    stopWalk(); const d = SIZE; let p, t = V3(0, 0, 0);
    if (name === 'top') p = V3(0.01, d * 1.35, 0.01); else if (name === 'front') p = V3(0, d * 0.28, d * 1.25); else if (name === 'side') p = V3(d * 1.25, d * 0.28, 0); else if (name === 'street') p = V3(-d * 0.62, 12, 0); else p = V3(-d * 0.55, d * 0.72, d * 0.88);
    if (name === 'street') t = V3(0, 8, 0);
    if (instant) { camera.position.copy(p); controls.target.copy(t); controls.update(); } else tween(p, t, 1100);
    if (name !== 'iso' || !instant) saved = null;
  }
  function select(id) {
    const pr = selId; selId = id; if (pr) paint(pr); if (id) paint(id);
    if (!id) { outline.visible = false; if (saved) { tween(saved.p, saved.t, 900); saved = null; } return; }
    const o = plotObjs.get(id); if (!o) return;
    const r = o.r, c = o.c; outline.visible = true; outline.scale.set(r.x1 - r.x0 + 0.6, 1.2, r.y1 - r.y0 + 0.6); outline.position.set(X(c.x), 0.6, Z(c.y));
    if (!saved) saved = { p: camera.position.clone(), t: controls.target.clone() };
    const tgt = V3(X(c.x) - 18, 0, Z(c.y)), dir = camera.position.clone().sub(controls.target); dir.y = 0; if (dir.lengthSq() < 1) dir.set(0, 0, 1); dir.normalize();
    const dist = Math.min(220, Math.max(95, Math.max(r.x1 - r.x0, r.y1 - r.y0) * 3.2 + 40)); tween(V3(tgt.x + dir.x * dist * 0.62, dist * 0.7, tgt.z + dir.z * dist * 0.62), tgt, 1000);
  }
  // walkthrough
  function startWalk() {
    stopPresent(); const g = (data.project.layout?.gates || [])[0] || { x: bb.minX, y: C.y }; saved = null;
    walk = { yaw: -Math.PI / 2, pitch: -0.04, pos: V3(X(g.x) + 14, 5.8, Z(g.y)), keys: {}, drag: null, fov: camera.fov }; controls.enabled = false; camera.fov = 68; camera.updateProjectionMatrix(); camera.rotation.order = 'YXZ'; renderer.domElement.style.cursor = 'grab';
  }
  function stopWalk() { if (!walk) return; walk = null; controls.enabled = true; camera.fov = 45; camera.updateProjectionMatrix(); camera.rotation.order = 'XYZ'; setView('iso'); host.onWalkEnd?.(); }
  addEventListener('keydown', (e) => { if (walk) { walk.keys[e.key.toLowerCase()] = true; if (e.key === 'Escape') stopWalk(); } if (pres && e.key === 'Escape') { stopPresent(); host.onPresentEnd?.(); } });
  addEventListener('keyup', (e) => { if (walk) walk.keys[e.key.toLowerCase()] = false; });
  // cinematic presentation
  function startPresent() {
    stopWalk(); const g = (data.project.layout?.gates || [])[0] || { x: bb.minX, y: C.y }, ex = (data.project.layout?.gates || [])[1] || { x: bb.maxX, y: C.y };
    const am = (t) => (data.amenities || []).find((a) => a.type === t), mid = (a) => (a ? V3(X((a.rect.x0 + a.rect.x1) / 2), 0, Z((a.rect.y0 + a.rect.y1) / 2)) : V3(0, 0, 0));
    const club = mid(am('club')), gar = mid(am('garden')), d = SIZE;
    pres = { i: 0, t0: performance.now(), kf: [
      { p: V3(-d * 0.7, d * 0.55, d * 0.7), t: V3(0, 0, 0), dur: 5500 }, { p: V3(X(g.x) - 60, 22, Z(g.y) + 10), t: V3(X(g.x) + 140, 3, Z(g.y)), dur: 5000 },
      { p: V3(X(g.x) + 150, 26, Z(g.y) + 6), t: V3(X(ex.x), 3, Z(ex.y)), dur: 7000 }, { p: V3(club.x + 60, 55, club.z + 120), t: V3(club.x, 14, club.z), dur: 5500 },
      { p: V3(gar.x - 40, 70, gar.z + 120), t: V3(gar.x, 0, gar.z), dur: 5000 }, { p: V3(0, d * 1.05, d * 0.3), t: V3(0, 0, 0), dur: 5500 }], from: null };
    pres.from = { p: camera.position.clone(), t: controls.target.clone() }; controls.enabled = false; labelGroup.visible = true;
    plotObjs.forEach((o) => { o.mat.userData.pulse = o.p.status === 'Available'; });
  }
  function stopPresent() { if (!pres) return; pres = null; controls.enabled = true; plotObjs.forEach((o) => { o.mat.userData.pulse = false; paint(o.p.id); }); labelGroup.visible = labelsOn; setView('iso'); }

  // -------------------------------------------------------------- loop ----
  const tmp = new THREE.Vector3();
  function frame() {
    if (dead) return; requestAnimationFrame(frame); if (!active) return; const dt = Math.min(clock.getDelta(), 0.1), now = performance.now();
    if (tweens) { const k = Math.min(1, (now - tweens.t0) / tweens.dur), e = ease(k); camera.position.lerpVectors(tweens.p0, tweens.p1, e); controls.target.lerpVectors(tweens.t0v, tweens.t1, e); if (k >= 1) tweens = null; }
    if (walk) {
      const sp = (walk.keys.shift ? 70 : 28) * dt, f = (walk.keys.w || walk.keys.arrowup ? 1 : 0) - (walk.keys.s || walk.keys.arrowdown ? 1 : 0), s = (walk.keys.d ? 1 : 0) - (walk.keys.a ? 1 : 0);
      walk.yaw -= ((walk.keys.arrowleft ? 1 : 0) - (walk.keys.arrowright ? 1 : 0)) * dt * 1.6;
      walk.pos.x += (-Math.sin(walk.yaw) * f + Math.cos(walk.yaw) * s) * sp; walk.pos.z += (-Math.cos(walk.yaw) * f - Math.sin(walk.yaw) * s) * sp;
      walk.pos.x = Math.max(-SIZE * 0.9, Math.min(SIZE * 0.9, walk.pos.x)); walk.pos.z = Math.max(-SIZE * 0.9, Math.min(SIZE * 0.9, walk.pos.z));
      camera.position.copy(walk.pos); camera.rotation.set(walk.pitch, walk.yaw, 0);
    } else if (pres) {
      const kf = pres.kf[pres.i], prev = pres.i ? pres.kf[pres.i - 1] : pres.from, pp = prev.p, pt = prev.t, k = Math.min(1, (now - pres.t0) / kf.dur);
      camera.position.lerpVectors(pp, kf.p, ease(k)); controls.target.lerpVectors(pt, kf.t, ease(k)); camera.lookAt(controls.target);
      if (pres.i === 0) { const a = now * 0.00012; camera.position.applyAxisAngle(V3(0, 1, 0), Math.sin(a) * 0.05); }
      if (k >= 1) { pres.i = (pres.i + 1) % pres.kf.length; pres.t0 = now; if (pres.i === 0) pres.from = { p: camera.position.clone(), t: controls.target.clone() }; }
    } else controls.update();
    const pulse = 0.18 + 0.16 * Math.sin(now * 0.004);
    plotObjs.forEach((o) => { if (o.mat.userData.pulse || o.mat.userData.glow) { o.mat.emissive.set((STATUS[o.p.status] || STATUS.Available).c); o.mat.emissiveIntensity = pulse + 0.1; } });
    renderer.render(scene, camera);
  }
  function resize() { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (data && !resize.ok) { resize.ok = true; setView('iso', true); } }
  new ResizeObserver(resize).observe(el); resize(); frame();

  return {
    rebuild, resize, select, setView, startWalk, stopWalk, startPresent, stopPresent, clearMeasure,
    refreshPlot(id) { const p = data.plots.find((x) => x.id === id); if (p) { buildPlot(p); applyFilter(); } else { rebuild(); } },
    setFilter(s) { filter = s; applyFilter(); }, setTool(t) { tool = t; if (t !== 'measure') clearMeasure(); renderer.domElement.style.cursor = t === 'select' ? 'grab' : 'crosshair'; },
    setSatellite(b) { sat = b; applySat(); }, setLabels(b) { labelsOn = b; if (labelGroup) labelGroup.visible = b; plotObjs.forEach((o) => (o.lbl.visible = b && (!filter || filter.has(o.p.id)))); },
    setPlaces(list) { places = list || []; if (placeGroup) { world.remove(placeGroup); } buildPlaces(); }, showPlaces(b) { if (placeGroup) placeGroup.visible = b; }, dispose() { dead = true; active = false; controls.dispose(); renderer.dispose(); renderer.domElement.remove(); }, setActive(b) { active = b; if (b) { clock.getDelta(); resize(); } }, isSat: () => sat, inWalk: () => !!walk, inPresent: () => !!pres,
  };
}
