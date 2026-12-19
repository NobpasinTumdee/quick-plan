import type { Id, Vec2, Wall, WallNode } from '../model/types';
import { add, angleOf, cross, dist, dot, len, lineIntersect, mul, norm, perp, sub } from './vec';
import type { Poly } from './polygon';

/** Resolved geometry of one wall. "left/right" are relative to the direction a→b. */
export interface WallGeom {
  id: Id;
  a: Vec2;
  b: Vec2;
  length: number;
  /** unit direction a→b */
  dir: Vec2;
  /** unit left normal */
  n: Vec2;
  half: number;
  /** corner points */
  leftA: Vec2;
  leftB: Vec2;
  rightA: Vec2;
  rightB: Vec2;
  /** closed outline for hit-testing and poché */
  polygon: Poly;
}

export interface WallGeometry {
  walls: Map<Id, WallGeom>;
  /** extra fill polygons at nodes (bevels for very acute outer corners) */
  junctionFills: { nodeId: Id; polygon: Poly; wallIds: Id[] }[];
}

/** Miter length limit, as a multiple of the larger half thickness, for outer (reflex) corners. */
export const MITER_LIMIT = 3;

interface End {
  wall: Wall;
  atA: boolean;
  dir: Vec2;
  h: number;
  angle: number;
  length: number;
}

/**
 * Compute mitred wall outlines from the wall graph.
 * At each node incident walls are sorted by angle; the left face of each wall meets the right face of the next
 * wall (CCW) at a corner. Collinear walls get butt joins (step when thicknesses differ); very acute outer corners
 * fall back to a bevel; inner corners that would land beyond a short wall's far end fall back to a butt.
 */
export function computeWallGeometry(nodes: WallNode[], walls: Wall[]): WallGeometry {
  const nodeMap = new Map<Id, WallNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const ends = new Map<Id, End[]>();
  const base = new Map<Id, { a: Vec2; b: Vec2; dir: Vec2; n: Vec2; length: number; half: number }>();

  for (const w of walls) {
    const na = nodeMap.get(w.a);
    const nb = nodeMap.get(w.b);
    if (!na || !nb || w.a === w.b) continue;
    const a = { x: na.x, y: na.y };
    const b = { x: nb.x, y: nb.y };
    const length = dist(a, b);
    if (length < 1e-6) continue;
    const dir = norm(sub(b, a));
    const half = Math.max(1, w.thickness) / 2;
    base.set(w.id, { a, b, dir, n: perp(dir), length, half });
    const push = (nodeId: Id, e: End) => {
      const arr = ends.get(nodeId);
      if (arr) arr.push(e);
      else ends.set(nodeId, [e]);
    };
    push(w.a, { wall: w, atA: true, dir, h: half, angle: angleOf(dir), length });
    const back = mul(dir, -1);
    push(w.b, { wall: w, atA: false, dir: back, h: half, angle: angleOf(back), length });
  }

  // corner storage: key = wallId|A|L etc. (wall-relative side)
  const corner = new Map<string, Vec2>();
  const degree = new Map<Id, number>();
  const junctionFills: WallGeometry['junctionFills'] = [];
  const key = (wallId: Id, end: 'A' | 'B', side: 'L' | 'R') => `${wallId}|${end}|${side}`;

  /** Store a corner given the end and which side of the outgoing direction it lies on. */
  const setOut = (e: End, outSide: 'L' | 'R', p: Vec2) => {
    // At node a the outgoing direction equals the wall direction; at node b it is reversed (sides swap).
    const end = e.atA ? 'A' : 'B';
    const side = e.atA ? outSide : outSide === 'L' ? 'R' : 'L';
    corner.set(key(e.wall.id, end, side), p);
  };

  for (const [nodeId, list] of ends) {
    const node = nodeMap.get(nodeId)!;
    const c = { x: node.x, y: node.y };
    degree.set(nodeId, list.length);
    list.sort((p, q) => p.angle - q.angle);
    const butt = (e: End, side: 'L' | 'R') => add(c, mul(perp(e.dir), side === 'L' ? e.h : -e.h));

    if (list.length === 1) {
      const e = list[0];
      setOut(e, 'L', butt(e, 'L'));
      setOut(e, 'R', butt(e, 'R'));
      continue;
    }
    for (let i = 0; i < list.length; i++) {
      const ei = list[i];
      const ej = list[(i + 1) % list.length];
      let gap = ej.angle - ei.angle;
      if (gap <= 0) gap += 360;
      const pi = butt(ei, 'L');
      const pj = butt(ej, 'R');
      const parallel = Math.abs(cross(ei.dir, ej.dir)) < 1e-6;
      if (parallel) {
        setOut(ei, 'L', pi);
        setOut(ej, 'R', pj);
        continue;
      }
      const P = lineIntersect(pi, ei.dir, pj, ej.dir);
      if (!P) {
        setOut(ei, 'L', pi);
        setOut(ej, 'R', pj);
        continue;
      }
      if (gap > 180) {
        // outer (reflex) side: miter tip behind the node
        const miter = len(sub(P, c));
        if (miter > MITER_LIMIT * Math.max(ei.h, ej.h)) {
          setOut(ei, 'L', pi);
          setOut(ej, 'R', pj);
          junctionFills.push({ nodeId, polygon: [c, pj, pi], wallIds: [ei.wall.id, ej.wall.id] });
        } else {
          setOut(ei, 'L', P);
          setOut(ej, 'R', P);
        }
      } else {
        // inner side: faces meet in front of the node; fall back to butt if beyond a wall's length
        const ti = dot(sub(P, c), ei.dir);
        const tj = dot(sub(P, c), ej.dir);
        if (ti > ei.length - 1 || tj > ej.length - 1) {
          setOut(ei, 'L', pi);
          setOut(ej, 'R', pj);
        } else {
          setOut(ei, 'L', P);
          setOut(ej, 'R', P);
        }
      }
    }
  }

  const out = new Map<Id, WallGeom>();
  for (const w of walls) {
    const g = base.get(w.id);
    if (!g) continue;
    const leftA = corner.get(key(w.id, 'A', 'L')) ?? add(g.a, mul(g.n, g.half));
    const rightA = corner.get(key(w.id, 'A', 'R')) ?? add(g.a, mul(g.n, -g.half));
    const leftB = corner.get(key(w.id, 'B', 'L')) ?? add(g.b, mul(g.n, g.half));
    const rightB = corner.get(key(w.id, 'B', 'R')) ?? add(g.b, mul(g.n, -g.half));
    const polygon: Poly = [rightA, rightB];
    if ((degree.get(w.b) ?? 1) >= 2) polygon.push(g.b);
    polygon.push(leftB, leftA);
    if ((degree.get(w.a) ?? 1) >= 2) polygon.push(g.a);
    out.set(w.id, { id: w.id, a: g.a, b: g.b, length: g.length, dir: g.dir, n: g.n, half: g.half, leftA, leftB, rightA, rightB, polygon });
  }
  return { walls: out, junctionFills };
}

/** Point on a wall's face at a distance `t` (mm) along the centreline from node a. */
export function facePoint(g: WallGeom, side: 'left' | 'right', t: number): Vec2 {
  const s = side === 'left' ? 1 : -1;
  return add(add(g.a, mul(g.dir, t)), mul(g.n, s * g.half));
}

/** Parameter (mm along centreline from a) of the face segment endpoints (corners may be mitred). */
export function faceRange(g: WallGeom, side: 'left' | 'right'): [number, number] {
  const p0 = side === 'left' ? g.leftA : g.rightA;
  const p1 = side === 'left' ? g.leftB : g.rightB;
  return [dot(sub(p0, g.a), g.dir), dot(sub(p1, g.a), g.dir)];
}
