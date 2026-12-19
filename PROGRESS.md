# Quick Plan — Progress

- [x] **Phase 0 — Setup**: Vite + React + TS strict, ESLint, Prettier, vitest, folder structure, CSS tokens, theme (no flash), i18n (th default / en), hash router, project list page (empty), PROGRESS/DECISIONS/README
- [x] **Phase 1 — Canvas and walls**: SVG canvas (pan/zoom/pinch), rulers + draggable guides, zoom-adaptive grid, status bar coords + equivalent scale, unit parser/formatter, docStore undo/redo (immer patches, drag = 1 step, 200 steps), wall tool (typed length/angle, location line), snapping (grid/end/mid/perp/angle/face), wall graph + mitred joins (L/T/X/n-way/acute bevel/step), room tool (clear size, shared walls, typed W×D), select/move/delete/nudge walls, node + parallel wall drags, wall inspector with keep-face thickness, wall presets
- [x] **Phase 2 — Openings and rooms**: 10 door + 10 window types + void/arch, ghost placement with clickable/typed temporary dimensions, X / Shift+X flips, drag along or between walls, red ghost on overlap / past wall end, auto room detection, room tag (name, m², level, floor code), room inspector (type, floor, tile pattern, ceiling, ventilation, sun), plan conventions (cut-plane gaps vs dashed high windows, frames, swings, sills, tags, merged poché + hatch), layers panel (show/lock)
- [x] **Phase 3 — Furniture library**: catalog (≈65 items: bedroom, bathroom, living, dining, kitchen, laundry, kids, outdoor) built from solids + plan symbols, library tab with search and thumbnails, click or drag-drop placement, wall snap (300 mm, back to face), host mounting, 8 resize handles + rotate handle, Shift+R / Shift+H / Shift+V, item inspector (presets, params incl. wardrobe modules, materials per part, opacity, layer, lock), z-aware collisions, smart guides, Alt distances, group, align/distribute, copy/cut/paste/duplicate (clipboard JSON), context menu, Ctrl+K palette
- [ ] **Phase 4 — Dimensions and annotation**
- [ ] **Phase 5 — Saving and files**
- [ ] **Phase 6 — Views**
- [ ] **Phase 7 — MEP, design checker, schedules**
- [ ] **Phase 8 — Printing and CAD**
- [ ] Phase 9 — 3D (optional)
- [ ] Phase 10 — Polish
