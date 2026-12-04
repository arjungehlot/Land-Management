import React, { useEffect, useState } from 'react';
import { S, modal, toast, api } from '../lib/store.js';
import { Button, Icon, Select } from './ui.jsx';

// text-generating AI task shown inside a modal: edit, regenerate, copy, share on WhatsApp
function AiText({ task, body, langs, phone }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(true), [lang, setLang] = useState(langs?.[0]?.[0] || 'en'), [err, setErr] = useState('');
  const run = async (l = lang) => { setBusy(true); setErr(''); try { const r = await api.post('/ai/' + task, { ...body, lang: l }); setText(r.text || ''); } catch (e) { setErr(e.message); } setBusy(false); };
  useEffect(() => { run(); }, []);
  const wa = () => window.open(`https://wa.me/${String(phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank');
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500"><span className="grid h-6 w-6 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white"><Icon n="magic" s={13} /></span>Written by AI from your project data — review before sharing.{langs && <Select className="ml-auto w-36 !py-1 text-xs" value={lang} onChange={(e) => { setLang(e.target.value); run(e.target.value); }}>{langs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</div>
      {busy ? <div className="grid h-40 place-items-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400"><span className="animate-pulse">✨ Writing…</span></div> : err ? <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</div> : <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className="w-full rounded-xl border border-slate-200 p-3 text-sm leading-relaxed focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20" />}
      <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={() => run()}><Icon n="magic" s={13} />Regenerate</Button><Button size="sm" disabled={busy || !text} onClick={() => { navigator.clipboard?.writeText(text); toast('Copied'); }}>Copy</Button>{phone !== undefined && <Button size="sm" v="pri" disabled={busy || !text} onClick={wa}>Send on WhatsApp</Button>}</div>
    </div>
  );
}
export const openAiText = ({ title, task, body, langs, phone }) => modal({ title: '✨ ' + title, html: <AiText task={task} body={body} langs={langs} phone={phone} /> });
export const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['hinglish', 'Hinglish']];
