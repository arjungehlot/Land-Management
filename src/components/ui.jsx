import React from 'react';
import { initials } from '../lib/store.js';
import * as E from '../lib/engine.js';

const ICONS = {
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', briefcase: 'M3 7h18v13H3zM8 7V4h8v3M3 13h18', phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z', settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z', globe: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  cube: 'M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 0v10m0 0 9-5m-9 5L3 7m9 15V12', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', map: 'M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Zm0 0v16m6-14v16', chart: 'M4 20V10m6 10V4m6 16v-8m6 8H2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.87M14 3.13a4 4 0 0 1 0 7.75M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', cal: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 13h8M8 17h8', shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z', search: 'M21 21l-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z', layers: 'M12 2 2 7l10 5 10-5-10-5Zm-10 10 10 5 10-5M2 17l10 5 10-5',
  cursor: 'M5 3l14 7-6 2-2 6L5 3Z', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z', ruler: 'M3 17 17 3l4 4L7 21l-4-4Zm5-1 2 2m1-5 2 2m1-5 2 2', tree: 'M12 22v-6m0 0a6 6 0 1 0-4-10.5A5 5 0 0 0 7 16h10a5 5 0 0 0-1-10', home: 'M3 11 12 3l9 8v10h-6v-6H9v6H3V11Z',
  trash: 'M3 6h18M8 6V4h8v2m-9 0 1 15h8l1-15', undo: 'M3 7v6h6M3 13a9 9 0 1 0 3-7', redo: 'M21 7v6h-6m6 0a9 9 0 1 1-3-7', sat: 'M12 12m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M3 12h2m14 0h2M12 3v2m0 14v2', top: 'M3 3h18v18H3zM3 12h18M12 3v18', walk: 'M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM9 22l2-7-3-3 2-6 3 2 3 1M11 15l3 3 1 4', play: 'M5 3l14 9-14 9V3Z', full: 'M4 9V4h5M20 9V4h-5M4 15v5h5m11-5v5h-5', reset: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5',
  wall: 'M3 5h18v4H3zM3 9h9v5H3zM12 9h9v5h-9zM3 14h18v5H3z', tag: 'M3 12V3h9l9 9-9 9-9-9Zm5-5h.01', x: 'M18 6 6 18M6 6l12 12', plus: 'M12 5v14M5 12h14', check: 'M20 6 9 17l-5-5', chev: 'm9 6 6 6-6 6', menu: 'M3 6h18M3 12h18M3 18h18', share: 'M4 12v8h16v-8M16 6l-4-4-4 4m4-4v14', down: 'M12 3v12m0 0-4-4m4 4 4-4M4 21h16', label: 'M4 4h16v10H9l-5 5V4Z', magic: 'M5 3v4m-2-2h4m12 2v4m-2-2h4M13 7l-9 9 4 4 9-9-4-4Z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
export const Icon = ({ n, s = 17, className = '' }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}><path d={ICONS[n] || ICONS.cube} /></svg>
);

const cx = (...a) => a.filter(Boolean).join(' ');
export { cx };

const BTN = {
  base: 'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition select-none disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap',
  pri: 'bg-brand-700 text-white hover:bg-brand-800 shadow-sm', gold: 'bg-gold-500 text-white hover:bg-gold-600 shadow-sm', soft: 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100', danger: 'bg-white text-red-600 border border-red-200 hover:bg-red-50',
  sm: 'px-2.5 py-1.5 text-xs', md: 'px-3.5 py-2 text-sm', lg: 'px-4 py-2.5 text-sm',
};
export function Button({ v = 'soft', size = 'md', className = '', children, ...p }) {
  return <button {...p} className={cx(BTN.base, BTN[v], BTN[size], className)}>{children}</button>;
}
export const Card = ({ title, sub, action, className = '', children, pad = true }) => (
  <section className={cx('bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(16,40,24,.04),0_8px_24px_-12px_rgba(16,40,24,.10)]', className)}>
    {(title || action) && <header className="flex items-center gap-2 px-5 pt-4"><h3 className="font-display text-[15px] font-semibold text-slate-900">{title}{sub && <small className="ml-2 font-sans text-xs font-normal text-slate-400">{sub}</small>}</h3><span className="flex-1" />{action}</header>}
    <div className={pad ? 'p-5' : ''}>{children}</div>
  </section>
);
export const PageHead = ({ title, sub, children }) => (
  <div className="mb-5 flex flex-wrap items-end gap-3"><div><h1 className="font-display text-2xl font-semibold text-slate-900">{title}</h1>{sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}</div><span className="flex-1" /><div className="flex flex-wrap items-center gap-2">{children}</div></div>
);
export const BADGE = { Available: 'bg-emerald-50 text-emerald-700 ring-emerald-200', Reserved: 'bg-amber-50 text-amber-700 ring-amber-200', Booked: 'bg-blue-50 text-blue-700 ring-blue-200', Sold: 'bg-red-50 text-red-700 ring-red-200', Hold: 'bg-violet-50 text-violet-700 ring-violet-200', Blocked: 'bg-slate-100 text-slate-600 ring-slate-300', Under: 'bg-pink-50 text-pink-700 ring-pink-200' };
export const StatusBadge = ({ s }) => (
  <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset', BADGE[s.split(' ')[0]] || BADGE.Blocked)}><i className="h-1.5 w-1.5 rounded-full" style={{ background: E.STATUS[s]?.c }} />{s}</span>
);
export const Chip = ({ children, className = '' }) => <span className={cx('inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600', className)}>{children}</span>;
export const Avatar = ({ name, size = 36, className = '' }) => {
  const hue = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return <span className={cx('inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', className)} style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg,hsl(${hue} 55% 48%),hsl(${(hue + 40) % 360} 60% 38%))` }}>{initials(name)}</span>;
};
export const Kpi = ({ label, value, sub, color = '#c9962c', icon }) => (
  <div className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(16,40,24,.04)]"><i className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{icon && <Icon n={icon} s={14} />}{label}</div><div className="mt-1 font-display text-2xl font-semibold text-slate-900">{value}</div><div className="text-xs text-slate-500">{sub || '\u00a0'}</div></div>
);
export const Empty = ({ children }) => <div className="py-8 text-center text-sm text-slate-400">{children}</div>;
export const inputCls = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50';
export const Input = (p) => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = ({ children, className, ...p }) => <select {...p} className={cx(inputCls, 'pr-8', className)}>{children}</select>;
export const Field = ({ label, children, className = '' }) => <label className={cx('block', className)}><span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>{children}</label>;
export const Tabs = ({ items, value, onChange, className = '' }) => (
  <div className={cx('inline-flex rounded-xl bg-slate-100 p-1', className)}>{items.map(([k, l]) => <button key={k} onClick={() => onChange(k)} className={cx('rounded-lg px-3 py-1.5 text-xs font-semibold transition', value === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{l}</button>)}</div>
);
export const THead = ({ cols }) => <thead><tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-400">{cols.map((c, i) => <th key={i} className={cx('px-3 py-2 font-semibold', typeof c === 'object' && c.num && 'text-right')}>{typeof c === 'object' ? c.t : c}</th>)}</tr></thead>;

// compact data table with a fixed (sticky) header; rows are passed as children
export const DTable = ({ cols, children, max = 'calc(100vh - 9.5rem)', min = 760, className = '' }) => (
  <div className={cx('thin-scroll overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm', className)} style={{ maxHeight: max }}>
    <table className="w-full border-separate border-spacing-0 text-[12.5px]" style={{ minWidth: min }}>
      <thead className="sticky top-0 z-10"><tr>{cols.map((c, i) => <th key={i} className={cx('whitespace-nowrap border-b border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400', typeof c === 'object' && c.num ? 'text-right' : 'text-left')}>{typeof c === 'object' ? c.t : c}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
export const TD = 'border-b border-slate-100 px-2.5 py-1.5 ';
export const rowCls = (i) => cx('transition-colors hover:bg-brand-50/50', i % 2 ? 'bg-slate-50/40' : 'bg-white');
export const IconBtn = ({ n, title, danger, ...p }) => <button type="button" title={title} {...p} className={cx('grid h-6 w-6 place-items-center rounded-md text-slate-400 transition', danger ? 'hover:bg-red-50 hover:text-red-600' : 'hover:bg-brand-50 hover:text-brand-700', p.className)}><Icon n={n} s={13} /></button>;
