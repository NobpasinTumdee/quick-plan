import type { Level, Project, Vec2 } from '../core/model/types';
import { findLevel, useDoc } from '../state/docStore';
import { toScreen, useUi } from '../state/uiStore';
import { wallGeometryOf } from '../core/geometry/levelGeometry';
import { snapPoint, type SnapResult } from '../core/geometry/snap';

/** Helpers shared by tools (read current state imperatively). */
export const ctx = {
  doc(): Project {
    return useDoc.getState().doc!;
  },
  level(): Level {
    const doc = useDoc.getState().doc!;
    return findLevel(doc, useUi.getState().levelId ?? doc.levels[0].id);
  },
  levelIndex(): number {
    const doc = useDoc.getState().doc!;
    const id = useUi.getState().levelId;
    return Math.max(0, doc.levels.findIndex((l) => l.id === id));
  },
  geo() {
    return wallGeometryOf(ctx.level());
  },
  cam() {
    return useUi.getState().camera;
  },
  S(p: Vec2): Vec2 {
    return toScreen(useUi.getState().camera, p);
  },
  /** convert screen px to model mm at the current zoom */
  px(n: number): number {
    return n / useUi.getState().camera.zoom;
  },
  snap(p: Vec2, opts: { from?: Vec2; disabled?: boolean; points?: Vec2[]; excludeNodeIds?: string[]; excludeWallIds?: string[] } = {}): SnapResult {
    const doc = ctx.doc();
    const level = ctx.level();
    const ui = useUi.getState();
    if (opts.disabled) {
      const r: SnapResult = { p: { x: Math.round(p.x), y: Math.round(p.y) }, kind: 'none' };
      ui.set({ snap: r });
      return r;
    }
    const geo = wallGeometryOf(level);
    const guidesPts: Vec2[] = [];
    const r = snapPoint(p, {
      nodes: level.nodes,
      walls: [...geo.walls.values()],
      from: opts.from,
      tol: ctx.px(10),
      settings: doc.settings.snap,
      gridSize: effectiveGrid(doc.settings.gridSize, ui.camera.zoom),
      points: [...(opts.points ?? []), ...guidesPts],
      excludeNodeIds: opts.excludeNodeIds,
      excludeWallIds: opts.excludeWallIds,
    });
    // ruler guides
    for (const g of ui.guides) {
      if (r.kind === 'end' || r.kind === 'mid') break;
      if (g.axis === 'x' && Math.abs(p.x - g.value) < ctx.px(8)) r.p = { ...r.p, x: g.value };
      if (g.axis === 'y' && Math.abs(p.y - g.value) < ctx.px(8)) r.p = { ...r.p, y: g.value };
    }
    r.p = { x: Math.round(r.p.x), y: Math.round(r.p.y) };
    ui.set({ snap: r });
    return r;
  },
  tick() {
    useUi.getState().tick();
  },
};

/** Grid snap step adapts to zoom so that it stays usable (≥ ~6 px on screen). */
export function effectiveGrid(grid: number, zoom: number): number {
  let g = grid;
  while (g * zoom < 6) g *= 10;
  while (g >= 20 && g * zoom > 120) g /= 10;
  return g;
}
