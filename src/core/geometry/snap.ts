import type { Id, SnapSettings, Vec2 } from '../model/types';
import type { WallGeom } from './wallJoins';
import { add, angleOf, dist, dot, fromAngle, mid, mul, projectOnLine, projectOnSegment, sub } from './vec';

export type SnapKind = 'end' | 'mid' | 'face' | 'perp' | 'angle' | 'grid' | 'point' | 'none';

export interface SnapResult {
  p: Vec2;
  kind: SnapKind;
  wallId?: Id;
  nodeId?: Id;
  /** guide line to draw (angle ray, perpendicular foot) */
  guide?: [Vec2, Vec2];
}

export interface SnapContext {
  nodes: { id: Id; x: number; y: number }[];
  walls: WallGeom[];
  /** previous point when drawing (enables angle & perpendicular snaps) */
  from?: Vec2;
  /** tolerance in model mm (screen px / zoom) */
  tol: number;
  settings: SnapSettings;
  gridSize: number;
  /** additional snap points (object corners, chain points) */
  points?: Vec2[];
  excludeNodeIds?: Id[];
  excludeWallIds?: Id[];
}

export const roundTo = (v: number, step: number): number => (step > 0 ? Math.round(v / step) * step : v);
export const snapToGrid = (p: Vec2, step: number): Vec2 => ({ x: roundTo(p.x, step), y: roundTo(p.y, step) });

export function snapPoint(p: Vec2, ctx: SnapContext): SnapResult {
  const { settings: s, tol } = ctx;
  const walls = ctx.excludeWallIds ? ctx.walls.filter((w) => !ctx.excludeWallIds!.includes(w.id)) : ctx.walls;

  // 1. endpoints / nodes / extra points
  if (s.endpoint) {
    let best: SnapResult | null = null;
    let bd = tol;
    for (const n of ctx.nodes) {
      if (ctx.excludeNodeIds?.includes(n.id)) continue;
      const d = dist(n, p);
      if (d <= bd) {
        bd = d;
        best = { p: { x: n.x, y: n.y }, kind: 'end', nodeId: n.id };
      }
    }
    for (const w of walls) {
      for (const c of [w.leftA, w.leftB, w.rightA, w.rightB]) {
        const d = dist(c, p);
        if (d <= bd) {
          bd = d;
          best = { p: c, kind: 'end', wallId: w.id };
        }
      }
    }
    for (const q of ctx.points ?? []) {
      const d = dist(q, p);
      if (d <= bd) {
        bd = d;
        best = { p: q, kind: 'point' };
      }
    }
    if (best) return best;
  }

  // 2. midpoints
  if (s.midpoint) {
    let best: SnapResult | null = null;
    let bd = tol;
    for (const w of walls) {
      for (const m of [mid(w.a, w.b), mid(w.leftA, w.leftB), mid(w.rightA, w.rightB)]) {
        const d = dist(m, p);
        if (d <= bd) {
          bd = d;
          best = { p: m, kind: 'mid', wallId: w.id };
        }
      }
    }
    if (best) return best;
  }

  // 3. perpendicular from the previous point onto wall faces / centrelines
  if (s.perpendicular && ctx.from) {
    let best: SnapResult | null = null;
    let bd = tol;
    for (const w of walls) {
      for (const [a, b] of [
        [w.a, w.b],
        [w.leftA, w.leftB],
        [w.rightA, w.rightB],
      ] as [Vec2, Vec2][]) {
        const foot = projectOnLine(ctx.from, a, b);
        if (foot.t < 0 || foot.t > 1 || foot.dist < 1) continue;
        const d = dist(foot.point, p);
        if (d <= bd) {
          bd = d;
          best = { p: foot.point, kind: 'perp', wallId: w.id, guide: [ctx.from, foot.point] };
        }
      }
    }
    if (best) return best;
  }

  // 4. angle snap (with grid-rounded length)
  let angleSnap: SnapResult | null = null;
  if (s.angle && ctx.from) {
    const v = sub(p, ctx.from);
    const L = Math.hypot(v.x, v.y);
    if (L > tol) {
      const step = s.angleStep || 15;
      const a = Math.round(angleOf(v) / step) * step;
      const dir = fromAngle(a);
      const along = dot(v, dir);
      const off = Math.abs(v.x * dir.y - v.y * dir.x);
      if (off <= Math.max(tol * 1.5, L * Math.sin((step / 4) * (Math.PI / 180)))) {
        const lenR = s.grid ? Math.max(roundTo(along, ctx.gridSize >= 100 ? 10 : ctx.gridSize), 0) : along;
        const q = add(ctx.from, mul(dir, lenR));
        angleSnap = { p: q, kind: 'angle', guide: [ctx.from, add(ctx.from, mul(dir, Math.max(lenR, L) + 2000))] };
      }
    }
  }

  // 5. faces / centrelines (nearest point on the wall)
  if (s.face) {
    let best: SnapResult | null = null;
    let bd = tol;
    for (const w of walls) {
      for (const [a, b] of [
        [w.leftA, w.leftB],
        [w.rightA, w.rightB],
        [w.a, w.b],
      ] as [Vec2, Vec2][]) {
        const pr = projectOnSegment(angleSnap ? angleSnap.p : p, a, b);
        if (pr.dist <= bd) {
          bd = pr.dist;
          best = { p: pr.point, kind: 'face', wallId: w.id };
        }
      }
    }
    if (best) return best;
  }

  if (angleSnap) return angleSnap;

  if (s.grid && ctx.gridSize > 0) return { p: snapToGrid(p, ctx.gridSize), kind: 'grid' };
  return { p, kind: 'none' };
}
