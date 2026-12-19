# Quick Plan

Real-scale house & room floor-plan designer that produces drafting-standard construction drawings
(plans, elevations, sections, 3-view drawings, schedules) — entirely in the browser, no backend.

Thai is the default UI language (switchable to English). Light / Dark / System theme.

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the built `dist/` |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run test` | Unit tests (vitest) |
| `npm run lint` | ESLint |

## Deploy

The build is plain static files with relative asset paths and a hash router (`#/`, `#/p/:id`), so it works on any static host.

- **Netlify:** build command `npm run build`, publish directory `dist`.
- **GitHub Pages:** run `npm run build` and publish `dist/` (e.g. with `actions/upload-pages-artifact` + `actions/deploy-pages`). No 404 redirect trick is needed thanks to the hash router.

## Fonts

`public/fonts/Sarabun-*.ttf` — Sarabun by Cadson Demak, SIL Open Font License (see `public/fonts/OFL.txt`).
