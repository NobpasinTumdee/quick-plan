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

## Keyboard shortcuts

| Key | Command |
|---|---|
| V / H | Select / hand (pan) |
| W / R | Wall / room |
| D / N / O | Door / window / opening (void) |
| F / C | Furniture / column |
| M / T / P | Dimension / text / MEP point |
| S / E | Section / elevation marker |
| Shift+S | Stair |
| Shift+M / Shift+T | Tape measure / leader |
| W (MEP tool) | Wiring mode |
| Space (hold) | Temporary pan |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+D | Copy / paste / cut / duplicate |
| Delete / Backspace | Delete |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| Shift+R (with selection) | Rotate 90° |
| Shift+H / Shift+V | Flip horizontal / vertical |
| X / Shift+X (door/window selected or placing) | Flip opening direction / hinge side |
| Arrows / Shift+arrows | Nudge 10 / 100 mm |
| Shift+1 / Shift+2 / Ctrl+0 | Zoom to fit / zoom to selection / 100% |
| Ctrl+' | Show/hide grid |
| Ctrl+Shift+D | Auto-dimension |
| Ctrl+K | Command palette (DXF export, CSV tables… are here too) |
| Ctrl+S / Ctrl+Shift+S / Ctrl+O | Save file / Save as / Open file |
| Alt+1…7 | Switch view tab |
| Esc | Cancel the current tool step / back to Select |
| ? | Show all shortcuts (shortcut dialog arrives in Phase 10) |

## Printing and CAD

- **Sheets** tab: add A4–A1 sheets, drop in views at a scale, fill in the title block, then **PDF** (vector, Sarabun embedded). Print it at **100% / Actual size**; every sheet carries a scale bar to check.
- **File → Export DXF**: the plan of a storey or any view, as DXF R12 in millimetres with one layer per QuickPlan layer (hatches can be exploded or left out).
- **Library → .qplib**: share custom furniture between projects.

## Fonts

`public/fonts/Sarabun-*.ttf` — Sarabun by Cadson Demak, SIL Open Font License (see `public/fonts/OFL.txt`).

## The `.qplan` file

A `.qplan` is a ZIP archive (written with fflate) that holds everything needed to edit a project:

```
my-project.qplan
├── mimetype        "application/vnd.quickplan+zip"   (first entry, stored uncompressed)
├── manifest.json   { format: "quickplan", schemaVersion, appVersion, createdAt, name }
├── project.json    the Project document (lengths in integer mm; assets referenced by id)
├── thumbnail.png   512 px plan preview
└── assets/<id>.<ext>   underlay images, textures
```

Open a file with **Ctrl+O**, the Import button, or by dropping it on the window. A raw `project.json` is accepted too, which helps with debugging and the crash "Download current work" file. Files are checked with a zod schema and upgraded by `migrate()`. A file from a newer app version is refused with a message instead of being partly loaded.

Your work is autosaved in this browser (IndexedDB). Clearing browser data deletes it, so keep `.qplan` backups (**Ctrl+S**).
