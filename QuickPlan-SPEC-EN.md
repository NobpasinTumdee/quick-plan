# Quick Plan — Real-Scale House & Room Floor-Plan Designer (Prompt + Spec for Claude CLI)

> **To Claude:** This file is the complete prompt and specification for the project. Read the whole file before writing any code, then build in the Phase order given in section 19.
> Do not skip section 1 (Working rules).

---

## 0. Role and goal

You are a senior frontend engineer with a background in CAD and architectural/engineering drafting.
Build a web app called **"Quick Plan"**: a tool for designing house plans and rooms (bedroom, bathroom, living room, kitchen, etc.) at **real scale**.
It must be as easy to use as **Figma**, but its output must be **construction drawings that follow proper drafting conventions**: dimension lines, line weights, standard symbols, drawing scales, elevations, sections, and 3-view orthographic drawings.

Six core principles:
1. **3D model from day one:** every object has a z position, a height and a material (color/opacity), even though the user draws in top view. Every view (plan, elevation, section, 3-view, 3D) is generated from the same model (single source of truth). The user never redraws anything.
2. **All internal units are millimetres (integers).**
3. **No backend:** data lives in IndexedDB; import/export via files.
4. **Thai is the default UI language**, switchable to English.
5. **Light / Dark / System theme.**
6. **Real-world level of detail:** a bedroom can be designed completely — walls, doors, windows, furniture, electrical, air-conditioning, ceiling, floor — all the way to material schedules and an automatic design checker.

---

## 1. Working rules (read before starting)

- Work through the Phases in section 19 **in order**. Meet every Acceptance Criterion (AC) of a phase before moving to the next.
- **Do not ask questions along the way.** If the spec is unclear or contradictory, make a reasonable decision yourself and record it in `DECISIONS.md` (topic, options, rationale).
- Create and update `PROGRESS.md` as a checklist of all phases after finishing each phase.
- At the end of every phase, `npm run typecheck`, `npm run test` and `npm run build` must pass, then `git commit -m "phase N: <summary>"`.
- Geometry / projection / units / file-format / lint code must be **pure functions** in `src/core/**` with unit tests.
- TypeScript `strict: true`. No `any` unless truly necessary and commented.
- **No Tailwind and no UI kits** (MUI, AntD, Chakra, etc.). Use plain CSS + CSS variables (CSS Modules are fine).
- Allowed dependencies are listed in section 2. If you must add one, it has to be client-side only and the reason goes in `DECISIONS.md`.
- Every UI string goes through i18n (`src/i18n/th.ts`, `src/i18n/en.ts`). No hard-coded strings in components. Write natural Thai for `th.ts` (Thai is the default language).
- The document may only be changed through store commands, so that undo/redo covers every edit.

---

## 2. Tech stack

| Area | Use | Why |
|---|---|---|
| Build | Vite + React 18+ + TypeScript | As required |
| Styling | CSS + CSS variables (CSS Modules) | As required; easy theming |
| State | `zustand` + `immer` (with `enablePatches`) | Undo/redo via patches |
| Storage | `idb` | Small IndexedDB wrapper |
| Zip | `fflate` | Read/write `.qplan` files |
| PDF | `jspdf` + `svg2pdf.js` | Vector PDF at true scale |
| Boolean geometry | `polygon-clipping` | Wall openings, merged poché, room detection, hidden lines |
| Validation | `zod` | Validate imported files |
| IDs | `nanoid` | |
| Tests | `vitest` (+ `@testing-library/react` if needed) | |
| 3D (Phase 9 only, lazy-loaded) | `three`, `@react-three/fiber`, `@react-three/drei` | 3D preview + GLB export |

- **Routing:** write a tiny hash router yourself (`#/` = project list, `#/p/:id` = editor) so the app deploys as static files anywhere (Netlify / GitHub Pages).
- **All 2D rendering uses SVG** (crisp, exact SVG/PDF export, easy hit-testing).
- **Fonts:** bundle `Sarabun-Regular.ttf` and `Sarabun-Bold.ttf` (OFL licence) in `public/fonts/`. Use them for the UI, for text in drawings, and **embed them in PDFs** (jsPDF's built-in fonts do not support Thai; use `addFileToVFS` + `addFont`).
  - UI font stack: `"Sarabun", "Noto Sans Thai", "Leelawadee UI", Tahoma, system-ui, sans-serif`

---

## 3. Drafting principles the system must follow

### 3.1 Units and coordinates
- Model space is integer mm (round on save).
- X points right (east), Y points up (north) in the model; flip Y when rendering to SVG.
- Z is measured upward from the **finished floor level (FFL ±0.00) of that storey**.
- Angles in degrees, counter-clockwise, 0° = +X axis.
- Display units: mm / cm / m (default `m` with 2 decimals, e.g. `3.50`).
- **Unit parser for typed values** must accept `3500`, `3.5m`, `350cm`, `3500mm`, `3m50` and expressions `3000+150`, `1200*2`, `4000/3`.
  - A bare number is interpreted in the current display unit, and **the input must show the parsed value live** (e.g. `= 3.50 m`) to catch typos.
  - Never use `eval`; write a safe expression parser.

### 3.2 Scale and paper
- Drawing scale per view: 1:10, 1:20, 1:25, 1:50 (plan default), 1:75, 1:100, 1:200.
- **Annotation scale:** text height, arrowheads, dimension offsets and dash lengths are defined in **paper millimetres** and multiplied by the view scale when rendering (e.g. 2.5 mm text at 1:50 = 125 mm in the model), so printed output is always the right size.
- On screen the user can zoom freely, but the status bar shows the equivalent scale (≈ 1:xx), computed from devicePixelRatio and a screen-calibration value set in Settings (the user matches an 85.6 mm credit card on screen).
- Provide a **"Zoom to real size"** command (on-screen size equals paper size at the view's scale).
- Paper: A4 (210×297), A3 (297×420), A2 (420×594), A1 (594×841), portrait/landscape.

### 3.3 Line weights (based on ISO 128, mm on paper)

| Element | Line weight |
|---|---|
| Cut exterior walls/columns | 0.70 |
| Cut interior walls | 0.50 |
| Visible object edges (doors, windows, stairs, floor level changes) | 0.25–0.35 |
| Furniture, sanitary fixtures | 0.18 |
| Hatches, tile patterns | 0.13 |
| Dimensions, extension lines, leaders | 0.13–0.18 |
| Hidden lines / objects above the cut plane (dashed) | 0.18 |
| Centre lines (dash-dot) | 0.13 |

Render on screen proportionally in px (minimum 1 px), with a toggle "Show true line weights".

### 3.4 Plan cut plane
A plan is a horizontal section at the cut-plane height (default 1,200 mm, configurable per storey).
- Cut objects (walls, columns) = thick outline + poché (solid fill or hatch by material). Adjoining walls of the same material must **merge into one shape with no seam lines**.
- Objects entirely below the cut plane = normal lines.
- Objects entirely above the cut plane (wall cabinets, beams, AC units, curtain boxes, high windows, drop ceilings) = **dashed (overhead)**.
- Objects that straddle the cut plane (e.g. a 2.40 m wardrobe) = normal lines (seen from above).
- Doors = frame + leaf + thin swing arc. Windows = opening edges + frame + glass lines.

### 3.5 Dimension style (defaults, editable in Settings)
- Text height 2.5 mm (paper).
- Terminator: **architectural tick** (45° slash, 2.5 mm long) by default; options: filled arrow 3 mm, dot.
- Extension lines start 1.5 mm from the object and extend 2 mm past the dimension line.
- Text sits above the line with a 1 mm gap, rotated with the line, and **must always read from the bottom or the right** (never upside down).
- Spacing between dimension rows in a chain: 7 mm.
- If the text does not fit, move it outside with an automatic leader.
- **Associative dimensions:** attached to nodes / wall faces / opening edges / object edges. When objects move, the value updates. If the referenced object is deleted, the dimension becomes free and is shown in a warning colour.

### 3.6 Required standard symbols
- North arrow, scale bar
- Room tag (name + area in m² + floor level + floor-finish code)
- Level marks (▽ ±0.00 in plan, ⊕/▼ +2.60 in elevations/sections)
- Section marker (circle with letter/number + view-direction arrow + sheet number)
- Elevation marker (circle split into 4 parts A/B/C/D with direction triangles)
- Structural grid lines (balloons A, B, C / 1, 2, 3)
- Break line, centre line, revision cloud
- Door/window/furniture tags (D1, W1, F01) linked to schedules
- Electrical / plumbing / HVAC symbols (section 12.4) with an automatic legend
- Title block (project, owner, designer, date, scale, sheet number, first/third-angle projection symbol)

---

## 4. Data model (TypeScript)

Use this as the base. Details may change, but keep the concepts (record changes in DECISIONS.md).

```ts
type Id = string;
type Mm = number;                       // integer millimetres
interface Vec2 { x: Mm; y: Mm }
interface Vec3 { x: Mm; y: Mm; z: Mm }

interface Project {
  schemaVersion: 1;
  id: Id; name: string; createdAt: string; updatedAt: string;
  meta: { owner?: string; designer?: string; address?: string; drawingNo?: string; notes?: string };
  settings: ProjectSettings;
  levels: Level[];                      // building storeys
  materials: Material[];
  layers: Layer[];
  customCatalog: CustomItemDef[];       // user-created furniture
  views: ViewDef[];                     // elevations, sections, 3-view, etc.
  sheets: Sheet[];                      // printable paper sheets
  assets: AssetRef[];                   // underlay images, textures
  lintIgnores: string[];                // ids of warnings the user chose to ignore
  lastExportedAt?: string;
}

interface Level {
  id: Id; name: string;                 // "Level 1" / "ชั้น 1"
  elevation: Mm;                        // floor level relative to building ±0.00
  height: Mm;                           // floor-to-floor (default 3000)
  slabThickness: Mm;                    // 150
  defaultCeilingHeight: Mm;             // 2600 above finished floor
  cutPlaneHeight: Mm;                   // 1200
  nodes: WallNode[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  items: Item[];                        // furniture, fixtures, decor
  structure: StructElement[];           // columns, beams
  stairs: Stair[];
  mep: MepPoint[];                      // outlets, switches, lights, water points, AC, etc.
  wires: Wire[];                        // switch → light links
  annotations: Annotation[];
  underlay?: { assetId: Id; scale: number; rotation: number; offset: Vec2; opacity: number; locked: boolean };
}

interface WallNode { id: Id; x: Mm; y: Mm }   // always on the centreline

interface Wall {
  id: Id; a: Id; b: Id;                 // node ids → walls form a graph; dragging a corner moves all connected walls
  thickness: Mm;
  height: Mm | 'level';                 // 'level' = up to the underside of the slab above
  baseOffset: Mm;                       // 0
  kind: 'exterior' | 'interior' | 'partition';
  presetId: string;                     // wall type (section 12.0)
  finishLeft: WallFinish; finishRight: WallFinish;   // left/right relative to direction a→b
  layerId: Id; locked?: boolean;
}
interface WallFinish { materialId: Id; toHeight?: Mm; baseMaterialId?: Id } // e.g. tiles up to 2000, paint above

interface Opening {
  id: Id; wallId: Id;
  category: 'door' | 'window' | 'opening';
  type: DoorType | WindowType | 'void' | 'arch';
  offset: Mm;                           // from node a to the opening centre, along the centreline
  width: Mm; height: Mm; sill: Mm;      // doors: sill = 0
  hinge?: 'start' | 'end';              // which end of the opening has the hinge (along a→b)
  opensTo?: 'left' | 'right';           // which wall face it opens towards
  swingAngle?: number;                  // 90
  frame: { width: Mm; depth: Mm; materialId: Id };
  leafCount: 1 | 2 | 3 | 4;
  glassMaterialId?: Id;
  params: Record<string, number | string | boolean>; // insect screen, security grille, louvres, etc.
  curtain?: CurtainSpec;
  tag: string;                          // D1, W1 (auto-numbered, editable)
  layerId: Id;
}
type DoorType = 'single-swing' | 'double-swing' | 'unequal-double' | 'sliding' | 'sliding-double'
  | 'pocket' | 'bifold' | 'folding' | 'barn' | 'glass-swing';
type WindowType = 'sliding-2' | 'sliding-3' | 'sliding-4' | 'casement' | 'casement-double'
  | 'awning' | 'fixed' | 'louver' | 'bay' | 'corner';

interface Room {
  id: Id; name: string; roomType: RoomType;          // bedroom, master-bedroom, bathroom, ...
  boundary: { mode: 'auto'; seed: Vec2 } | { mode: 'manual'; polygon: Vec2[] };
  floorMaterialId: Id; floorOffset: Mm;               // e.g. bathroom -50
  floorPattern?: { tileW: Mm; tileH: Mm; angle: number; origin: Vec2; grout: Mm };
  ceiling: { height: Mm; type: 'flat' | 'drop' | 'tray' | 'exposed'; drops: DropCeiling[]; materialId: Id; coveLight?: boolean };
  skirting?: { height: Mm; materialId: Id };
  mechanicalVentilation?: boolean;                    // exhaust fan instead of openings
  sunExposure?: 'none' | 'morning' | 'afternoon';     // used for BTU estimate
  checklist: Record<string, 'done' | 'na'>;           // manually ticked checklist items
  tagPosition?: Vec2;
}

interface Item {                         // catalog instance
  id: Id; catalogId: string;
  x: Mm; y: Mm; z: Mm;                  // x,y = footprint centre, z = bottom
  rotation: number; mirrored: boolean;
  w: Mm; d: Mm; h: Mm;                  // bounding box; local +y = front, back face at y = -d/2
  params: Record<string, number | string | boolean | ParamArray>;
  materialOverrides?: Record<string, Id>;   // per part
  opacity?: number;                     // opacity override 0..1
  label?: string; tag?: string;         // F01
  hostId?: Id;                          // placed on another object (e.g. lamp on a table) → automatic z
  wallMount?: { wallId: Id; side: 'left' | 'right' };
  layerId: Id; locked?: boolean; hidden?: boolean; groupId?: Id;
}

// ---------- Catalog ----------
interface CatalogItemDef {
  id: string; category: CatalogCategory; name: { th: string; en: string }; keywords: string[];
  defaults: { w: Mm; d: Mm; h: Mm; z?: Mm };
  sizePresets?: { label: string; w: Mm; d: Mm; h?: Mm }[];
  params?: ParamDef[];                  // door count, door type, interior modules, ...
  mount: 'floor' | 'wall' | 'ceiling' | 'host';
  snapToWall: boolean;                  // back snaps against walls automatically
  canHost?: { topZ: (p: ItemParams) => Mm };   // surface other items can sit on
  clearances?: ClearanceDef[];          // usage zones (in front of wardrobe, beside bed) for checks
  suggestedMep?: SuggestedMep[];        // e.g. bed → suggest bedside outlets on both sides
  build: (p: ItemParams) => Solid[];    // 3D primitives (local coords) → used by every view and 3D
  planSymbol?: (p: ItemParams) => Prim2D[];    // optional nicer plan symbol (pillows, blanket); otherwise use projection
}
// User furniture must be serialisable, so it uses data templates instead of functions
interface CustomItemDef extends Omit<CatalogItemDef, 'build' | 'planSymbol' | 'canHost'> {
  solids: SolidTemplate[];              // numbers or simple expressions like "w-40", "h/2" (safe parser)
}

type Solid =
  | { kind: 'box'; part: string; min: Vec3; max: Vec3; materialId: Id }
  | { kind: 'cyl'; part: string; center: Vec3; r: Mm; h: Mm; axis: 'x' | 'y' | 'z'; materialId: Id }
  | { kind: 'prism'; part: string; profile: Vec2[]; plane: 'xy' | 'xz' | 'yz'; from: Mm; to: Mm; materialId: Id };

interface Material {
  id: Id; name: { th: string; en: string };
  color: string;                        // hex
  opacity: number;                      // 0..1
  render: 'opaque' | 'glass' | 'translucent' | 'wire';   // controls occlusion in elevations
  hatch: HatchId;                       // pattern in plan/elevation
  cutHatch?: HatchId;                   // pattern when cut (brick, concrete)
  category: 'wall' | 'floor' | 'ceiling' | 'furniture' | 'glass' | 'metal' | 'fabric' | 'other';
}
type HatchId = 'none' | 'solid' | 'brick' | 'concrete' | 'block' | 'wood' | 'tile-grid' | 'insulation' | 'earth' | 'glass';

interface Layer { id: Id; code: string; name: { th: string; en: string }; color: string; visible: boolean; locked: boolean; printable: boolean; lineweight?: number }
// Default layers (AIA-style names, also used as DXF layer names):
// A-WALL, A-DOOR, A-WIND, A-FURN, A-FIXT (sanitary), A-FLOR (floor patterns), A-CLNG (ceiling), A-STRS,
// S-COLS, S-BEAM, E-POWR (outlets), E-LITE (lighting), E-COMM (LAN/TV), M-HVAC, P-PLMB,
// A-DIMS, A-ANNO, A-GRID, A-SITE, REF (underlay)

interface MepPoint {
  id: Id; kind: MepKind; x: Mm; y: Mm; z: Mm;     // z = centre height above floor
  wallMount?: { wallId: Id; side: 'left' | 'right' };
  rotation: number;
  circuit?: string;                     // circuit, e.g. C3
  params: { gang?: 1 | 2 | 3; usb?: boolean; watt?: number; btu?: number; ip?: string; [k: string]: unknown };
  layerId: Id;
}
interface Wire { id: Id; from: Id; to: Id; bulge: number }   // dashed arc in the electrical plan

type AnchorRef =
  | { t: 'node'; id: Id }
  | { t: 'wallCorner'; wallId: Id; side: 'left' | 'right'; end: 'a' | 'b' }
  | { t: 'openingEdge'; id: Id; edge: 'start' | 'end' }
  | { t: 'itemPoint'; id: Id; point: 'left' | 'right' | 'front' | 'back' | 'center' }
  | { t: 'free'; p: Vec2 };

type Annotation =
  | { id: Id; kind: 'dim-linear'; a: AnchorRef; b: AnchorRef; dir: 'aligned' | 'horizontal' | 'vertical'; offset: Mm; text?: string; viewId?: Id }
  | { id: Id; kind: 'dim-chain'; anchors: AnchorRef[]; dir: 'aligned' | 'horizontal' | 'vertical'; offset: Mm; viewId?: Id }
  | { id: Id; kind: 'dim-angular' | 'dim-radius'; /* ... */ viewId?: Id }
  | { id: Id; kind: 'level-mark'; p: Vec2; value: Mm; viewId?: Id }
  | { id: Id; kind: 'text'; p: Vec2; text: string; size: number /*paper mm*/; rotation: number; viewId?: Id }
  | { id: Id; kind: 'leader'; points: Vec2[]; text: string; viewId?: Id }
  | { id: Id; kind: 'north-arrow' | 'scale-bar'; p: Vec2 }
  | { id: Id; kind: 'grid-line'; label: string; a: Vec2; b: Vec2 }
  | { id: Id; kind: 'section-marker' | 'elevation-marker'; viewIds: Id[]; p: Vec2 }
  | { id: Id; kind: 'revision-cloud'; polygon: Vec2[]; note?: string };

type ViewDef =
  | { id: Id; kind: 'plan' | 'rcp'; levelId: Id; name: string; scale: number; style: ViewStyle }   // rcp = reflected ceiling plan
  | { id: Id; kind: 'section'; levelIds: Id[] | 'all'; name: string; line: [Vec2, Vec2]; look: 'left' | 'right'; depth: Mm | 'infinite'; scale: number; style: ViewStyle }
  | { id: Id; kind: 'elevation'; levelIds: Id[] | 'all'; name: string; origin: Vec2; angle: number; width?: Mm; depth: Mm; interior: boolean; roomId?: Id; scale: number; style: ViewStyle }
  | { id: Id; kind: 'ortho3'; name: string; subject: { type: 'level' | 'room' | 'selection'; ids: Id[] }; frontAngle: number; projection: 'first' | 'third'; projectionLines: boolean; scale: number; style: ViewStyle }
  | { id: Id; kind: 'iso'; name: string; subject: { type: 'level' | 'room' | 'selection'; ids: Id[] }; angle: number; scale: number; style: ViewStyle };

interface ViewStyle {
  mode: 'line' | 'shaded';              // line = black & white drafting style, shaded = flat material colours
  hiddenLines: 'hide' | 'dashed' | 'show';
  showHatch: boolean; showMep: boolean; showDims: boolean; autoAnnotate: boolean;
}

interface Sheet {
  id: Id; number: string; name: string;  // "A-101 Furniture Plan"
  paper: 'A4' | 'A3' | 'A2' | 'A1'; orientation: 'portrait' | 'landscape';
  viewports: { viewId: Id; x: Mm; y: Mm; scale: number; crop?: { x: Mm; y: Mm; w: Mm; h: Mm } }[];
  titleBlock: Record<string, string>;
}

interface ProjectSettings {
  displayUnit: 'mm' | 'cm' | 'm'; precision: number;
  dimStyle: DimStyle; gridSize: Mm; snap: SnapSettings;
  projection: 'first' | 'third';        // default 'first' (ISO)
  northAngle: number;
  wallPresets: WallPreset[];
  lint: Record<string, { enabled: boolean; threshold?: number }>;
  btuPerSqm: number;                    // 800
}
```

App settings (not tied to a project) live in `localStorage`: theme, language, screen calibration, panel sizes, recent colours.

---

## 5. UI layout (Figma-style)

```
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│ ≡ Quick Plan │ House A ▾ │ Level 1 ▾ │ [Plan][Ceiling][Elevations][Sections][3-View][3D][Sheets] │ ↶ ↷ │ ◐ │ Export ▾ │
├────────────────┬──────────────────────────────────────────────────────────┬───────────────────┤
│ [Objects][Lib] │ ┌─ ruler ───────────────────────────────────────────┐   │ Inspector         │
│ [Checks][Tables]│ │                                                   │   │ ─ Position ─      │
│                │ │                                                   │   │ X   Y   ∠         │
│ ▾ Level 1      │ │               canvas (SVG, infinite)              │   │ ─ Size ─          │
│   ▾ Bedroom 1  │ │                                                   │   │ W   D   H         │
│     ▪ Bed      │ │                                                   │   │ Z above floor     │
│     ▪ Wardrobe │ │                                                   │   │ ─ Material ─      │
│   ▸ Bathroom   │ │                                                   │   │ Colour  Opacity   │
│ ─ Layers ─     │ └───────────────────────────────────────────────────┘   │ ─ Parameters ─    │
│ ◉ A-WALL 🔒    │      ┌──────────────────────────────────────────────┐   │ ─ Layer ─         │
│ ◉ A-FURN       │      │ V  H │ W  R │ D  N  O │ F │ M  T │ P │ S  E │   │                   │
│                │      └──────────────────────────────────────────────┘   │                   │
├────────────────┴──────────────────────────────────────────────────────────┴───────────────────┤
│ X 3.45 Y 1.20 m │ Snap: grid·end·mid·face·perp·angle │ ≈1:50 · 85% │ Saved 21:42 │ ⚠ 2 │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.1 Components
- **Top bar:** project name (click to edit), storey selector, view tabs, undo/redo, theme button (System/Light/Dark), Export menu, Settings.
- **Left panel (tabs):**
  - "Objects" = tree of storey → room → objects with hide/lock buttons + layer list
  - "Library" = furniture/equipment, searchable in Thai and English, grouped by category, preset sizes, drag onto the canvas, favourites and recently used
  - "Checks" = warnings from the design checker + checklist for the selected room (sections 13–14)
  - "Tables" = schedules and BOQ (section 15)
- **Inspector (right):** context-sensitive; multi-selection shows mixed values; numeric fields support scrubbing by dragging the label (like Figma), accept expressions and units; collapsible sections.
- **Floating toolbar** at bottom centre (like Figma) with flyouts for sub-types (e.g. door types).
- **Tool options bar** at the top of the canvas while a tool is active (e.g. wall thickness, location line, door type).
- **Canvas:** top/left rulers in units appropriate to the zoom, draggable guides from the rulers, minor/major grid that adapts to zoom (10/100/1000 mm).
- **Status bar:** cursor coordinates, snap toggles, equivalent scale + zoom %, save status, warning count (click opens the "Checks" tab).
- **Context menu (right-click):** cut/copy/paste/duplicate/delete, group/ungroup, lock/hide, rotate 90°, mirror, "Create interior elevations for this room", "Auto-dimension", properties.
- **Command palette (Ctrl+K):** search every command + library item.
- Toast notifications, 5-step onboarding tour on first run (skippable), shortcut dialog (`?`).
- Desktop-first (≥ 1280 px); usable on tablets (collapsible panels, pinch zoom, two-finger pan); phones get a view-only mode.

### 5.2 Interaction (Figma + CAD)
- Pan: Space+drag / middle mouse / H tool. Zoom: Ctrl+scroll or pinch, centred on the cursor. Scroll = vertical pan, Shift+scroll = horizontal pan (option: scroll = zoom, CAD-style).
- Click to select, Shift+click to add, drag a box: **left→right = window (object must be fully inside), right→left = crossing (touching selects)** like CAD. Esc clears. Double-click to edit (text, wall endpoints, dimension values).
- Dragging shows **smart guides** (alignment to edges/centres of other objects and walls). **Hold Alt = show distances to surrounding objects/walls** (like Figma), especially furniture-to-wall distances.
- Handles: 8 resize handles (Shift = keep ratio, Alt = from centre), rotate handle (Shift = 15° steps). Walls have end handles and a middle handle (drag middle = move the wall parallel while joins stay connected).
- Arrow keys nudge 10 mm, Shift+arrow 100 mm (configurable).
- Hold Ctrl/Cmd while dragging = temporarily disable snapping.
- Every drag shows live temporary dimensions.
- Copy/paste works across projects (clipboard JSON with an app marker).

---

## 6. Tools (behaviour)

| Key | Tool | Details |
|---|---|---|
| V | Select | See 5.2 |
| H | Hand (pan) | |
| W | Wall | Click repeatedly to chain; Esc/double-click = finish; clicking the start point = close the loop. **Typing a number while drawing sets the length** (Enter confirms, Tab switches to angle input). `A` cycles the location line (centre / left face / right face) while drawing. Choose thickness from presets in the tool options bar. Ending on an existing node = connect; ending mid-wall = split that wall into a T-junction; crossing walls = split into an X-junction (configurable). |
| R | Room | Drag a rectangle; by default it is the **clear internal size** and 4 walls are created outward by their thickness. A dialog lets you type W×D. If a room edge lies on an existing wall, reuse that wall (shared wall) instead of duplicating it. Toggle "Rectangle / Polygon" mode in the tool options bar. |
| D | Door | Pick a type from the flyout. Hovering over a wall snaps a ghost onto it with **temporary dimensions from the opening edges to the nearest corners/wall faces** (click a value and type a distance). `X` flips in/out, `Shift+X` flips the hinge side. The ghost turns red if it overlaps another opening or runs past the wall. Openings can be dragged along the wall or moved to another wall. |
| N | Window | Same as door + sill / head height |
| O | Opening | Plain opening / arch |
| F | Furniture | Opens the Library tab; drag-drop or click to place; `Shift+R` rotates 90° while placing. `snapToWall` items within 300 mm of a wall snap their back to the wall face and turn to face the room. Collisions show a red outline (z-aware: a lamp on a table or a rug under a bed is not a collision). Placing on a `canHost` object sets z automatically. |
| C | Column / beam | Rectangular/round columns (solid poché); beams by 2 points with width/depth/soffit level (dashed in plan) |
| M | Dimension | linear / aligned / angular / radius / chain / level mark. Click 2 anchors, then drag the offset. Chain mode keeps clicking. **Auto-dimension (Ctrl+Shift+D):** exterior walls in 3 rows (openings / wall segments / overall) + clear room sizes. |
| Shift+M | Tape measure | Temporary distance/area measurement, not saved |
| T | Text | Shift+T = leader |
| P | MEP | Flyout: power / lighting / communications / HVAC / plumbing. Wall-mounted items snap to wall faces; default z comes from the catalog. "Wiring" mode: click switch → light to draw an arc. |
| S | Section | Click 2 points for the cut line, then click the side to look at → creates a ViewDef + marker. Double-click a marker = open the view. |
| E | Elevation marker | **Click inside a room = automatically create interior elevations A–D for all 4 walls of that room.** Drag = single direction. Also a command "Create 4 exterior elevations". |
| — | Underlay | Import a JPG/PNG of an existing plan → calibrate by clicking 2 points and typing the real distance; adjust opacity; lock |

Tool architecture: `interface Tool { id; cursor; onPointerDown/Move/Up; onKeyDown; renderOverlay(): ReactNode }`, managed by a `ToolManager` in uiStore.

---

## 7. Wall algorithm (core — must have unit tests)

- Each wall = centreline + half thickness → left/right offset lines.
- At each node: collect the incident walls, sort them by angle, and intersect the offset lines of neighbouring walls → mitred corners.
  - Free end = butt cap; two collinear walls = straight join (supports a step when thicknesses differ); L, T (main wall stays continuous, branch wall trims to its face), X, many-way, acute angles (limit the miter, fall back to a bevel).
- Output: one polygon per wall (for hit-testing) + a merged outline per material group (union with polygon-clipping) for seamless poché.
- Openings: subtract a rectangle (width × thickness+ε) from the wall polygon in plan, then draw jambs/frames.
- **Automatic room detection:** union all wall polygons (treating openings as closed) → the inner rings (holes) of the union are room boundaries → net area measured from the inner wall faces. The user names the room and sets its type. Existing rooms are bound to a seed point so their data survives wall edits.
- When changing wall thickness, the inspector offers "Keep face: centre / left / right" (best effort: shift the centreline when that doesn't distort other walls).
- Minimum test cases: L, T, X, 3-way at 120°, acute 30°, collinear with different thicknesses, very short walls, a 3000×4000 clear room with 100 mm walls → area 12.00 m².

---

## 8. Projection engine (plan / elevation / section / 3-view)

### 8.1 Build the scene
`buildScene(levels) → SceneSolid[]`, each with `{ solid, entityId, layerId, material, category }`
- Walls → prism of the wall polygon (with openings cut out) from base to height
- Openings → solids for frame, leaves, glass, handles, from params
- Furniture → `catalog.build(params)` then transform (position, rotation, mirror)
- Rooms → floor (slab + finish), ceiling (including drop ceilings)
- Structure → columns, beams; stairs → steps; MEP → small face plates (visible in elevations with their symbol)

### 8.2 View transform
Each view has a basis (u = right, v = up, w = towards the viewer). Plan: u=x, v=y, looking down. Elevation: looking along the given angle. RCP: looking up, mirrored, per reflected-ceiling-plan convention.

### 8.3 Drawing visible geometry
- Project each face that faces the viewer to a 2D polygon with a depth value.
- **Painter's algorithm:** sort far → near and draw.
  - `opaque` materials → filled with paper colour (line mode) or material colour (shaded mode) → **hide what is behind**
  - `glass` / `translucent` → light fill with transparency from opacity → **do not hide**; lines behind remain visible
  - `wire` → edges only
  - Per-object opacity set in the inspector must update every view immediately.
- Merge overlapping collinear edges into a single line.

### 8.4 Sections
- Cut with a vertical plane along the given line; keep only geometry on the viewing side within `depth`.
- Cut solids → compute the cut faces (vertical prism ∩ vertical plane = set of rectangles; box ∩ plane = rectangle), draw with heavy cut lines + the material's cutHatch (brick walls, concrete slabs).
- Solids beyond the cut plane → clip by the half-space, then draw as in 8.3.

### 8.5 Hidden lines
- `hide` = handled by painter's fill
- `dashed` = compute the occluded parts of each edge with polygon-clipping (difference with the union of nearer occluders) and draw them dashed
- `show` = full wireframe

### 8.6 One shared output
`ViewDrawing { prims: Prim2D[]; bounds }` where `Prim2D` = line / polyline / polygon / path / arc / text with style (lineweight, dash, fill, hatch, layer).
**The same renderer is used for** the screen, SVG export, PDF export, and conversion to DXF → identical results everywhere.

### 8.7 Automatic annotation in elevations/sections (toggleable)
- Level marks: floor ±0.00, ceiling +2.60, window sill/head, beam soffit
- Vertical dimension chain: floor → sill → head → ceiling
- Overall wall width and opening positions
- MEP height callouts, e.g. "Outlet +0.30", "Switch +1.20"
- Users can add their own dimensions/text in a view (stored with `viewId`)

### 8.8 3-view drawing (Ortho3)
- Subject: whole storey / selected room / selected objects (e.g. a built-in wardrobe)
- Choose the "front": N/S/E/W, a custom angle, or "the side with the door"
- Layout by projection system:
  - **First angle (ISO, default):** Front in the centre, Top **below** Front, Left side view **to the right** of Front
  - **Third angle:** Top **above** Front, Right side view **to the right** of Front
- All views share the same scale and alignment with 20 mm (paper) gaps; optional thin projection lines; projection symbol (truncated cone) in the title block; automatic overall W/D/H dimensions.

### 8.9 Isometric (cheap bonus)
Same engine with an isometric projection matrix.

### 8.10 3D preview (Phase 9)
three.js meshes from the same solids, orbit + walk mode (WASD, eye height 1600 mm), sun direction, ceiling show/hide, GLB export — **must be lazy-loaded** so the main bundle stays small.

If there are many solids (> 2,000), move view computation to a Web Worker.

---

## 9. Browser storage

- IndexedDB database `quickplan` (version 1) with stores:
  - `projects`: id → { name, updatedAt, thumbnail (Blob), sizeBytes, lastExportedAt }
  - `docs`: id → Project JSON
  - `assets`: id → Blob
  - `snapshots`: auto-increment → { projectId, createdAt, label, doc }
  - `library`: custom furniture/materials shared across projects
- **Autosave** debounced 800 ms after each edit; status bar shows "Saving… / Saved hh:mm"; show a banner if saving fails.
- **Snapshots:** automatic every 10 minutes of editing (keep the latest 20) + a "Save version" button with a label; restore as a new copy or replace.
- Call `navigator.storage.persist()` when the first project is created; show usage from `navigator.storage.estimate()` in Settings.
- Banner: "Your work is stored only in this browser. Clearing browser data will delete it — export a .qplan backup." Remind again if not exported for 7 days and there are edits.
- Same project open in several tabs: use `BroadcastChannel`; the second tab becomes read-only with a notice.
- Migration: `migrate(doc)` runs through schemaVersions; files from a newer version than the app knows → refuse with a clear message.
- Error boundary: if the app crashes, offer a "Download current work" button (emergency JSON export).

---

## 10. File formats

| Type | Extension | Purpose |
|---|---|---|
| Main project file | **`.qplan`** | Fully editable, everything included (ZIP container) |
| Furniture/material library | **`.qplib`** | Share custom furniture and materials between machines (ZIP) |
| Vector drawing | `.svg` | Per view or per sheet, real size (`width="420mm"`) |
| Image | `.png` | 150 / 300 / 600 dpi, white or transparent background |
| Print document | `.pdf` | Vector, multi-page (by Sheets), true scale, Thai font embedded |
| CAD | `.dxf` | Opens in AutoCAD / LibreCAD / SketchUp / Revit; units mm; layers per section 4 |
| Schedules/BOQ | `.csv` | UTF-8 with BOM (so Excel shows Thai correctly) |
| 3D | `.glb` | Phase 9: opens in Blender / SketchUp / 3D Viewer |

### 10.1 `.qplan` structure
```
master-bedroom.qplan     (ZIP via fflate)
├── mimetype             "application/vnd.quickplan+zip"  (first entry, uncompressed, like EPUB/ODF)
├── manifest.json        { format: "quickplan", schemaVersion: 1, appVersion, createdAt, name }
├── project.json         Project (assets referenced by id)
├── thumbnail.png        512 px plan preview
└── assets/<id>.<ext>    underlay images, textures
```
- Import accepts both `.qplan` and `.json` (raw project.json, for debugging), validated with zod before loading.
- **Ctrl+S:** if the browser supports the File System Access API (Chrome/Edge) and a file handle exists, overwrite that file; otherwise download `<name>.qplan`. **Ctrl+Shift+S** = Save As. **Ctrl+O** = open file. Dropping a file on the window opens it.
- Must have a round-trip test: export → import → deep equal.

### 10.2 PDF
- jsPDF in mm with the Sheet's paper size; draw each sheet with svg2pdf; embed Sarabun; add metadata (title, author).
- The export dialog clearly says "Print at 100% / Actual size for correct scale", and every sheet has a scale bar.

### 10.3 DXF
- Write ASCII DXF **R12 (AC1009)** for maximum compatibility: LAYER table, LINE, POLYLINE (+VERTEX/SEQEND), CIRCLE, ARC, TEXT entities.
- Dimensions and hatches are exploded into lines + text (hatches can be turned off in the dialog).
- Coordinates in mm; the dialog states "File units = millimetres".
- Export either the plan (model space) or a selected view.
- Test the section structure (HEADER/TABLES/ENTITIES/EOF) and entity counts.

### 10.4 CSV
Room schedule, door/window schedule, furniture schedule, electrical schedule, BOQ (section 15).

---

## 11. Theme (Light / Dark / System)

- CSS variables on `:root[data-theme="light"|"dark"]`; default follows `prefers-color-scheme`; the button cycles System → Light → Dark; stored in localStorage.
- **No flash on load:** an inline script in `index.html` sets `data-theme` before React mounts.
- Minimum tokens: `--bg --panel --panel-2 --border --text --text-muted --accent --accent-contrast --danger --warning --success --selection --snap --guide --canvas-bg --paper --ink --ink-muted --grid-minor --grid-major --hatch --overlay`
- Dark canvas: dark background + light lines, layer colours keep their hue; option "White paper in dark mode".
- **Export/print is always black lines on white** (unless the user chooses otherwise in the dialog).
- WCAG AA contrast, clear focus rings, respect `prefers-reduced-motion`.

---

## 12. Furniture and equipment library (defaults based on common Thai market sizes, mm, all editable)

Stored as data in `src/catalog/*.ts`; each item has `build()` (3D primitives) and a planSymbol where needed.
**Bedroom and bathroom must be complete first.** At least 60 items in total by the end of all phases.

### 12.0 Wall types (wall presets, approximate thickness including plaster)
| Type | Thickness | cutHatch |
|---|---|---|
| Half-brick clay brick, plastered both sides | 100 | brick |
| Full-brick clay brick | 200 | brick |
| 7.5 cm AAC block, plastered | 100 | block |
| 10 cm AAC block, plastered | 120 | block |
| 20 cm AAC block (exterior) | 220 | block |
| Drywall, gypsum on steel studs | 100 | insulation |
| Concrete wall | 150 / 200 | concrete |

### 12.1 Bedroom
| Item | Default W×D×H | Parameters / notes |
|---|---|---|
| Bed | mattress + frame | Mattress presets: 3 ft 900×1900, 3.5 ft 1050×2000, 5 ft 1500×2000, 6 ft 1800×2000; frame adds +100 width, +150 length (incl. headboard); frame height 300, mattress 250 thick, headboard 1000–1200 high; frame style: legs / solid base / drawers / hydraulic storage; clearance sides 600 (recommended 750), foot 600 (recommended 900) |
| Upholstered headboard wall panel | wall width × 1200 × 50 | Wall-mounted, choose material |
| Bedside table | 450×400×550 | 1–2 drawers, canHost |
| Wardrobe | 1800×600×2400 | Doors: hinged (depth 600) / sliding (depth 650) / open / glass; door count; height can be "to ceiling"; **interior modules**: long hanging, double hanging, shelves, n drawers; plinth 100; top cabinet; mirror doors; front clearance hinged 900 / sliding 600 / drawers 900; compute **total hanging-rail length** |
| Walk-in closet | shelving 450–600 deep, drawer island 900×600×900 | |
| Dressing table | 1000×450×750 | + wall mirror 600×800 at z 1100, + stool 400×350×450 |
| Desk + chair | 1200×600×750 / 600×600 (seat 450) | Chair pull-out clearance 750 |
| Bookshelf | 800×300×1800 | Wall shelf 800×250 at z 1500 |
| Chest of drawers | 800×450×1000 | |
| TV cabinet / wall-mounted TV | 1500×400×450 / 43" 960×60×560, 55" 1230×60×710, 65" 1450×60×830 | Bedroom TV centre z ≈ 1100 |
| Bench at foot of bed | 1200×400×450 | |
| Armchair / 2-seat sofa | 750×800×850 / 1500×850×850 | |
| Rug | 1600×2300 / 2000×3000 | Height 10, never counts as a collision |
| Full-length mirror | 500×30×1600 | Floor-standing or wall-mounted |
| Clothes rack / laundry basket | 1000×450×1600 / 400×400×600 | |
| Air purifier / plant / floor lamp | 350×350×600 / ø400 / ø400×1600 | |
| Crib / bunk bed | mattress 600×1200 / 1000×2000×1700 | For kids' rooms |
| Curtain (attached to a window) | — | Type: pinch pleat / wave / roller / venetian / sheer-blackout; track/curtain box 200×200 at the ceiling; extends 200–300 past each side of the window; stack width; length to floor −10 |

### 12.2 Bathroom (fixtures and accessories)
| Item | Default size | Parameters / notes |
|---|---|---|
| Toilet | one-piece 380×700×700, two-piece 400×700×780, wall-hung 360×530 | Rough-in (pipe centre to wall) 305, adjustable; clearance centreline to side ≥ 400 (recommended 450), front ≥ 600; suggested MEP: cold-water stop valve z 200, bidet spray z 450 |
| Basin | countertop (counter 600–1500 × 550, top 850) / wall-hung 500×420, top 820 | Hot/cold water points z 550, waste z 450 |
| Mirror / mirror cabinet | 600×120×700 | Centre z ≈ 1500 |
| Shower zone | minimum 900×900 (recommended 1000×1200) | Shower head z 2000–2100, mixer z 1000–1100, ceiling rain shower, floor step-down −50, niche 300×600 at z 1000 |
| Glass partition | 8–10 thick | Fixed / hinged / sliding, glass material (does not occlude in elevations) |
| Bathtub | 1500 or 1700 × 750 × 580 | |
| Water heater | 220×100×350 | z 1500, needs a dedicated circuit + RCD/earth-leakage breaker |
| Exhaust fan | 250×250 | Ceiling or wall |
| Towel rail / toilet-paper holder / grab bar | — | z 1200 / 700 / 800–900 |
| Floor drain | ø100 | In both wet and dry zones; arrows show floor slope 1:100 |
| Wet/dry zone boundary | — | Shown in plan as a level-change edge |

### 12.3 Other rooms (so the library covers the whole house)
- **Living:** 3-seat sofa 2100×900×850, L-shaped sofa, coffee table 1000×600×400, side table, TV unit, shoe cabinet 1000×350×1000, bookcase
- **Dining:** 4-seat table 1200×800×750, 6-seat 1600×900×750, round ø1000, chair 450×500
- **Kitchen:** base cabinets 600 deep, top 850–900; wall cabinets 350 deep, 700 high at z 1450; tall cabinet 600×600×2200; sink 800×500; hob 750×450; cooker hood; fridge 700×700×1800 (side-by-side 900); microwave; oven; dishwasher 600×600×850; island
- **Laundry:** front-load washer 600×600×850, top-load 600×650×1000, dryer, utility sink
- **Garage/outdoor:** car 4800×1800, motorcycle 2000×800, AC condenser 800×300×600, plants
- **Stairs** (Phase 8): straight / L / U, width, riser count computed from storey height, "UP" arrow, break line at the cut plane

### 12.4 MEP: symbols and default heights (common practice, editable)
| Type | Default z | Notes |
|---|---|---|
| General outlet (duplex) | 300 | Every long wall, roughly every 3 m |
| Bedside outlet (+USB) | 650 | Above bedside tables, both sides |
| Desk/dressing-table outlet | 1000 | Above the table top (hair dryer) |
| TV outlet + TV point + LAN | 1100 | Behind the TV (or 300 with conduit) |
| AC outlet (dedicated circuit) | 2200 | Near the indoor unit |
| Water-heater outlet (dedicated circuit + RCD) | 1500 | |
| Weatherproof outlet | 1200 | Bathroom/outdoor |
| One-way / two-way switch / dimmer | 1200 | Beside the door on the handle side, 150–200 from the frame |
| Bedside two-way switch | 800 | Paired with the door switch, controls the main light |
| Ceiling light / downlight / cove light | ceiling | |
| Wall light / bedside reading light | 1800 / 1100 | |
| Wardrobe light / under-bed night light | — | |
| Ceiling fan | blades ≥ 2100 above floor | |
| AC indoor unit (wall split) | top 150–300 below ceiling | Params: BTU, airflow direction (arrow in plan), outdoor unit + refrigerant/condensate pipe route |
| Smoke detector / Wi-Fi AP / CCTV | ceiling | |
| Motorised-curtain outlet | 2400 | Near the curtain box |
| Consumer unit (distribution board) | 1500 | |
| Cold / hot water points / waste / floor drain / vent | per fixture | Use plumbing symbols |

Generate an **automatic symbol legend** containing only the symbols actually used on each sheet.

---

## 13. Bedroom design checklist (shown in the "Checks" panel)

When `roomType` is bedroom / master-bedroom / kids-bedroom, show this checklist. `[auto]` items are ticked automatically from the model; the user ticks the others or marks them "Not applicable". Show progress as a %.

**A. Size and structure**
- [auto] Area ≥ 8 m² and shortest side ≥ 2.50 m (Thai Ministerial Regulation No. 55, clause 20)
- [auto] Floor-to-floor height ≥ 2.60 m (Ministerial Regulation No. 55, clause 22)
- [auto] Ceiling height / drop ceiling / cove lighting defined
- [auto] No beam directly above the bed head (recommendation)
- Each wall: type, thickness, finish (paint / wallpaper / wall panel)
- Floor: material, pattern direction, skirting, floor level relative to the corridor (threshold)

**B. Openings**
- [auto] Door width ≥ 800 (recommended); door swing does not hit furniture/switches
- [auto] Openings to the outside total ≥ 10% of room area, or mechanical ventilation is provided (Ministerial Regulation No. 39, clauses 13–14)
- Windows: sill height, orientation (afternoon sun from the west), insect screens, security grilles
- [auto] Windows not blocked by tall furniture
- Curtains / curtain box

**C. Furniture**
- [auto] Bed (size) / bedside tables / wardrobe (total hanging-rail length)
- Dressing table + mirror, desk + chair, TV, seating, rug, full-length mirror, laundry basket, luggage storage

**D. Usage clearances [all auto]**
- Walkway around the bed ≥ 600 (recommended 750)
- In front of hinged wardrobe ≥ 900 / sliding ≥ 600 / drawers ≥ 900
- Behind the desk chair ≥ 750
- Main circulation path (door → bed → wardrobe → bathroom) ≥ 800
- No door swing collides with anything

**E. Electrical and lighting**
- [auto] Switch beside the door on the handle side
- [auto] Two-way switch at the bed head
- [auto] Bedside outlets on both sides
- [auto] Desk/dressing-table outlet (if there is a table)
- [auto] TV outlet + LAN/TV point (if there is a TV)
- [auto] Dedicated AC outlet (if there is an AC)
- [auto] No outlet blocked by furniture
- Main light, cove lighting, reading lights, wardrobe light, night light, Wi-Fi point, motorised curtain, smoke detector

**F. Air-conditioning and ventilation**
- [auto] AC: installed BTU ≥ estimate (area × `btuPerSqm`, default 800, +15% for afternoon sun or top floor) — labelled as an estimate
- [auto] AC airflow not aimed directly at the bed head (recommendation)
- Location for the condensing unit + condensate drain route
- Ceiling fan: blade clearance to floor

**G. En-suite bathroom** → use the bathroom checklist

**H. Interior finishes**
- Colour/material palette (material board built from materials used), headboard wall, curtains, light fittings

**I. Drawing set that should be complete**
- Furniture plan + dimensions, floor plan (materials/tile pattern), reflected ceiling plan (RCP)
- Electrical/lighting plan + legend
- Interior elevations A–D, at least one section
- 3-view drawings of built-ins (wardrobe, headboard)
- Door/window, furniture, material schedules, BOQ

**Bathroom checklist**
- [auto] Combined bathroom+WC ≥ 1.50 m² / separate rooms ≥ 0.90 m² each with internal width ≥ 900; internal height ≥ 2.00 m; ventilation openings ≥ 10% or an exhaust fan; floor slope ≥ 1:100 to the drain (Ministerial Regulation No. 39, clause 9)
- [auto] Toilet clearances, shower-zone size, floor drain present, water-heater outlet, exhaust fan
- Wet/dry zoning, bathroom/shower floor levels, wall tiles (height), waterproof lighting, grab bars, niches, hot/cold/waste/vent points

Create checklists with the same structure for living room, kitchen, study and laundry (in `src/core/lint/checklists.ts`).

---

## 14. Design checker (Lint)

Each rule has: `id`, severity (error / warning / info), Thai/English message, editable threshold, enable/disable, reference, and a quick-fix where possible.
Clicking a warning zooms to and highlights the object; "Ignore" can be applied per instance (stored in `lintIgnores`).

**Building regulations (defaults):**
| id | Condition | Reference |
|---|---|---|
| LAW-BED-AREA | Bedroom < 8 m² or shortest side < 2.50 m | Ministerial Regulation No. 55, clause 20 |
| LAW-HEIGHT | Floor-to-floor height of residential rooms < 2.60 m (balcony 2.20 m) | Ministerial Regulation No. 55, clause 22 |
| LAW-VENT | Openings to the outside < 10% of room area (unless the room has `mechanicalVentilation`) | Ministerial Regulation No. 39, clauses 13–14 |
| LAW-BATH | Bathroom size/height/ventilation/floor slope per section 13 | Ministerial Regulation No. 39, clause 9 |
| LAW-STAIR | Width < 800 (can be set to 900 for Bangkok), riser > 200, tread < 220, headroom < 1,900, rise over 3,000 without a landing | Ministerial Regulation No. 55, clause 23 |

Show this note in the panel: "Regulation values are defaults taken from the Thai Ministerial Regulations cited. Check them against the latest national and local building regulations and a licensed professional. This app does not certify drawings." (Provide the Thai translation in `th.ts`.)

**Usability / drawing quality:** all clearances in 13-D, furniture collisions (z-aware), furniture penetrating walls, objects outside any room, bedroom door < 800 / bathroom door < 700 (info), windows blocked, outlets blocked, insufficient BTU, no switch near the door, no bedside outlets, toilet clearances, overlapping openings or openings past a wall end, orphaned dimensions, beam above the bed head.

**Optional (off by default):** feng shui hints, e.g. foot of the bed facing the door, mirror facing the bed, bed head under a beam or against a window.

---

## 15. Schedules and BOQ ("Tables" panel + CSV export)

- **Room schedule:** name, type, net area (m²), perimeter, ceiling height, floor/wall/ceiling materials
- **Door/window schedule:** tag, type, W×H, sill, quantity, room, frame/leaf/glass materials
- **Furniture schedule:** tag, name, size, quantity, room, material
- **Electrical schedule:** type × count per room, circuit, total watts
- **BOQ (formulas in `src/core/boq`):**
  - Floor area = room polygon area
  - Paint area per wall = wall length × ceiling height − openings − tiled areas
  - Skirting = perimeter − door widths
  - Tiles = ceil(area ÷ tile area × (1 + waste)); default waste 10% (diagonal laying 15%)
  - Wallpaper (standard roll 0.53 × 10 m) = ceil(wall area ÷ (roll area × 0.85))
  - Curtain fabric = (window width + side extensions) × fullness (pinch pleat 2.0–2.5)
  - Wardrobe hanging-rail length, ceiling area, number of electrical points
- Every factor is configurable in Settings.

---

## 16. Keyboard shortcuts

| Key | Command |
|---|---|
| V / H / W / R / D / N / O / F / C / M / T / P / S / E | Tools per section 6 |
| Shift+M / Shift+T | Tape measure / leader |
| Space (hold) | Temporary pan |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+C / Ctrl+V / Ctrl+X / Ctrl+D | Copy / paste / cut / duplicate |
| Delete / Backspace | Delete |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| Shift+R (with selection) | Rotate 90° |
| Shift+H / Shift+V | Flip horizontal / vertical |
| X / Shift+X (selected or placing door/window) | Flip opening direction / flip hinge side |
| Arrows / Shift+arrows | Nudge 10 / 100 mm |
| Shift+1 / Shift+2 / Ctrl+0 | Zoom to fit / zoom to selection / 100% |
| Ctrl+' | Show/hide grid |
| Ctrl+Shift+D | Auto-dimension |
| Ctrl+K | Command palette |
| Ctrl+S / Ctrl+Shift+S / Ctrl+O | Save file / Save as / Open file |
| Alt+1…7 | Switch view tab |
| ? | Show all shortcuts |

---

## 17. Folder structure

```
src/
  app/          App.tsx, router.ts, providers
  core/
    units/      parse.ts, format.ts, expr.ts
    geometry/   vec.ts, polygon.ts, wallGraph.ts, wallJoins.ts, rooms.ts, openings.ts, snap.ts
    model/      types.ts, defaults.ts, factory.ts, migrations.ts, schema.ts (zod)
    scene/      buildScene.ts, solids.ts
    projection/ views.ts, project.ts, section.ts, painter.ts, hiddenLines.ts, ortho3.ts, iso.ts
    annotate/   dimensions.ts, autoDims.ts, tags.ts, levelMarks.ts
    lint/       rules/*.ts, runLint.ts, checklists.ts
    boq/        schedules.ts, quantities.ts
    io/         qplan.ts, qplib.ts, svgExport.ts, pdfExport.ts, pngExport.ts, dxfWriter.ts, csv.ts, glb.ts
  catalog/      index.ts, bedroom.ts, bathroom.ts, living.ts, dining.ts, kitchen.ts, laundry.ts, outdoor.ts, mep.ts, materials.ts
  state/        docStore.ts, uiStore.ts, history.ts, selectors.ts, persistence.ts
  render/       SvgCanvas.tsx, Prim2DRenderer.tsx, hatches.tsx, layers/*
  tools/        ToolManager.ts, SelectTool.ts, WallTool.ts, RoomTool.ts, OpeningTool.ts, ItemTool.ts, DimTool.ts, MepTool.ts, SectionTool.ts, ...
  ui/           TopBar, Toolbar, LeftPanel, Inspector, StatusBar, CommandPalette, ContextMenu, dialogs/, controls/ (NumberField, ColorField, ...)
  views/        PlanView, RcpView, ElevationView, SectionView, Ortho3View, IsoView, ThreeDView (lazy), SheetView
  i18n/         index.ts, th.ts, en.ts
  styles/       tokens.css, base.css
  workers/      projection.worker.ts
public/fonts/   Sarabun-Regular.ttf, Sarabun-Bold.ttf
```

- **History:** every edit goes through `docStore.apply(cmd)` → `produceWithPatches` → store patches/inversePatches; a continuous drag counts as one step; keep 200 steps.
- **Two separate stores:** `docStore` (the document, undoable) and `uiStore` (selection, tool, zoom, panels — not undoable).

---

## 18. Templates and sample project

The "New project" dialog offers templates:
1. Blank
2. Bedroom 3.00 × 3.50 m (clear) + door + window
3. **Master bedroom 4.00 × 4.50 m + en-suite bathroom 1.80 × 2.40 m + walk-in closet** — fully furnished with MEP, ceiling, interior elevations A–D, a section, a 3-view drawing of the wardrobe and an A3 sheet, to demonstrate and test every feature (it must pass the design checker with no errors)
4. Bathrooms 1.50 × 2.20 m and 2.00 × 2.40 m (wet/dry separated)
5. 1-bedroom condo, about 30 m²
6. Single-storey house, 2 bedrooms, 2 bathrooms

---

## 19. Phases and Acceptance Criteria

**Phase 0 — Setup**
Vite + React + TS strict, ESLint, Prettier, vitest, folder structure, CSS tokens, theme (no flash), i18n, hash router, project list page (empty), `PROGRESS.md`, `DECISIONS.md`, `README.md`
- AC: `npm run dev` shows the home page in Thai; theme toggle works and persists after reload

**Phase 1 — Canvas and walls**
SVG canvas (pan/zoom), rulers, zoom-adaptive grid, coordinates in the status bar, unit parser/formatter (+tests), docStore + undo/redo, wall tool with typed lengths, snapping (grid/end/mid/perp/angle/face), wall graph + joins (+tests), room tool (clear size), select/move/delete walls, wall inspector, wall presets
- AC: draw a 3000 × 4000 clear room with 100 mm walls by typing numbers; all corner types are clean; 50 undo/redo steps are correct; changing thickness in the inspector keeps joins clean

**Phase 2 — Openings and rooms**
All door/window/opening types, temporary dimensions, flipping, moving between walls, automatic room detection, room tag with area, room inspector (name, type, floor, ceiling), plan drawing conventions (cut plane, dashed overhead, poché, hatch), layers panel
- AC: the room shows "12.00 m²"; an 800 door can be placed 300 from a corner by typing into the temporary dimension; windows have sill/head; layers can be hidden/locked

**Phase 3 — Furniture library**
Catalog system (solids + planSymbol), complete bedroom and bathroom + main living/kitchen items, drag-drop, wall snapping, resize/rotate/mirror, params in the inspector (bed presets, wardrobe modules), collision checking, smart guides + Alt distances, multi-select, group, align/distribute, copy/paste, context menu, command palette
- AC: a 6 ft bed snaps against a wall automatically; holding Alt shows distances to walls; a 4-door sliding wardrobe can change modules and renders correctly in plan

**Phase 4 — Dimensions and annotation**
Dimension tool in all modes, associative anchors, chains, auto-dimension, text/leader/tags, north arrow, scale bar, grid lines, level marks, dimension style settings
- AC: moving a wall updates attached dimensions; auto-dimension produces correct 3-row dimensions on a template

**Phase 5 — Saving and files**
IndexedDB autosave, project list (thumbnails, rename, duplicate, delete with confirmation), snapshots, multi-tab lock, `.qplan` export/import (+round-trip test), File System Access save, SVG/PNG export, storage persistence + warnings, migration scaffold, templates
- AC: work survives a reload; export → delete project → import restores every value (deep-equal test)

**Phase 6 — Views (the core of the engineering output)**
Scene builder, projection engine, automatic interior elevations A–D, sections, exterior elevations, reflected ceiling plan (RCP), 3-view drawings (first/third angle), isometric, view styles (line/shaded, hidden lines hide/dashed), automatic annotation in elevations, manual dimensions in views, heights/opacity from the inspector reflected immediately, double-click markers to open views
- AC: on the master-bedroom template, the bed-wall elevation shows the bed, bedside tables and outlets at +0.65 with height dimensions; **in an elevation the bathroom glass partition does not hide the toilet behind it but a solid wall does, and changing an object's opacity changes the elevation accordingly**; the wardrobe 3-view drawing is laid out correctly for first/third angle

**Phase 7 — MEP, design checker, schedules**
MEP tool + symbols + wiring + legend, lint engine + all rules, checklists for every room type, Tables panel + BOQ, CSV export
- AC: the template has no errors; deleting a bedside outlet unticks that checklist item; narrowing the room to 2.40 m raises the regulation warning with its reference; CSV opens in Excel with correct Thai text

**Phase 8 — Printing and CAD**
Sheet editor (A4–A1, viewports with scale, title block), PDF export (Thai font, true scale), DXF export, multiple storeys (storey selector + faded underlay of the storey below), stair tool + lint, underlay calibration, custom-furniture editor + `.qplib`
- AC: an A3 PDF at 1:50 printed at 100% measures 3.00 m as 60 mm; the DXF opens in LibreCAD at the correct size with correct layers

**Phase 9 — 3D (optional)**
Lazy-loaded three.js (orbit/walk), materials/opacity, sun direction, GLB export
- AC: three.js is not in the main bundle (separate chunk)

**Phase 10 — Polish**
Onboarding tour, shortcut dialog, accessibility pass, performance (500 objects still pan/zoom smoothly), empty states, error boundary with emergency export, offline PWA (optional)

---

## 20. Definition of Done

- Every phase passes its AC + tests + build
- No console errors during normal use
- Functions in `src/core` have tests covering the important cases
- `README.md` includes: how to run, build, deploy (Netlify / GitHub Pages), the `.qplan` file format, the shortcut table
- `PROGRESS.md` fully ticked, `DECISIONS.md` records every decision
