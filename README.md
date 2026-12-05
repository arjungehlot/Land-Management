# PlotWise – 3D Land Plotting & Sales Management (React + Tailwind + Google Maps)

## Run (no install needed)
`start.bat`  (or `node server.js`) → http://localhost:3000  
The ready-built app is in `dist/`. Restart the server after updating files.

## Develop (React + Tailwind + Vite)
`npm install` → `npm run dev` (UI on :5173, API proxied to :3000, run `node server.js` too) → `npm run build` refreshes `dist/`.

## Maps (free, no key)
Land selection and Map view use Leaflet + Esri satellite imagery + OpenStreetMap (place search: Nominatim). No API key or billing. Needs internet.
1. **Lands → Add land → Satellite map**: search the place, click the land's corners (drag dots to adjust), preview the plot division on the imagery, create.
2. **Land studio (Map view)**: *Mark / change land* → click your land's corners on the satellite image → *Next: divide* → set size/roads/garden → *Preview on map* → *Apply & save*. Then *Edit plots* (click plots on the map → Merge / Split / Resize / Remove / Renumber) and *3D model*. 3D loads Three.js (from node_modules in dev, from a CDN in the prebuilt `dist/`).
3. Map view also shows plots over the satellite image; click a plot for details and neighbours. Existing lands: *Place on map*.

## Neighbours
Clicking a plot lists neighbouring plots (same row and across the road) with owner name, occupation, domain and city.
Public page (`/project/<slug>`) shows only first name + initial, and only when the project's neighbour sharing is on (default for new lands). Share buyer details only with their consent.

## Notes
- Roles are switched from the top-right menu (role checks are enforced by the server; this is not a real login).
- 3D view is disabled (`src/config.js` → `SHOW_3D`). `legacy/` holds the previous vanilla-JS app (used only if `dist/` is missing).

## AI features
Put `AI_API_KEY=...` in `.env` (see `.env.example`; optional `AI_MODEL`, `AI_BASE_URL`) and **restart `node server.js`** — the key is read only at start-up and stays on the server.
AI is used for: planner (Hindi/English/Hinglish prompt → layout), plot listing text, nearby-location summary, CRM WhatsApp follow-ups, and the Dashboard "Ask AI" / "AI insights".

## Import a layout PDF (2D + 3D automatically)
Lands → **Import PDF**. Drop the architect's vector PDF (plot numbers and sizes must be real text, not a scanned picture).
The server reads every plot number (e.g. `VALLEY B/01`), finds the plot outline around it, calibrates the scale from the printed sizes (`30'x50'`) and builds the land: 2D plan, 3D model, statuses, buyers, payments — all the normal tools work on it.
Needs `npm install` (adds `pdfjs-dist`). Layouts with more than 500 plots use a lighter 3D view (plain coloured plots, no houses/labels) so the browser stays fast.
Not read from a PDF: roads, plot facing, corner flags, parks/amenities, villa/shop plots without a `A/01`-style number.

## Import from a picture (paste or file)
On **Lands → Import** you can drop a layout **PDF or picture** (PNG, JPG, WebP, GIF, BMP, AVIF…) or copy any picture and press **Ctrl+V** on the page.
Pictures are read in the browser: plot-shaped regions become plots, sizes are scaled from the "typical plot size" you enter, and – if `AI_API_KEY` is set – the plot numbers printed on the picture are read by AI (`/api/import/labels`, key stays on the server). Without AI the plots are numbered A-01, A-02 … Picture import is approximate; vector PDFs stay the exact route.
