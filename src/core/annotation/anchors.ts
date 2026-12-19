import type { AnchorRef, Level, Vec2 } from '../model/types';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { facePoint } from '../geometry/wallJoins';
import { openingGeoms } from '../geometry/openings';
import { itemPoint } from '../scene/solids';
import { dist, dot, projectOnSegment, sub } from '../geometry/vec';

/** Resolve an associative anchor to a point; null when the referenced object no longer exists. */
export function resolveAnchor(level: Level, ref: AnchorRef): Vec2 | null {
  switch (ref.t) {
    case 'free':
      return ref.p;
    case 'node': {
      const n = level.nodes.find((x) => x.id === ref.id);
      return n ? { x: n.x, y: n.y } : null;
    }
    case 'wallCorner': {
      const g = wallGeometryOf(level).walls.get(ref.wallId);
      if (!g) return null;
      return ref.side === 'left' ? (ref.end === 'a' ? g.leftA : g.leftB) : ref.end === 'a' ? g.rightA : g.rightB;
    }
    case 'wallFace': {
      const g = wallGeometryOf(level).walls.get(ref.wallId);
      if (!g) return null;
      return facePoint(g, ref.side, Math.min(g.length, Math.max(0, ref.at)));
    }
    case 'openingEdge': {
      const g = openingGeoms(level).get(ref.id);
      if (!g) return null;
      return g.P(ref.edge === 'start' ? g.t0 : g.t1, 0);
    }
    case 'itemPoint': {
      const it = level.items.find((i) => i.id === ref.id);
      return it ? itemPoint(it, ref.point) : null;
    }
  }
}

/** Last known position used when an anchor's object was deleted (dimension becomes free, shown in warning colour). */
export function resolveOrFree(level: Level, ref: AnchorRef, fallback: Vec2): { p: Vec2; lost: boolean } {
  const p = resolveAnchor(level, ref);
  return p ? { p, lost: false } : { p: fallback, lost: true };
}

/**
 * Find the best associative anchor near `p` within `tol`: wall nodes, wall face corners, opening edges,
 * item points; otherwise a point on a wall face; otherwise free.
 */
export function findAnchor(level: Level, p: Vec2, tol: number): { ref: AnchorRef; p: Vec2 } {
  let best: { ref: AnchorRef; p: Vec2; d: number } | null = null;
  const consider = (ref: AnchorRef, q: Vec2, bias = 0) => {
    const d = dist(p, q) + bias;
    if (d <= tol && (!best || d < best.d)) best = { ref, p: q, d };
  };
  const geo = wallGeometryOf(level);
  for (const g of geo.walls.values()) {
    consider({ t: 'wallCorner', wallId: g.id, side: 'left', end: 'a' }, g.leftA);
    consider({ t: 'wallCorner', wallId: g.id, side: 'left', end: 'b' }, g.leftB);
    consider({ t: 'wallCorner', wallId: g.id, side: 'right', end: 'a' }, g.rightA);
    consider({ t: 'wallCorner', wallId: g.id, side: 'right', end: 'b' }, g.rightB);
  }
  for (const n of level.nodes) consider({ t: 'node', id: n.id }, n, tol * 0.3);
  for (const g of openingGeoms(level).values()) {
    for (const edge of ['start', 'end'] as const) {
      const t = edge === 'start' ? g.t0 : g.t1;
      for (const v of [-g.wall.half, 0, g.wall.half]) consider({ t: 'openingEdge', id: g.o.id, edge }, g.P(t, v), v === 0 ? tol * 0.1 : 0);
    }
  }
  for (const it of level.items)
    for (const point of ['left', 'right', 'front', 'back', 'center'] as const) consider({ t: 'itemPoint', id: it.id, point }, itemPoint(it, point), tol * 0.2);
  if (best) {
    const b = best as { ref: AnchorRef; p: Vec2 };
    return { ref: b.ref, p: b.p };
  }
  // on a wall face
  for (const g of geo.walls.values()) {
    for (const side of ['left', 'right'] as const) {
      const a = side === 'left' ? g.leftA : g.rightA;
      const b = side === 'left' ? g.leftB : g.rightB;
      const pr = projectOnSegment(p, a, b);
      if (pr.dist <= tol) {
        const at = dot(sub(pr.point, g.a), g.dir);
        return { ref: { t: 'wallFace', wallId: g.id, side, at: Math.round(at) }, p: pr.point };
      }
    }
  }
  return { ref: { t: 'free', p: { x: Math.round(p.x), y: Math.round(p.y) } }, p };
}
