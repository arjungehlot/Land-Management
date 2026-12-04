import React from 'react';
import { useStore, S } from '../lib/store.js';
export default function Toasts() {
  useStore();
  return <div className="pointer-events-none fixed bottom-5 left-1/2 z-[200] flex -translate-x-1/2 flex-col items-center gap-2">{S.toasts.map((t) => <div key={t.id} className={'rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ' + (t.err ? 'bg-red-600' : 'bg-slate-900')}>{t.msg}</div>)}</div>;
}
