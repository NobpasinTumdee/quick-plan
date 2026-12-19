import type { Id, Level, Opening, OpeningCategory, OpeningType, Vec2 } from '../model/types';
import type { WallGeom } from './wallJoins';
import { faceRange } from './wallJoins';
import { add, dot, mul, projectOnSegment, sub } from './vec';
import type { Poly } from './polygon';
import { wallGeometryOf } from './levelGeometry';
import { newId } from '../model/ids';
import { layerId } from '../model/defaults';

export interface OpeningGeom {
  o: Opening;
  wall: WallGeom;
  /** edges along the centreline, mm from node a */
  t0: number;
  t1: number;
  /** local → world: P(u, v) = a + dir·u + n·v */
  P: (u: number, v: number) => Vec2;
  center: Vec2;
  cutout: Poly;
  issue: null | 'overlap' | 'outside';
}

export function localFrame(w: WallGeom) {
  return (u: number, v: number): Vec2 => add(add(w.a, mul(w.dir, u)), mul(w.n, v));
}

/** Clear range along a wall where openings fit (between the inner-most face corners). */
export function openingRange(w: WallGeom): [number, number] {
  const l = faceRange(w, 'left');
  const r = faceRange(w, 'right');
  return [Math.max(l[0], r[0], 0), Math.min(l[1], r[1], w.length)];
}

export function computeOpening(w: WallGeom, o: Opening, siblings: Opening[]): OpeningGeom {
  const t0 = o.offset - o.width / 2;
  const t1 = o.offset + o.width / 2;
  const P = localFrame(w);
  const e = w.half + 2;
  const cutout = [P(t0, -e), P(t1, -e), P(t1, e), P(t0, e)];
  const [lo, hi] = openingRange(w);
  let issue: OpeningGeom['issue'] = null;
  if (t0 < lo - 0.5 || t1 > hi + 0.5) issue = 'outside';
  else if (siblings.some((s) => s.id !== o.id && s.wallId === o.wallId && overlaps(s, o))) issue = 'overlap';
  return { o, wall: w, t0, t1, P, center: P(o.offset, 0), cutout, issue };
}

function overlaps(a: Opening, b: Opening): boolean {
  const a0 = a.offset - a.width / 2,
    a1 = a.offset + a.width / 2,
    b0 = b.offset - b.width / 2,
    b1 = b.offset + b.width / 2;
  if (a0 >= b1 - 0.5 || b0 >= a1 - 0.5) return false;
  // windows above each other (different heights) don't overlap
  const ah0 = a.sill,
    ah1 = a.sill + a.height,
    bh0 = b.sill,
    bh1 = b.sill + b.height;
  return ah0 < bh1 && bh0 < ah1;
}

export function openingGeoms(level: Level): Map<Id, OpeningGeom> {
  const geo = wallGeometryOf(level);
  const out = new Map<Id, OpeningGeom>();
  for (const o of level.openings) {
    const w = geo.walls.get(o.wallId);
    if (!w) continue;
    out.set(o.id, computeOpening(w, o, level.openings));
  }
  return out;
}

/** Is the opening cut by the plan cut plane (drawn as a gap in the wall)? */
export function isCutByPlane(o: Opening, cutPlane: number): boolean {
  return o.sill < cutPlane && o.sill + o.height > cutPlane;
}

/** Find the wall nearest to p (within tol of its centreline+half) and the offset along it. */
export function nearestWallFor(level: Level, p: Vec2, tol: number): { wall: WallGeom; offset: number; side: 'left' | 'right'; dist: number } | null {
  const geo = wallGeometryOf(level);
  let best: { wall: WallGeom; offset: number; side: 'left' | 'right'; dist: number } | null = null;
  for (const w of geo.walls.values()) {
    const pr = projectOnSegment(p, w.a, w.b);
    const d = pr.dist - w.half;
    if (d > tol) continue;
    if (!best || d < best.dist) {
      const side = dot(sub(p, w.a), w.n) >= 0 ? 'left' : 'right';
      best = { wall: w, offset: pr.t * w.length, side, dist: d };
    }
  }
  return best;
}

/** Clamp an opening centre so it stays inside the wall's clear range (if it fits). */
export function clampOffset(w: WallGeom, width: number, offset: number): number {
  const [lo, hi] = openingRange(w);
  if (hi - lo < width) return (lo + hi) / 2;
  return Math.min(hi - width / 2, Math.max(lo + width / 2, offset));
}

/** Distances from the opening edges to the ends of the wall face on the given side. */
export function edgeGaps(g: OpeningGeom, side: 'left' | 'right'): { start: number; end: number; faceStart: number; faceEnd: number } {
  const [f0, f1] = faceRange(g.wall, side);
  return { start: g.t0 - f0, end: f1 - g.t1, faceStart: f0, faceEnd: f1 };
}

export const DOOR_TYPES = ['single-swing', 'double-swing', 'unequal-double', 'sliding', 'sliding-double', 'pocket', 'bifold', 'folding', 'barn', 'glass-swing'] as const;
export const WINDOW_TYPES = ['sliding-2', 'sliding-3', 'sliding-4', 'casement', 'casement-double', 'awning', 'fixed', 'louver', 'bay', 'corner'] as const;
export const OPENING_TYPES = ['void', 'arch'] as const;

export function nextTag(level: Level[] | Level, prefix: string): string {
  const levels = Array.isArray(level) ? level : [level];
  let max = 0;
  for (const l of levels)
    for (const o of l.openings) {
      const m = new RegExp(`^${prefix}(\\d+)$`).exec(o.tag);
      if (m) max = Math.max(max, Number(m[1]));
    }
  return `${prefix}${max + 1}`;
}

export function defaultLeafCount(type: OpeningType): 1 | 2 | 3 | 4 {
  switch (type) {
    case 'double-swing':
    case 'unequal-double':
    case 'sliding-double':
    case 'casement-double':
    case 'sliding-2':
      return 2;
    case 'sliding-3':
      return 3;
    case 'sliding-4':
    case 'folding':
      return 4;
    default:
      return 1;
  }
}

export function createOpening(
  category: OpeningCategory,
  type: OpeningType,
  wallId: Id,
  offset: number,
  over: Partial<Opening> & { tag: string },
): Opening {
  const isDoor = category === 'door';
  const isWin = category === 'window';
  return {
    id: newId('op'),
    wallId,
    category,
    type,
    offset: Math.round(offset),
    width: isDoor ? 800 : isWin ? 1200 : 900,
    height: isDoor ? 2000 : isWin ? 1100 : 2000,
    sill: isWin ? 900 : 0,
    hinge: 'start',
    opensTo: 'left',
    swingAngle: 90,
    frame: { width: isDoor ? 50 : 40, depth: 100, materialId: isDoor ? 'mat-frame-wood' : 'mat-frame-alu' },
    leafCount: defaultLeafCount(type),
    glassMaterialId: isWin || type === 'glass-swing' ? 'mat-glass' : undefined,
    params: isWin ? { insectScreen: false, grille: false } : {},
    layerId: layerId(isDoor ? 'A-DOOR' : isWin ? 'A-WIND' : 'A-DOOR'),
    ...over,
  };
}
