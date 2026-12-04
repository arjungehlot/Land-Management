import React from 'react';
import { num } from '../lib/store.js';

export function Donut({ items, size = 150 }) {
  const tot = items.reduce((a, i) => a + i.value, 0) || 1, r = size / 2 - 14, c = 2 * Math.PI * r; let off = 0;
  return (
    <svg width={size} height={size}><circle r={r} cx={size / 2} cy={size / 2} fill="none" stroke="#eef2ee" strokeWidth="20" />
      {items.filter((i) => i.value).map((i) => { const len = (i.value / tot) * c, el = <circle key={i.label} r={r} cx={size / 2} cy={size / 2} fill="none" stroke={i.color} strokeWidth="20" strokeDasharray={`${len - 1.5} ${c - len + 1.5}`} strokeDashoffset={-off} transform={`rotate(-90 ${size / 2} ${size / 2})`} />; off += len; return el; })}
      <text x="50%" y="48%" textAnchor="middle" fontFamily="Fraunces,serif" fontSize="26" fontWeight="700" fill="#0f172a">{tot}</text><text x="50%" y="62%" textAnchor="middle" fontSize="10" fill="#94a3b8">PLOTS</text></svg>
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
export function utilization(st, plots) { const o = { ...st }; if (plots) { o.plots = plots.reduce((a, p) => a + p.area, 0); const rest = o.roads + o.park + o.club + o.utility; o.other = Math.max(0, o.total - o.plots - rest); } return o; }
export function UtilBar({ u, compact }) {
  const tot = u.total || 1;
  return (
    <div><div className="flex h-3.5 overflow-hidden rounded-full bg-slate-100">{UT.map(([k, , c]) => <i key={k} style={{ width: `${(u[k] / tot) * 100}%`, background: c }} title={k} />)}</div>
      <div className={compact ? "mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]" : "mt-3 grid grid-cols-1 gap-x-5 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3"}>{UT.map(([k, l, c]) => <div key={k} className={compact ? "flex items-center gap-1.5" : "flex items-center gap-2 text-sm"}><i className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} /><span className="truncate text-slate-500">{l}</span><b className={compact ? "ml-auto hidden" : "ml-auto"}>{num(u[k])}</b><span className={compact ? "ml-auto" : "w-12 text-right text-xs text-slate-400"}>{((u[k] / tot) * 100).toFixed(1)}%</span></div>)}</div></div>
  );
}

// ---- compact, container-sized charts (used by the one-screen dashboard) ----
export function useBox() {
  const ref = React.useRef(null), [b, setB] = React.useState({ w: 0, h: 0 });
  React.useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(([e]) => setB({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })); ro.observe(el); return () => ro.disconnect(); }, []);
  return [ref, b];
}
export function FitBars({ labels, series, fmt = (v) => +(+v).toFixed(1), showVals = true }) {
  const [ref, { w, h }] = useBox(), pad = { l: 28, b: 18, t: 10, r: 4 };
  const max = Math.max(1, ...series.flatMap((s) => s.data)) * 1.15, iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, gw = iw / labels.length, bw = Math.max(3, Math.min(24, (gw - 4) / series.length));
  return (
    <div className="relative h-full min-h-0 w-full"><div ref={ref} className="absolute inset-0">
      {w > 40 && h > 40 && <svg width={w} height={h} className="block">
        {[0, 1, 2, 3].map((i) => { const y = pad.t + ih - (ih * i) / 3; return <g key={i}><line x1={pad.l} x2={w - pad.r} y1={y} y2={y} stroke="#eef2ee" /><text x={pad.l - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{fmt((max * i) / 3)}</text></g>; })}
        {labels.map((l, i) => <g key={l + i}><text x={pad.l + gw * i + gw / 2} y={h - 5} textAnchor="middle" fontSize="9" fill="#64748b">{l}</text>
          {series.map((s, k) => { const v = s.data[i], bh = Math.max(v ? 2 : 0, (v / max) * ih), x = pad.l + gw * i + gw / 2 - (bw * series.length) / 2 + k * bw, y = pad.t + ih - bh; return <g key={k}><rect x={x + 0.5} y={y} width={bw - 1} height={bh} rx="2.5" fill={s.color}><title>{`${s.name}: ${fmt(v)}`}</title></rect>{showVals && series.length === 1 && v > 0 && bw >= 12 && <text x={x + bw / 2} y={y - 3} textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#475569">{fmt(v)}</text>}</g>; })}</g>)}
      </svg>}
    </div></div>
  );
}
