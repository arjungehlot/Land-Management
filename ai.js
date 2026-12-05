// Server-side AI helpers (OpenAI-compatible). The key lives only in .env (AI_API_KEY) – it is never sent to the browser.
import fs from 'node:fs';
import path from 'node:path';

export function loadEnv(dir) {
  try {
    for (const line of fs.readFileSync(path.join(dir, '.env'), 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line); if (!m || line.trim().startsWith('#')) continue;
      let v = m[2]; if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined || process.env[m[1]] === '') process.env[m[1]] = v;
    }
  } catch {}
}
export const aiEnabled = () => !!process.env.AI_API_KEY;
export const aiModel = () => process.env.AI_MODEL || 'gpt-4o-mini';

async function chat({ system, user, json = false, max = 700, temperature = 0.4 }) {
  if (!aiEnabled()) { const e = new Error('AI is not set up. Add AI_API_KEY=your_key to the .env file and restart the server.'); e.status = 503; throw e; }
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const body = { model: aiModel(), temperature, max_tokens: max, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
  if (json) body.response_format = { type: 'json_object' };
  const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.AI_API_KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.error?.message ? 'AI service: ' + j.error.message : 'AI service error ' + r.status); e.status = r.status === 401 ? 502 : 502; throw e; }
  return j.choices?.[0]?.message?.content?.trim() || '';
}
const parse = (s) => { try { return JSON.parse(s); } catch { const m = /\{[\s\S]*\}/.exec(s); if (m) try { return JSON.parse(m[0]); } catch {} return null; } };
const J = (o, n = 12000) => JSON.stringify(o ?? {}).slice(0, n);
const COMMON = 'The company sells residential plots in India. Use Indian formats: ₹, lakh, crore, sq ft / sq yd. Be accurate, never invent facts that are not in the data.';

export const TASKS = {
  // natural-language planning request -> layout parameters
  async layout(b) {
    const out = await chat({ json: true, max: 400, temperature: 0.1, system: `You turn a land-planning request (English, Hindi or Hinglish) into parameters for a plot layout generator. Return ONLY JSON: {"params":{...},"notes":["short human readable line per parameter"]}. Allowed params (include only what the request states or clearly implies): requiredPlots (int), plotArea (sq ft per plot), mainRoadWidth (ft), roadWidth (internal road ft), parkPct, clubPct, utilityPct (percent of land), numbering ("block"|"row"|"sequential"), mixed (boolean, mix of plot orientations). Convert sq yd (×9), sq m (×10.76), gaj (×9), bigha/acre if given. The land is ${Math.round(+b.area || 0)} sq ft.`, user: String(b.prompt || '').slice(0, 800) });
    const j = parse(out) || {}; return { params: j.params || {}, notes: j.notes || [] };
  },
  // marketing listing for one plot
  async listing(b) {
    const lang = b.lang === 'hi' ? 'Hindi (Devanagari)' : 'English';
    return { text: await chat({ max: 450, temperature: 0.7, system: `You write short, honest, appealing real-estate listings. ${COMMON} Write in ${lang}. 70-100 words, 1 short paragraph + 3 bullet highlights starting with "•". Use only the facts given (size, facing, corner, road, price, nearby places with distances). No exaggerated claims, no guaranteed returns.`, user: J({ project: b.project, plot: b.plot, nearby: b.nearby }) }) };
  },
  // why-this-location summary from nearby places
  async location(b) {
    const out = await chat({ json: true, max: 450, temperature: 0.4, system: `You summarise a plotted development's location for buyers. ${COMMON} Return ONLY JSON {"headline":"max 12 words","bullets":["4 to 5 short bullets, each using real distances from the data (e.g. 'Hospital 1.2 km – KGMU')"],"watch":"one honest consideration or what to verify on site (max 20 words)"}.`, user: J({ project: b.project, nearby: b.nearby }) });
    return parse(out) || { headline: 'Location summary', bullets: [], watch: '' };
  },
  // follow-up message for a lead
  async followup(b) {
    const lang = b.lang === 'hi' ? 'Hindi (Devanagari)' : b.lang === 'hinglish' ? 'Hinglish (Hindi in Roman script)' : 'English';
    return { text: await chat({ max: 220, temperature: 0.7, system: `You are a polite, professional real-estate sales executive writing a WhatsApp follow-up. ${COMMON} Language: ${lang}. Max 60 words, warm, one clear next step (site visit or call), no pressure tactics, no false urgency. Use the customer's first name. End with the executive's name.`, user: J({ lead: b.lead, plot: b.plot, project: b.project, salesPerson: b.salesPerson }) }) };
  },
  // free-form question about the project data
  async ask(b) {
    return { text: await chat({ max: 600, temperature: 0.2, system: `You are the business analyst for a plotted-land developer. Answer ONLY from the JSON data provided (project summary, plots, payments, leads). ${COMMON} Be concise: lead with the answer, then 2-4 short supporting points. Use plain text with "•" bullets. If the data cannot answer, say what is missing. Never reveal personal data beyond what is asked.`, user: `DATA:\n${J(b.context, 14000)}\n\nQUESTION: ${String(b.question || '').slice(0, 500)}` }) };
  },
  // dashboard insights
  async insights(b) {
    const out = await chat({ json: true, max: 650, temperature: 0.3, system: `You review a plotted-land project's sales data for the owner. ${COMMON} Return ONLY JSON {"insights":[{"title":"max 6 words","detail":"one sentence with numbers","tone":"good|warn|info","action":"one concrete next step"}]} with 4 items: sales momentum, inventory/blocks that are slow, collections/outstanding risk, and a pricing or marketing opportunity. Use only the data.`, user: J(b.context, 14000) });
    return { insights: (parse(out) || {}).insights || [] };
  },
};

// reads the plot numbers printed on one tile of a layout picture (vision). Returns [{t,x,y}] with x,y as fractions 0..1 of the tile.
export async function readLabels(buf, mime = 'image/jpeg') {
  const out = await chat({ json: true, max: 2500, temperature: 0, system: 'You read plot numbers from a residential land layout drawing. Return ONLY JSON {"labels":[{"t":"plot number exactly as printed","x":0.0,"y":0.0}]} where x,y are the centre of that number as fractions (0-1) of the image width and height (y from the top). Include only plot numbers (e.g. 12, A-07, B/14), never road names, sizes like 30x60, areas or compass letters. Skip text that is cut off at the image edge. If none are visible return {"labels":[]}.',
    user: [{ type: 'text', text: 'List every plot number visible in this tile.' }, { type: 'image_url', image_url: { url: `data:${mime};base64,${buf.toString('base64')}`, detail: 'high' } }] });
  const o = parse(out) || {}; return (Array.isArray(o.labels) ? o.labels : []).map((l) => ({ t: String(l.t ?? '').slice(0, 14), x: +l.x, y: +l.y })).filter((l) => l.t && l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1).slice(0, 400);
}
