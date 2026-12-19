# Decisions

Each entry: **topic** — options considered — decision and rationale.

## Phase 0

1. **React version** — React 18 vs 19. → **React 19** (latest stable; spec says "React 18+").
2. **TypeScript version** — TS 7 (native preview line) vs TS 5.9. → **TS 5.9**: typescript-eslint only supports `<6.1`, and the toolchain is better proven.
3. **i18n shape** — nested objects with typed paths vs flat dotted keys. → **Flat dotted keys** (`'home.title'`). `en.ts` is typed `Record<keyof typeof th, string>`, so a missing key fails `typecheck`; a unit test also checks key and placeholder parity.
4. **Dev-only test helpers** — `jsdom` and `fake-indexeddb` are added as devDependencies (tests only, never shipped) so storage code can be unit-tested.
5. **App settings key** — all app-level (non-project) settings live in one `localStorage` key `qp.app`, read by the inline no-flash script in `index.html`.
6. **Vite `base: './'`** — relative asset URLs so the static build works from any sub-path (GitHub Pages) as well as Netlify.

## Phase 1

7. **Bare numbers in metre mode** — always metres vs heuristic. → In `m` display mode a bare value **≥ 100 is read as millimetres** (`3500` → 3.50 m, `3.5` → 3.50 m). Nobody draws a 100 m wall in a room planner; the live preview (`= 3.50 m`) makes the interpretation visible. `cm`/`mm` modes have no heuristic.
8. **Expression units** — a unitless operand added to a length takes the display unit (with the rule above); `*` and `/` keep the length dimension; `length × length` is rejected. `3m50` = 3.50 m, `3m 50cm` also accepted.
9. **Junctions split walls** — a T or X junction splits the host wall into separate wall records joined at a node (graph model from the spec). Deleting the branch heals the split automatically (collinear walls with identical properties are merged back, openings keep their positions).
10. **Join algorithm** — corners from intersecting neighbouring face lines; collinear walls use butt ends (giving a step when thicknesses differ); outer corners whose miter exceeds 3× half-thickness are bevelled with an extra junction fill polygon; inner corners that would pass a short wall's far end fall back to butt ends. Wall polygons include the node centre at joined ends so the union is always gap-free.
11. **Poché outline weights** — walls are unioned per material (no seams); each outline edge gets 0.70 or 0.50 according to the kind of the wall it lies on (exterior vs interior), so mixed groups are still correct.
12. **Wall chain commit** — the wall tool commits the whole chain on finish (Esc / double-click / closing click / tool switch) as one undo step, because face location lines need the mitred offset of the whole polyline.
13. **Rendering** — `Prim2D` is serialised to an SVG string by one pure function (`core/io/svgRender.ts`) used for the screen (inside a y-flipped model group with non-scaling strokes) and later for SVG/PDF export. Hit-testing is geometric, not DOM-based.
14. **Screen line weights** — px = lw × 2.4 (min 1 px), or lw × calibrated px/mm when "Show true line weights" is on. Dashes use paper-mm × calibrated px/mm so they look like the print.
15. **Equivalent scale** — calibration is stored in CSS px per physical mm (CSS px already include devicePixelRatio), so ≈1:N = pxPerMm / zoom and zoom % = zoom × viewScale / pxPerMm.
16. **Persistence before Phase 5** — projects live in an in-memory repository until IndexedDB arrives in Phase 5.
17. **Room tool** also creates a `Room` record (seeded at the rectangle centre) so the room exists immediately; one record per detected region.

## Phase 2

18. **Temporary dimension input** — typing a number while hovering a wall locks the ghost and sets the distance from the opening edge to the face corner on the hovered side; Tab switches between the start and end gap; clicking a dimension label also locks it. Distances are measured on the face the cursor is on (so the inside clear distance is used when hovering from inside the room).
19. **Opening side** — `opensTo` defaults to the face the cursor was on when placing; moving an opening to another wall re-derives it.
20. **Cut-plane rule for openings** — an opening is drawn as a gap in the wall only when the cut plane passes through it (`sill < cut < head`); otherwise (high windows) the wall stays solid and the opening is drawn dashed.
21. **Overlap rule** — openings on the same wall overlap only if both their horizontal and vertical ranges intersect (a high window above a door is allowed).
22. **Floor-finish code** — `F01…` by the material's order among floor materials, unless the material has an explicit `code`.
23. **Room tags** use a paper-coloured halo behind the text so they stay legible over hatches and patterns.

## Phase 3

24. **Item local axes** — origin at the footprint centre on the floor; local +y is the item's *front*, −y its back. `rotation` is CCW degrees; `mirrored` flips local x before rotating. Wall snapping puts the back on the wall face and turns the front toward the room.
25. **Plan symbol fallback** — catalog items may supply a hand-drawn `planSymbol`; otherwise the plan symbol is the top-view outline of the item's solids drawn bottom-to-top with paper fill. Items whose bottom is at/above the cut plane (wall cabinets, hoods) are drawn dashed without fill.
26. **Collisions** — footprint intersection > 100 mm² *and* overlapping z ranges; host/child pairs and `noCollide` items (rugs, shower zone, glass screen, small accessories) are excluded; items overlapping wall outlines are reported as wall collisions.
27. **Depth edits keep the back edge** — changing depth (field or a parameter like sliding doors → 650) moves the centre so an item standing against a wall stays against it. Width edits stay centred.
28. **Groups** — a shared `groupId` on items; selecting any member selects the group (expanded in a selection subscriber). No nested groups.
29. **Clipboard** — JSON payload `{ app: 'quickplan', v: 1, items, origin }` written to the system clipboard (falls back to memory when permission is denied); paste re-ids items, keeps intra-set host/group links and renumbers tags. Paste goes to the right-click point when used from the context menu, otherwise offset by (+200, −200).
30. **Commands registry** — one list of commands feeds both the context menu (by `menu` group) and the Ctrl+K palette (plus tools and catalog items).
31. **Editor registries live in `editorRegistry.ts`**, not in `EditorPage.tsx`, because EditorPage imports the feature modules that register into them (circular import / TDZ).

## Phase 4

32. **Dimension line geometry** — the dimension line passes through the first anchor plus `offset` along the left normal of the measuring axis (horizontal: +y, vertical: −x, aligned: left of a→b). All anchors are projected onto it, so moving the first anchor moves the line with it and the stored offset stays meaningful.
33. **Readable text** — text angle is normalised to (−90°, 90°], so horizontal text reads from the bottom and vertical text from the right; text that does not fit between the terminators moves past the end with a short leader.
34. **Lost anchors** — when an anchored object is deleted, the renderer keeps the last resolved position (cached per annotation/anchor in memory) and draws the dimension in the warning colour; the inspector shows a notice. Reloading a project with a lost anchor drops that dimension point until it is re-attached (no stale coordinates are stored in the file).
35. **Auto-dimension** — works on the bounding box of all walls: for each side the exterior faces lying on that box edge provide the overall row (outer corners), the segment row (junction nodes, degree ≥ 3, plus facade steps away from the corners) and the openings row (opening edges); rows are 10, 17, 24 mm (paper) outside the wall. Clear room sizes use wall-face anchors found by casting rays from each room's interior point. Re-running replaces earlier automatic dimensions (`auto: true`), leaving manual ones.
36. **Text entry** — the text and leader tools create a placeholder text and focus the inspector field instead of an in-canvas editor; this keeps undo simple (one command) and works with Thai IME.

## Phase 5

37. **Storage layer** — `idb` wraps IndexedDB (`quickplan` v1: projects, docs, assets, snapshots with a `byProject` index, library). The document is stored as plain JSON in `docs`; metadata (name, dates, size, thumbnail Blob, last export) in `projects` so the home page never loads whole documents. `projectsRepo.ts` stays as a re-export so earlier imports keep working.
38. **Autosave trigger** — the session subscribes to the doc store and saves 800 ms after the last change. A drag runs inside a history transaction, so the save is scheduled when the transaction ends (the doc object does not change at commit). `updatedAt` is stamped on the saved copy, not through a command, so autosave never creates undo steps.
39. **Snapshots** — automatic every 10 minutes of continuous editing (checked on save), latest 20 automatic kept, manual versions are never pruned. "Replace current" is a single undoable store command; "Restore as copy" creates a new project.
40. **Multi-tab lock** — BroadcastChannel `quickplan-lock`: an opening tab sends `claim`; a tab already holding the project answers `held`, and the newcomer switches the doc store to read-only with a banner. When the holder closes or leaves it sends `release`, and the read-only tab reloads the saved copy and takes over. No timestamps or leases are needed because a crashed tab cannot answer `held`.
41. **.qplan** — fflate ZIP with `mimetype` first and stored, then `manifest.json`, `project.json`, `thumbnail.png`, `assets/<id>.<ext>`. Import accepts ZIP or raw JSON (detected by the `PK` signature), runs `migrate()` and then a zod schema. The schema is deliberately loose (`looseObject`): it checks the structure and fields the app relies on, so a valid file from the same schema version is never rejected for an optional field. An imported project keeps its id unless that id already exists locally, so export → delete → import gives back an identical document.
42. **Migrations** — `migrations[n]` upgrades n → n+1; a missing `schemaVersion` means 1; a newer version than the app knows throws `NewerSchemaError`, shown as "update the app" rather than a partial load.
43. **SVG/PNG export** — one SVG document per plan at true paper size (`width="…mm"`, 1 user unit = 1 model mm under a y-flip), black-and-white print colours, with Sarabun embedded as data-URL `@font-face` so Thai renders when the SVG is opened elsewhere or rasterised. PNG is rasterised from that SVG on a canvas at 150/300/600 dpi, white or transparent. Thumbnails reuse the same path at 512 px (annotations off).
44. **File System Access** — Ctrl+S keeps the file handle per project for the session (not persisted: handles need a fresh permission prompt after reload anyway); without the API it downloads `<name>.qplan`. Ctrl+S / Ctrl+O are caught in the capture phase so they also work while a text field has focus and never trigger the browser's "Save page".
45. **Templates** — built with pure helpers (`core/templates/builder.ts`) on the same wall-graph functions the Room tool uses: rooms are laid out by clear size, then `thickenOuterWalls` turns the outer boundary into exterior walls by moving nodes outward, keeping clear sizes. Items are placed with `against(room, side, along)`. A test checks every template for valid rooms, valid openings and no collisions. Later phases add MEP, ceilings, views and sheets to the master-suite template through `registerTemplateEnhancer`, so the template grows with the features.
46. **Error boundary** — catches render crashes and offers a raw JSON download of the in-memory document (no IndexedDB needed), which the import accepts.

## Phase 6

47. **Scene = closed meshes of planar faces** (`core/scene/buildScene.ts`). Every solid (walls, opening frames/leaves/glass, catalog solids, MEP plates, slab, ceilings) becomes faces with outward normals built by construction (CCW from outside; mirrored items reversed). Wall side faces are single polygons with opening holes (no seams in elevation), with reveals, top/bottom and ends. Ends at junctions are kept for closure but flagged `draw: false`, so sections still chain into closed loops while nothing z-fights inside a joint.
48. **Projection** — orthographic basis (u right, v up, w towards the viewer); back faces culled; faces clipped in 3D by half-spaces (section plane, depth, lateral crop) with Sutherland–Hodgman; painter's sort by face centroid depth. Opaque fills hide (paper in line mode, Lambert-shaded material colour in shaded mode); glass/translucent fills are light and transparent and never hide; an object opacity below 1 makes its fill transparent by that amount and it stops counting as an occluder (`visibleFraction` and dashed hidden lines use the same rule).
49. **Edges** — only feature edges are stroked: boundary edges, silhouettes and creases (> 25° between the two faces). Coplanar splits and cylinder facets are not drawn. A shared edge is drawn once, by the face painted last. Edges are clipped as 3D segments so clip boundaries never add lines.
50. **Sections** — cut faces come from intersecting every face (holes included) with the plane, pairing crossings along the face/plane line, chaining segments into loops and resolving nesting with XOR. Walls and slabs merge per hatch (union, no seams) with 0.5/0.7 cut lines; other cut objects are outlined on top.
51. **Interior elevations are sections**: the plane sits 2 mm inside the wall behind the viewer, depth = room depth + 20 mm, crop = room width + 300 mm, so the side walls, slab and ceiling show cut. Furniture and MEP whose centre lies in the half of the room behind the viewer are left out (otherwise a wardrobe on the near wall would cover the elevation). A–D look up, right, down, left on the plan (clockwise).
52. **RCP orientation** — drawn in the same orientation as the plan (a mirror on the floor), which is the reflected-ceiling-plan convention; it shows cut walls, jamb lines (no swings), ceiling heights/materials, drop ceilings, cove light and tall built-ins dashed. Lights etc. come from `registerRcpLayer` (Phase 7).
53. **Ortho3** — front = viewer looking along `frontAngle` (for an item: rotation + 270°, looking at its front face). Top view keeps the front at the bottom. First angle: Top below, Left view on the right; third angle: Top above, Right view on the right; 20 mm paper gaps; W and H on the front view, D on the side view; ISO projection symbol.
54. **Markers** — section lines and elevation markers are drawn from `project.views` (no duplicate annotation records), so deleting a view removes its marker. Double-click on a marker opens the view.
55. **Manual dimensions in views** are `dim-linear` annotations with free anchors and `viewId`, stored in the first level; the plan ignores annotations that have a `viewId`.
56. **MEP basics moved forward** — `createMep` and default heights (§12.4) were added now so the master-bedroom template can show bedside outlets in elevations (Phase 6 AC). The MEP tool, symbols and wiring are still Phase 7.

## Phase 7

57. **Lint runs on the whole document per change, cached by snapshot** — the store produces a new immutable document per edit, so a WeakMap keyed by the document lets the Checks tab, the status badge and the checklists share one run. Options: incremental per-entity lint (complex), worker (overkill at this size). The UI reads it through useDeferredValue so typing never waits for lint.
58. **Issue keys = ruleId + sorted entity ids** — stable across edits and reloads, so lintIgnores keeps working while the same objects are involved; when an entity is deleted the ignore simply stops matching.
59. **Clearances come from catalog data** (`clearances` on each item def): a zone rectangle on that side of the item is tested against walls and floor furniture below 1.2 m (2% area tolerance). Bed side walkways skip the first 500 mm at the head, where the bedside tables stand. Chairs are not obstacles for USE-CHAIR-BACK. Rule thresholds override the catalog depth.
60. **LAW-BED-AREA uses the minimum bounding rectangle's short side** for the 2.50 m dimension (polygon rooms included), with 0.5 mm tolerance for rounding.
61. **Exterior openings = openings in walls of kind 'exterior' with no room on one side** — used for LAW-VENT and LAW-BATH ventilation (window/door area). A bathroom exhaust fan, or the room's mechanicalVentilation flag, satisfies ventilation.
62. **A bedroom door that leads into a bathroom only needs the bathroom width (0.70 m)** — otherwise every en-suite door was flagged by the 0.80 m bedroom-door rule.
63. **Checklist auto items are derived, not stored** — they are recomputed from lint issues and the model, so deleting a bedside outlet unticks the item immediately. room.checklist stores only manual 'done' and user 'na' (n/a overrides an auto result). Progress = done ÷ applicable items.
64. **Living and dining share one checklist, as do bathroom and WC**; kitchen, study and laundry have short checklists (automatic part + manual part). Spec §13 details only the bedroom.
65. **MEP symbols are drawn at a fixed paper size** (radius 1.6 mm × scale), except AC units, which are drawn at true size. Wall kinds sit on the wall face with local +y into the room; ceiling kinds go to the RCP (plus switches and wiring); the plan shows everything.
66. **Wires use the DXF bulge convention** (bulge = tan(sweep/4)), so Phase 8's DXF export can write them directly. Wiring is a mode of the MEP tool (W), not a separate tool.
67. **BOQ wall finishes** — a face's material counts as tile when its id contains tile/ceramic/stone, and as wallpaper when it contains wallpaper; everything else is paint. Above `toHeight` the base material (default paint) applies. Openings are deducted up to the ceiling height. Wall tiles are also given as a 300×600 piece count.
68. **Electrical load uses nominal watts per kind** (or the point's own `watt` param in later phases), for the schedule total only; it is not a circuit design.
69. **Fixed a geometry-cache bug**: room building edited walls/nodes in place, so the WeakMap wall-geometry cache returned stale (empty) geometry for templates. roomBuilder now hands out fresh arrays. Two Phase 6 occlusion tests had relied on the missing near wall; they now cut inside the room, as a real interior elevation does.
70. **Templates adjusted to pass lint** — master suite: door hinge at the far end with its switch on the handle side, a general outlet moved off the wardrobe wall, the bathroom WP outlet moved off the mirror cabinet, WIC shelving re-laid. Condo/house got exhaust fans, a dining window, and bathrooms ≥ 1.5 m².
71. **The Tables tab widens the left panel** (34 vw) while it is open; the other tabs keep the normal width.
