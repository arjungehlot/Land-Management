import React, { useRef, useState } from 'react';
import { api } from '../lib/store.js';
import { aiOn, projectContext } from '../lib/aiContext.js';
import { Icon } from './ui.jsx';

const CHIPS = ['Which block is selling best?', 'Who owes the most money?', 'What should I do this week?', 'Which facing is left unsold?'];
const TONE = { good: 'border-emerald-200 bg-emerald-50 text-emerald-800', warn: 'border-amber-200 bg-amber-50 text-amber-800', bad: 'border-red-200 bg-red-50 text-red-800', info: 'border-sky-200 bg-sky-50 text-sky-800' };

// Dashboard "Ask AI" bar + "AI insights" popover; everything the AI sees is built by projectContext()
export function AskAi() {
  const [q, setQ] = useState(''), [ans, setAns] = useState(null), [busy, setBusy] = useState(false), [ins, setIns] = useState(null), [insBusy, setInsBusy] = useState(false), [open, setOpen] = useState(false), ref = useRef();
  if (!aiOn()) return <span className="ml-auto text-[11px] text-slate-400">✨ Add AI_API_KEY in .env to turn on AI</span>;
  const ask = async (t = q) => { if (!t.trim()) return; setQ(t); setBusy(true); setAns(null); setOpen(true); try { setAns((await api.post('/ai/ask', { question: t, context: projectContext() })).text); } catch (e) { setAns('⚠ ' + e.message); } setBusy(false); };
  const insights = async () => { setOpen(true); setAns(null); setInsBusy(true); try { setIns((await api.post('/ai/insights', { context: projectContext() })).insights || []); } catch (e) { setIns([{ title: 'Error', detail: e.message, tone: 'bad' }]); } setInsBusy(false); };
  return (
    <div className="relative ml-auto flex min-w-0 max-w-2xl flex-1 items-center gap-2">
      <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-violet-200 bg-white px-2.5 py-1 shadow-sm focus-within:ring-2 focus-within:ring-violet-400/30">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white"><Icon n="magic" s={13} /></span>
        <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} placeholder="Ask AI about your sales, dues, leads…" className="min-w-0 flex-1 bg-transparent py-1 text-sm focus:outline-none" />
        <button className="rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50" disabled={busy || !q.trim()}>Ask</button>
      </form>
      <button onClick={insights} disabled={insBusy} className="shrink-0 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-60">{insBusy ? 'Analysing…' : '✨ AI insights'}</button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 max-h-[60vh] w-full overflow-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-violet-600">AI assistant</span><button className="text-slate-400 hover:text-slate-700" onClick={() => setOpen(false)}><Icon n="x" s={14} /></button></div>
          {busy || insBusy ? <div className="py-6 text-center text-sm text-slate-400"><span className="animate-pulse">✨ Thinking…</span></div> : ans ? <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{ans}</div> : ins ? <div className="space-y-2">{ins.map((i, k) => <div key={k} className={'rounded-xl border p-2.5 ' + (TONE[i.tone] || TONE.info)}><div className="text-sm font-semibold">{i.title}</div><div className="text-xs opacity-90">{i.detail}</div>{i.action && <div className="mt-1 text-xs font-semibold">→ {i.action}</div>}</div>)}</div> : null}
          {!busy && !insBusy && !ans && !ins && <div className="flex flex-wrap gap-1.5">{CHIPS.map((c) => <button key={c} onClick={() => ask(c)} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-violet-300 hover:bg-violet-50">{c}</button>)}</div>}
          {(ans || ins) && !busy && !insBusy && <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">{CHIPS.map((c) => <button key={c} onClick={() => ask(c)} className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:bg-violet-50">{c}</button>)}</div>}
        </div>
      )}
    </div>
  );
}
