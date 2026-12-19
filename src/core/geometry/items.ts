import type { Id, Item, Level, Vec2 } from '../model/types';
import { wallGeometryOf } from './levelGeometry';
import type { WallGeom } from './wallJoins';
import { faceRange } from './wallJoins';
import { add, angleOf, dot, mul, normAngle, projectOnSegment, segmentIntersect, sub } from './vec';
import { itemFootprint } from '../scene/solids';
import { bbox, intersection, area, type Poly } from './polygon';

export interface WallSnap {
  x: number;
  y: number;
  rotation: number;
  wallId: Id;
  side: 'left' | 'right';
  dist: number;
}

/**
 * Snap an item of depth `d` so its back (local −y) sits on the nearest wall face within `tol` of the item's back edge.
 * Rotation becomes perpendicular to the wall, front facing away from it. Position along the wall is kept,
 * clamped to the face range when the item fits.
 */
export function snapItemToWall(level: Pick<Level, 'nodes' | 'walls'>, p: Vec2, w: number, d: number, tol: number, prefRotation?: number): WallSnap | null {
  const geo = wallGeometryOf(level);
  let best: WallSnap | null = null;
  for (const g of geo.walls.values()) {
    const pr = projectOnSegment(p, g.a, g.b);
    const side: 'left' | 'right' = dot(sub(p, g.a), g.n) >= 0 ? 'left' : 'right';
    const s = side === 'left' ? 1 : -1;
    const faceDist = s * dot(sub(p, g.a), g.n) - g.half; // centre → face
    // the back edge is d/2 behind the centre (for whichever orientation we'd snap to)
    const gap = Math.abs(faceDist - d / 2);
    if (faceDist < -1 || gap > tol) continue;
    const t = pr.t * g.length;
    const [f0, f1] = faceRange(g, side);
    const lo = Math.min(f0, f1);
    const hi = Math.max(f0, f1);
    if (t < lo - w / 2 || t > hi + w / 2) continue;
    const tc = hi - lo >= w ? Math.min(hi - w / 2, Math.max(lo + w / 2, t)) : (lo + hi) / 2;
    const normal = mul(g.n, s);
    const pos = add(add(g.a, mul(g.dir, tc)), mul(normal, g.half + d / 2));
    // front = local +y must point along `normal`; local +y after rotation r is (−sin r, cos r)
    const rotation = normAngle(angleOf(normal) - 90);
    if (!best || gap < best.dist || (gap === best.dist && prefRotation !== undefined && Math.abs(normAngle(rotation - prefRotation)) < 1)) {
      best = { x: Math.round(pos.x), y: Math.round(pos.y), rotation, wallId: g.id, side, dist: gap };
    }
  }
  return best;
}

/** True if the item's back is touching a wall face (within tol). */
export function isAgainstWall(level: Level, it: Item, tol = 5): boolean {
  const back = add({ x: it.x, y: it.y }, mul({ x: Math.sin((it.rotation * Math.PI) / 180), y: -Math.cos((it.rotation * Math.PI) / 180) }, it.d / 2));
  const geo = wallGeometryOf(level);
  for (const g of geo.walls.values()) {
    const pr = projectOnSegment(back, g.a, g.b);
    if (Math.abs(pr.dist - g.half) <= tol && pr.t > 0 && pr.t < 1) return true;
  }
  return false;
}

// ---------- collisions ----------
export interface Collision {
  a: Id;
  /** other item id, or wall id when `wall` */
  b: Id;
  wall?: boolean;
  area: number;
}

function zRange(it: Item): [number, number] {
  return [it.z, it.z + it.h];
}

/** Pairs of items whose footprints overlap (and z ranges overlap), plus items poking into walls. */
export function itemCollisions(level: Level, skip?: (it: Item) => boolean): Collision[] {
  const items = level.items.filter((i) => !i.hidden && !(skip && skip(i)));
  const fps = items.map((i) => ({ it: i, fp: itemFootprint(i), bb: bbox(itemFootprint(i)) }));
  const out: Collision[] = [];
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const A = fps[i],
        B = fps[j];
      if (A.bb.maxX <= B.bb.minX || B.bb.maxX <= A.bb.minX || A.bb.maxY <= B.bb.minY || B.bb.maxY <= A.bb.minY) continue;
      const [a0, a1] = zRange(A.it);
      const [b0, b1] = zRange(B.it);
      if (a1 <= b0 + 1 || b1 <= a0 + 1) continue;
      if (A.it.hostId === B.it.id || B.it.hostId === A.it.id) continue;
      const inter = intersection([[A.fp]], [[B.fp]]);
      const ar = inter.reduce((s, p) => s + area(p[0]), 0);
      if (ar > 100) out.push({ a: A.it.id, b: B.it.id, area: ar });
    }
  }
  const geo = wallGeometryOf(level);
  for (const { it, fp, bb } of fps) {
    for (const g of geo.walls.values()) {
      const wb = bbox(g.polygon);
      if (wb.maxX <= bb.minX || bb.maxX <= wb.minX || wb.maxY <= bb.minY || bb.maxY <= wb.minY) continue;
      const inter = intersection([[fp]], [[g.polygon]]);
      const ar = inter.reduce((s, p) => s + area(p[0]), 0);
      if (ar > 100) out.push({ a: it.id, b: g.id, wall: true, area: ar });
    }
  }
  return out;
}

// ---------- distances (Alt) ----------
export interface RayHit {
  from: Vec2;
  to: Vec2;
  dist: number;
}

function rayToWalls(walls: Iterable<WallGeom>, from: Vec2, dir: Vec2, maxLen = 20000): RayHit | null {
  const far = add(from, mul(dir, maxLen));
  let best: RayHit | null = null;
  for (const g of walls) {
    const poly = g.polygon;
    for (let i = 0; i < poly.length; i++) {
      const hit = segmentIntersect(from, far, poly[i], poly[(i + 1) % poly.length]);
      if (hit && hit.t > 1e-6) {
        const d = hit.t * maxLen;
        if (!best || d < best.dist) best = { from, to: hit.p, dist: d };
      }
    }
  }
  return best;
}

/** Distances from the midpoints of an item's four sides to the nearest wall, along the item's local axes. */
export function itemWallDistances(level: Level, it: Pick<Item, 'x' | 'y' | 'w' | 'd' | 'rotation' | 'mirrored' | 'z'>): RayHit[] {
  const geo = wallGeometryOf(level);
  const r = (it.rotation * Math.PI) / 180;
  const ax = { x: Math.cos(r), y: Math.sin(r) };
  const ay = { x: -Math.sin(r), y: Math.cos(r) };
  const c = { x: it.x, y: it.y };
  const out: RayHit[] = [];
  for (const [dir, half] of [
    [ax, it.w / 2],
    [mul(ax, -1), it.w / 2],
    [ay, it.d / 2],
    [mul(ay, -1), it.d / 2],
  ] as [Vec2, number][]) {
    const from = add(c, mul(dir, half));
    const hit = rayToWalls(geo.walls.values(), from, dir);
    if (hit && hit.dist >= 1) out.push({ ...hit, dist: Math.round(hit.dist) });
  }
  return out;
}

// ---------- smart guides ----------
export interface Guide {
  a: Vec2;
  b: Vec2;
}

function keyLines(fp: Poly): { xs: number[]; ys: number[]; bb: ReturnType<typeof bbox> } {
  const bb = bbox(fp);
  return { xs: [bb.minX, (bb.minX + bb.maxX) / 2, bb.maxX], ys: [bb.minY, (bb.minY + bb.maxY) / 2, bb.maxY], bb };
}

/**
 * Snap a moving selection (bounding box of `moving` footprints + delta) to edges/centres of other items' bounding
 * boxes within `tol`. Returns the adjusted delta and guide lines to display.
 */
export function smartGuideSnap(moving: Poly[], others: Poly[], delta: Vec2, tol: number): { delta: Vec2; guides: Guide[] } {
  if (!moving.length) return { delta, guides: [] };
  const all = moving.flat().map((p) => add(p, delta));
  const m = keyLines(all);
  let bestX: { d: number; at: number; o: ReturnType<typeof bbox> } | null = null;
  let bestY: { d: number; at: number; o: ReturnType<typeof bbox> } | null = null;
  for (const o of others) {
    const k = keyLines(o);
    for (const mx of m.xs)
      for (const ox of k.xs) {
        const d = ox - mx;
        if (Math.abs(d) <= tol && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: ox, o: k.bb };
      }
    for (const my of m.ys)
      for (const oy of k.ys) {
        const d = oy - my;
        if (Math.abs(d) <= tol && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: oy, o: k.bb };
      }
  }
  const nd = { x: delta.x + (bestX?.d ?? 0), y: delta.y + (bestY?.d ?? 0) };
  const guides: Guide[] = [];
  const bb = m.bb;
  if (bestX) {
    const y0 = Math.min(bb.minY + (bestY?.d ?? 0), bestX.o.minY);
    const y1 = Math.max(bb.maxY + (bestY?.d ?? 0), bestX.o.maxY);
    guides.push({ a: { x: bestX.at, y: y0 }, b: { x: bestX.at, y: y1 } });
  }
  if (bestY) {
    const x0 = Math.min(bb.minX + (bestX?.d ?? 0), bestY.o.minX);
    const x1 = Math.max(bb.maxX + (bestX?.d ?? 0), bestY.o.maxX);
    guides.push({ a: { x: x0, y: bestY.at }, b: { x: x1, y: bestY.at } });
  }
  return { delta: nd, guides };
}

// ---------- align & distribute ----------
export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

/** Translation per item to align their bounding boxes. */
export function alignDeltas(items: Item[], mode: AlignMode): Map<Id, Vec2> {
  const bbs = items.map((i) => ({ id: i.id, bb: bbox(itemFootprint(i)) }));
  const all = {
    minX: Math.min(...bbs.map((b) => b.bb.minX)),
    maxX: Math.max(...bbs.map((b) => b.bb.maxX)),
    minY: Math.min(...bbs.map((b) => b.bb.minY)),
    maxY: Math.max(...bbs.map((b) => b.bb.maxY)),
  };
  const out = new Map<Id, Vec2>();
  for (const { id, bb } of bbs) {
    let dx = 0,
      dy = 0;
    if (mode === 'left') dx = all.minX - bb.minX;
    if (mode === 'right') dx = all.maxX - bb.maxX;
    if (mode === 'centerX') dx = (all.minX + all.maxX) / 2 - (bb.minX + bb.maxX) / 2;
    if (mode === 'bottom') dy = all.minY - bb.minY;
    if (mode === 'top') dy = all.maxY - bb.maxY;
    if (mode === 'centerY') dy = (all.minY + all.maxY) / 2 - (bb.minY + bb.maxY) / 2;
    out.set(id, { x: Math.round(dx), y: Math.round(dy) });
  }
  return out;
}

/** Equal gaps between ≥3 items along an axis (outer items stay put). */
export function distributeDeltas(items: Item[], axis: 'x' | 'y'): Map<Id, Vec2> {
  const bbs = items.map((i) => ({ id: i.id, bb: bbox(itemFootprint(i)) }));
  const lo = (b: (typeof bbs)[number]) => (axis === 'x' ? b.bb.minX : b.bb.minY);
  const hi = (b: (typeof bbs)[number]) => (axis === 'x' ? b.bb.maxX : b.bb.maxY);
  bbs.sort((a, b) => lo(a) + hi(a) - (lo(b) + hi(b)));
  const out = new Map<Id, Vec2>();
  if (bbs.length < 3) return out;
  const span = hi(bbs[bbs.length - 1]) - lo(bbs[0]);
  const sizes = bbs.reduce((s, b) => s + hi(b) - lo(b), 0);
  const gap = (span - sizes) / (bbs.length - 1);
  let cur = lo(bbs[0]);
  for (const b of bbs) {
    const d = Math.round(cur - lo(b));
    out.set(b.id, axis === 'x' ? { x: d, y: 0 } : { x: 0, y: d });
    cur += hi(b) - lo(b) + gap;
  }
  return out;
}

/** Rotate a point set around a pivot by 90° steps etc. — used by group rotate. */
export function rotateAbout(p: Vec2, pivot: Vec2, degrees: number): Vec2 {
  const r = (degrees * Math.PI) / 180;
  const dx = p.x - pivot.x,
    dy = p.y - pivot.y;
  return { x: pivot.x + dx * Math.cos(r) - dy * Math.sin(r), y: pivot.y + dx * Math.sin(r) + dy * Math.cos(r) };
}
