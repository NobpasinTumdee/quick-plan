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
