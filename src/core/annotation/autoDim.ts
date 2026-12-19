import type { AnchorRef, Annotation, DimStyle, Level, Vec2 } from '../model/types';
import { newId } from '../model/ids';
import { wallGeometryOf } from '../geometry/levelGeometry';
import type { WallGeom } from '../geometry/wallJoins';
import { openingGeoms } from '../geometry/openings';
import { resolveRooms } from '../geometry/rooms';
import { bbox, interiorPoint } from '../geometry/polygon';
import { add, dot, mul, segmentIntersect, sub } from '../geometry/vec';
import { resolveAnchor } from './anchors';

type Side = 'bottom' | 'top' | 'left' | 'right';
const TOL = 5;

interface Pt {
  ref: AnchorRef;
  /** coordinate along the dimension axis */
  t: number;
}

function dedupe(pts: Pt[]): Pt[] {
  const s = [...pts].sort((a, b) => a.t - b.t);
  const out: Pt[] = [];
  for (const p of s) if (!out.length || Math.abs(p.t - out[out.length - 1].t) > 1) out.push(p);
  return out;
}

/**
 * Automatic dimensions: for each side of the building's bounding box, three rows outside the exterior walls —
 * openings (closest), wall segments to junctions, overall — plus the clear internal sizes of every room.
 */
export function autoDimensions(level: Level, style: DimStyle, scale: number): Annotation[] {
  const geo = wallGeometryOf(level);
  const walls = [...geo.walls.values()];
  if (!walls.length) return [];
  const B = bbox(walls.flatMap((g) => g.polygon));
  const ogs = [...openingGeoms(level).values()];
  const out: Annotation[] = [];

  const sides: Side[] = ['bottom', 'top', 'left', 'right'];
  for (const side of sides) {
    const horizontal = side === 'bottom' || side === 'top';
    const u: Vec2 = horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const extreme = side === 'bottom' ? B.minY : side === 'top' ? B.maxY : side === 'left' ? B.minX : B.maxX;
    const coordN = (p: Vec2) => (horizontal ? p.y : p.x);
    const coordU = (p: Vec2) => dot(p, u);
    // exterior faces lying on this side
    const faces: { g: WallGeom; side: 'left' | 'right'; a: Vec2; b: Vec2 }[] = [];
    for (const g of walls)
      for (const fs of ['left', 'right'] as const) {
        const a = fs === 'left' ? g.leftA : g.rightA;
        const b = fs === 'left' ? g.leftB : g.rightB;
        if (Math.abs(coordN(a) - extreme) <= TOL && Math.abs(coordN(b) - extreme) <= TOL) faces.push({ g, side: fs, a, b });
      }
    if (!faces.length) continue;
    const ends: Pt[] = [];
    for (const f of faces) {
      ends.push({ ref: { t: 'wallCorner', wallId: f.g.id, side: f.side, end: 'a' }, t: coordU(f.a) });
      ends.push({ ref: { t: 'wallCorner', wallId: f.g.id, side: f.side, end: 'b' }, t: coordU(f.b) });
    }
    ends.sort((a, b) => a.t - b.t);
    const lo = ends[0],
      hi = ends[ends.length - 1];
    // junction nodes along these walls (interior ends of the face walls)
    const nodes: Pt[] = [];
    for (const f of faces) {
      const wall = level.walls.find((w) => w.id === f.g.id);
      for (const nid of [wall?.a, wall?.b]) {
        const n = level.nodes.find((x) => x.id === nid);
        if (!n) continue;
        const t = coordU(n);
        const degree = level.walls.filter((w) => w.a === n.id || w.b === n.id).length;
        const nearEnd = t - lo.t < 400 || hi.t - t < 400;
        if (t > lo.t + TOL && t < hi.t - TOL && (degree >= 3 || !nearEnd)) nodes.push({ ref: { t: 'node', id: n.id }, t });
      }
    }
    const opens: Pt[] = [];
    for (const og of ogs) {
      if (!faces.some((f) => f.g.id === og.wall.id)) continue;
      for (const edge of ['start', 'end'] as const) {
        const p = og.P(edge === 'start' ? og.t0 : og.t1, 0);
        opens.push({ ref: { t: 'openingEdge', id: og.o.id, edge }, t: coordU(p) });
      }
    }
    const rows: Pt[][] = [];
    if (opens.length) rows.push(dedupe([lo, ...opens, hi]));
    if (nodes.length) rows.push(dedupe([lo, ...nodes, hi]));
    rows.push([lo, hi]);
    rows.forEach((row, i) => {
      const a0 = resolveAnchor(level, row[0].ref);
      if (!a0) return;
      const distOut = (10 + i * style.rowSpacing) * scale;
      let offset: number;
      if (side === 'bottom') offset = extreme - distOut - a0.y;
      else if (side === 'top') offset = extreme + distOut - a0.y;
      else if (side === 'left') offset = -(extreme - distOut - a0.x);
      else offset = -(extreme + distOut - a0.x);
      out.push({ id: newId('ann'), kind: 'dim-chain', anchors: row.map((p) => p.ref), dir: horizontal ? 'horizontal' : 'vertical', offset: Math.round(offset), auto: true });
    });
  }

  // clear room sizes
  for (const r of resolveRooms(level)) {
    if (!r.rings) continue;
    const ip = interiorPoint(r.rings);
    const rb = bbox(r.rings[0]);
    const hx = rayFace(walls, ip, { x: -1, y: 0 });
    const hx2 = rayFace(walls, ip, { x: 1, y: 0 });
    if (hx && hx2) {
      const off = -Math.min(600, (rb.maxY - rb.minY) * 0.25);
      out.push({ id: newId('ann'), kind: 'dim-linear', a: hx, b: hx2, dir: 'horizontal', offset: Math.round(off), auto: true });
    }
    const hy = rayFace(walls, ip, { x: 0, y: -1 });
    const hy2 = rayFace(walls, ip, { x: 0, y: 1 });
    if (hy && hy2) {
      const off = -Math.min(600, (rb.maxX - rb.minX) * 0.25);
      out.push({ id: newId('ann'), kind: 'dim-linear', a: hy, b: hy2, dir: 'vertical', offset: Math.round(off), auto: true });
    }
  }
  return out;
}

/** First wall face hit by a ray, as an associative wall-face anchor. */
export function rayFace(walls: WallGeom[], from: Vec2, dir: Vec2, maxLen = 50000): AnchorRef | null {
  const far = add(from, mul(dir, maxLen));
  let best: { t: number; ref: AnchorRef } | null = null;
  for (const g of walls)
    for (const side of ['left', 'right'] as const) {
      const a = side === 'left' ? g.leftA : g.rightA;
      const b = side === 'left' ? g.leftB : g.rightB;
      const hit = segmentIntersect(from, far, a, b);
      if (hit && hit.t > 1e-9 && (!best || hit.t < best.t)) best = { t: hit.t, ref: { t: 'wallFace', wallId: g.id, side, at: Math.round(dot(sub(hit.p, g.a), g.dir)) } };
    }
  return best?.ref ?? null;
}
