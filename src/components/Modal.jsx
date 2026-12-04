import React, { useEffect, useState } from 'react';
import { useStore, S, closeModal } from '../lib/store.js';
import { Icon, Button, inputCls, cx } from './ui.jsx';

function FieldInput({ f, value, set }) {
  if (f.type === 'select') return <select className={inputCls} value={value} onChange={(e) => set(e.target.value)}>{f.options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}</select>;
  if (f.type === 'textarea') return <textarea className={inputCls} rows={2} value={value} onChange={(e) => set(e.target.value)} />;
  if (f.type === 'check') return <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={!!value} onChange={(e) => set(e.target.checked)} />{f.text}</label>;
  return <input className={inputCls} type={f.type || 'text'} step={f.step} required={f.req} placeholder={f.ph} value={value} onChange={(e) => set(e.target.value)} />;
}
const Html = ({ html }) => (typeof html === 'string' ? <div className="text-sm text-slate-600 [&_b]:text-slate-900" dangerouslySetInnerHTML={{ __html: html }} /> : html);

function ModalBody({ cfg }) {
  const [vals, setVals] = useState(() => Object.fromEntries((cfg.fields || []).map((f) => [f.name, f.value ?? (f.type === 'check' ? false : '')])));
  const [busy, setBusy] = useState(false);
  useEffect(() => { const k = (e) => e.key === 'Escape' && closeModal(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const submit = async (e) => {
    e.preventDefault(); if (!cfg.onOk || busy) return; setBusy(true);
    try { const r = await cfg.onOk(vals, closeModal); if (r !== false && S.modalCfg === cfg) closeModal(); } catch (err) { console.error(err); }
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
      <form onSubmit={submit} className={cx('max-h-[92vh] w-full overflow-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/5', cfg.wide ? 'max-w-4xl' : 'max-w-xl')}>
        <div className="flex items-center border-b border-slate-100 px-5 py-3.5"><h3 className="font-display text-lg font-semibold text-slate-900">{cfg.title}</h3><span className="flex-1" /><button type="button" onClick={closeModal} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><Icon n="x" /></button></div>
        <div className="space-y-4 px-5 py-4">
          {cfg.html && <Html html={cfg.html} />}
          {cfg.fields && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{cfg.fields.map((f) => (
            <div key={f.name} className={f.full ? 'sm:col-span-2' : ''}>{f.type !== 'check' && <span className="mb-1 block text-xs font-semibold text-slate-500">{f.label}</span>}<FieldInput f={f} value={vals[f.name]} set={(v) => setVals((s) => ({ ...s, [f.name]: v }))} /></div>))}</div>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">{cfg.extra}<span className="flex-1" /><Button type="button" onClick={closeModal}>Cancel</Button>{cfg.onOk && <Button type="submit" v="pri" disabled={busy}>{busy ? 'Please wait…' : cfg.ok || 'Save'}</Button>}</div>
      </form>
    </div>
  );
}
export default function ModalHost() { useStore(); return S.modalCfg ? <ModalBody key={S.modalCfg.title + (S.modalCfg.__k ||= Math.random())} cfg={S.modalCfg} /> : null; }
