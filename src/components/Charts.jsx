import React from 'react';
import { num } from '../lib/store.js';

export function Donut({ items, size = 150 }) {
  const tot = items.reduce((a, i) => a + i.value, 0) || 1, sw = Math.max(12, size * 0.13), r = size / 2 - sw / 2 - 2, c = 2 * Math.PI * r, live = items.filter((i) => i.value), gap = live.length > 1 ? 3 : 0; let off = 0;
  return (
    <svg width={size} height={size} className="block"><circle r={r} cx={size / 2} cy={size / 2} fill="none" stroke="#eef1ee" strokeWidth={sw} />
      {live.map((i) => { const len = (i.value / tot) * c, vis = Math.max(1.5, len - gap), el = <circle key={i.label} r={r} cx={size / 2} cy={size / 2} fill="none" stroke={i.color} strokeWidth={sw} strokeLinecap="butt" strokeDasharray={`${vis} ${c - vis}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`}><title>{`${i.label}: ${i.value}`}</title></circle>; off += len; return el; })}
      <text x="50%" y="49%" textAnchor="middle" fontFamily="Inter,sans-serif" fontSize={size * 0.21} fontWeight="700" fill="#0f172a" letterSpacing="-0.5">{num(tot)}</text><text x="50%" y="49%" dy={size * 0.13} textAnchor="middle" fontFamily="Inter,sans-serif" fontSize="9" fontWeight="600" letterSpacing="1" fill="#94a3b8">PLOTS</text></svg>
  );
}
export function Bars({ labels, series, h = 180, fmt = (v) => +(+v).toFixed(1) }) {
  const W = 520, pad = { l: 38, b: 24, t: 10, r: 6 }, iw = W - pad.l - pad.r, ih = h - pad.t - pad.b, max = Math.max(1, ...series.flatMap((s) => s.data)) * 1.12, gw = iw / labels.length, bw = Math.min(22, (gw - 6) / series.length);
  return (
    <div><svg viewBox={`0 0 ${W} ${h}`} width="100%">
      {[0, 1, 2, 3, 4].map((i) => { const y = pad.t + ih - (ih * i) / 4; return <g key={i}><line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#eef2ee" /><text x={pad.l - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{fmt((max * i) / 4)}</text></g>; })}
      {labels.map((l, i) => <g key={l}><text x={pad.l + gw * i + gw / 2} y={h - 8} textAnchor="middle" fontSize="9.5" fill="#64748b">{l}</text>{series.map((s, k) => { const v = s.data[i], bh = (v / max) * ih, x = pad.l + gw * i + gw / 2 - (bw * series.length) / 2 + k * bw; return <rect key={k} x={x} y={pad.t + ih - bh} width={bw - 2} height={Math.max(0, bh)} rx="3" fill={s.color}><title>{l}: {fmt(v)}</title></rect>; })}</g>)}
    </svg><div className="mt-1 flex justify-center gap-4 text-xs text-slate-500">{series.map((s) => <span key={s.name}><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}</div></div>
  );
}
export const UT = [['plots', 'Plots', '#3b82f6'], ['roads', 'Roads', '#64748b'], ['park', 'Park / Garden', '#22c55e'], ['club', 'Club House', '#8b5cf6'], ['utility', 'Parking & Utility', '#f59e0b'], ['other', 'Other / Reserved', '#cbd5e1']];
export function utilization(st, plots, land) {
  const o = { total: 0, roads: 0, park: 0, club: 0, utility: 0, ...st }; for (const k of ['total', 'roads', 'park', 'club', 'utility']) o[k] = +o[k] || 0;
  if (plots) { o.plots = plots.reduce((a, p) => a + (+p.area || 0), 0); const rest = o.roads + o.park + o.club + o.utility; o.total = Math.max(o.total || +land || 0, o.plots + rest); o.other = Math.max(0, o.total - o.plots - rest); }
  return o;
}
export function UtilBar({ u, compact }) {
  const tot = u.total || 1;
  return (
    <div><div className={compact ? "flex h-2 gap-px overflow-hidden rounded-full bg-slate-100" : "flex h-3.5 overflow-hidden rounded-full bg-slate-100"}>{UT.map(([k, , c]) => <i key={k} style={{ width: `${(u[k] / tot) * 100}%`, background: c }} title={k} />)}</div>
      <div className={compact ? "mt-1.5 grid grid-cols-2 gap-x-3 gap-y-px text-[10.5px]" : "mt-3 grid grid-cols-1 gap-x-5 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3"}>{UT.map(([k, l, c]) => <div key={k} className={compact ? "flex items-center gap-1.5" : "flex items-center gap-2 text-sm"}><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: c }} /><span className="truncate text-slate-500">{l}</span><b className={compact ? "ml-auto hidden" : "ml-auto"}>{num(u[k])}</b><span className={compact ? "ml-auto" : "w-12 text-right text-xs text-slate-400"}>{((u[k] / tot) * 100).toFixed(1)}%</span></div>)}</div></div>
  );
}

// ---- compact, container-sized charts (used by the one-screen dashboard) ----
export function useBox() {
  const ref = React.useRef(null), [b, setB] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setB({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, b];
}
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(v + (255 - v) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const niceMax = (m) => { if (m <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(m))), f = m / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
export function FitBars({ labels, series, fmt = (v) => +(+v).toFixed(1), showVals = true, hi = labels.length - 1 }) {
  const [ref, { w, h }] = useBox(), uid = React.useId().replace(/:/g, ''), pad = { l: 26, b: 18, t: 14, r: 4 };
  const raw = Math.max(0, ...series.flatMap((s) => s.data)), max = Math.max(raw < 4 ? 4 : niceMax(raw), 1), iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, gw = iw / labels.length, bw = Math.max(4, Math.min(26, (gw - 6) / series.length));
  return (
    <div className="relative h-full min-h-0 w-full"><div ref={ref} className="absolute inset-0">
      {w > 40 && h > 40 && <svg width={w} height={h} className="block"><defs>{series.map((s, k) => <linearGradient key={k} id={`${uid}b${k}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} /><stop offset="1" stopColor={shade(s.color, 0.55)} /></linearGradient>)}</defs>
        {[0, 1, 2, 3].map((i) => { const y = pad.t + ih - (ih * i) / 3; return <g key={i}><line x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke={i ? '#e8ece8' : '#d9dfd9'} strokeDasharray={i ? '3 4' : ''} /><text x={pad.l - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#9aa5b1">{fmt((max * i) / 3)}</text></g>; })}
        {labels.map((l, i) => <g key={l + i}><text x={pad.l + gw * i + gw / 2} y={h - 5} textAnchor="middle" fontSize="9" fontWeight={i === hi ? 700 : 500} fill={i === hi ? '#0f172a' : '#8a96a3'}>{l}</text>
          {series.map((s, k) => { const v = s.data[i], bh = Math.max(v ? 3 : 0, (v / max) * ih), x = pad.l + gw * i + gw / 2 - (bw * series.length) / 2 + k * bw, y = pad.t + ih - bh; return <g key={k}><rect x={x + 1} y={y} width={bw - 2} height={bh} rx={Math.min(5, (bw - 2) / 2)} fill={`url(#${uid}b${k})`} opacity={i === hi || v === 0 ? 1 : 0.92}><title>{`${l} · ${s.name}: ${fmt(v)}`}</title></rect>{showVals && series.length === 1 && v > 0 && <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#334155">{fmt(v)}</text>}</g>; })}</g>)}
      </svg>}
    </div></div>
  );
}
// smooth area/line chart (revenue vs collections)
const curve = (pts, lo = -1e9, hi = 1e9) => { const cl = (v) => Math.min(hi, Math.max(lo, v)); if (pts.length < 2) return ''; let d = `M${pts[0][0]},${pts[0][1]}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2, t = 0.18; d += `C${p1[0] + (p2[0] - p0[0]) * t},${cl(p1[1] + (p2[1] - p0[1]) * t)} ${p2[0] - (p3[0] - p1[0]) * t},${cl(p2[1] - (p3[1] - p1[1]) * t)} ${p2[0]},${p2[1]}`; } return d; };
export function FitArea({ labels, series, fmt = (v) => +(+v).toFixed(1) }) {
  const [ref, { w, h }] = useBox(), uid = React.useId().replace(/:/g, ''), pad = { l: 28, b: 18, t: 14, r: 10 };
  const raw = Math.max(0, ...series.flatMap((s) => s.data)), max = niceMax(raw || 1), iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, X = (i) => pad.l + (iw * i) / Math.max(1, labels.length - 1), Y = (v) => pad.t + ih - (v / max) * ih;
  return (
    <div className="relative h-full min-h-0 w-full"><div ref={ref} className="absolute inset-0">
      {w > 40 && h > 40 && <svg width={w} height={h} className="block"><defs>{series.map((s, k) => <linearGradient key={k} id={`${uid}a${k}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".32" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
        {[0, 1, 2, 3].map((i) => { const y = pad.t + ih - (ih * i) / 3; return <g key={i}><line x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke={i ? '#e8ece8' : '#d9dfd9'} strokeDasharray={i ? '3 4' : ''} /><text x={pad.l - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#9aa5b1">{fmt((max * i) / 3)}</text></g>; })}
        {labels.map((l, i) => <text key={l + i} x={X(i)} y={h - 5} textAnchor="middle" fontSize="9" fontWeight={i === labels.length - 1 ? 700 : 500} fill={i === labels.length - 1 ? '#0f172a' : '#8a96a3'}>{l}</text>)}
        {series.map((s, k) => { const pts = s.data.map((v, i) => [X(i), Y(v)]), base = pad.t + ih, line = curve(pts, pad.t, base); return <g key={k}><path d={`${line}L${X(labels.length - 1)},${base}L${X(0)},${base}Z`} fill={`url(#${uid}a${k})`} /><path d={line} fill="none" stroke={s.color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          {pts.map(([x, y], i) => (s.data[i] > 0 || i === pts.length - 1) && <circle key={i} cx={x} cy={y} r={i === pts.length - 1 ? 3.6 : 2.6} fill="#fff" stroke={s.color} strokeWidth="2"><title>{`${labels[i]} · ${s.name}: ${fmt(s.data[i])}`}</title></circle>)}</g>; })}
      </svg>}
    </div></div>
  );
}
// horizontal bars with values (inventory by facing)
export function HBars({ items }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return <div className="flex h-full flex-col justify-center gap-1.5">{items.map((i) => <div key={i.label} className="flex items-center gap-2 text-[11px]"><span className="w-10 shrink-0 text-slate-500">{i.label}</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><i className="block h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: `linear-gradient(90deg,${shade(i.color, 0.35)},${i.color})` }} /></div><b className="w-9 text-right tabular-nums text-slate-800">{num(i.value)}</b></div>)}</div>;
}
