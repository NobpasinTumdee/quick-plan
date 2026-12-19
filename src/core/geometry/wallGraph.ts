import type { Id, Level, Opening, Vec2, Wall, WallNode } from '../model/types';
import { newId } from '../model/ids';
import { cross, dist, dot, norm, projectOnSegment, segmentIntersect, sub } from './vec';

/** The part of a level the wall graph operates on (works on immer drafts as well as plain objects). */
export type WallGraph = Pick<Level, 'nodes' | 'walls' | 'openings'>;

export const NODE_TOL = 1; // mm: nodes closer than this are the same node

export type WallProps = Omit<Wall, 'id' | 'a' | 'b'>;

export function nodeById(g: WallGraph, id: Id): WallNode | undefined {
  return g.nodes.find((n) => n.id === id);
}

export function wallEnds(g: WallGraph, w: Wall): [Vec2, Vec2] | null {
  const a = nodeById(g, w.a);
  const b = nodeById(g, w.b);
  return a && b ? [a, b] : null;
}

export function wallLength(g: WallGraph, w: Wall): number {
  const e = wallEnds(g, w);
  return e ? dist(e[0], e[1]) : 0;
}

export function findNodeAt(g: WallGraph, p: Vec2, tol = NODE_TOL): WallNode | undefined {
  let best: WallNode | undefined;
  let bd = tol;
  for (const n of g.nodes) {
    const d = dist(n, p);
    if (d <= bd) {
      bd = d;
      best = n;
    }
  }
  return best;
}

export function wallsAtNode(g: WallGraph, nodeId: Id): Wall[] {
  return g.walls.filter((w) => w.a === nodeId || w.b === nodeId);
}

/** Split a wall at point p (projected onto it). Returns the new node id. Openings are reassigned by offset. */
export function splitWall(g: WallGraph, wallId: Id, p: Vec2): Id | null {
  const w = g.walls.find((x) => x.id === wallId);
  if (!w) return null;
  const e = wallEnds(g, w);
  if (!e) return null;
  const [a, b] = e;
  const pr = projectOnSegment(p, a, b);
  const L = dist(a, b);
  const s = pr.t * L;
  if (s < NODE_TOL || L - s < NODE_TOL) return pr.t < 0.5 ? w.a : w.b;
  const node: WallNode = { id: newId('n'), x: Math.round(pr.point.x), y: Math.round(pr.point.y) };
  g.nodes.push(node);
  const second: Wall = { ...structuredCloneWall(w), id: newId('w'), a: node.id, b: w.b };
  w.b = node.id;
  g.walls.push(second);
  for (const o of g.openings) {
    if (o.wallId !== w.id) continue;
    if (o.offset > s) {
      o.wallId = second.id;
      o.offset = o.offset - s;
    }
  }
  return node.id;
}

function structuredCloneWall(w: Wall): Wall {
  return {
    ...w,
    finishLeft: { ...w.finishLeft },
    finishRight: { ...w.finishRight },
  };
}

/** Find the wall whose centreline passes within tol of p (excluding the ends). */
export function findWallAt(g: WallGraph, p: Vec2, tol: number, excludeIds: Id[] = []): { wall: Wall; t: number } | null {
  let best: { wall: Wall; t: number; d: number } | null = null;
  for (const w of g.walls) {
    if (excludeIds.includes(w.id)) continue;
    const e = wallEnds(g, w);
    if (!e) continue;
    const pr = projectOnSegment(p, e[0], e[1]);
    if (pr.dist <= tol && (!best || pr.dist < best.d)) best = { wall: w, t: pr.t, d: pr.dist };
  }
  return best ? { wall: best.wall, t: best.t } : null;
}

/** Get an existing node at p, or split a wall passing through p, or create a free node. */
export function getOrCreateNode(g: WallGraph, p: Vec2, tol = NODE_TOL): Id {
  const existing = findNodeAt(g, p, tol);
  if (existing) return existing.id;
  const onWall = findWallAt(g, p, tol);
  if (onWall) {
    const id = splitWall(g, onWall.wall.id, p);
    if (id) return id;
  }
  const node: WallNode = { id: newId('n'), x: Math.round(p.x), y: Math.round(p.y) };
  g.nodes.push(node);
  return node.id;
}

function wallBetween(g: WallGraph, a: Id, b: Id): Wall | undefined {
  return g.walls.find((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a));
}

export interface AddWallOptions {
  /** split walls that the new wall crosses (X-junctions) */
  splitCross?: boolean;
  tol?: number;
}

/**
 * Add a straight wall from p to q. Endpoints connect to existing nodes, split walls they land on (T-junctions),
 * crossings split both walls (X-junctions), and portions that overlap an existing collinear wall are not duplicated.
 * Returns ids of the walls created (and of reused walls covering the segment).
 */
export function addWall(g: WallGraph, p: Vec2, q: Vec2, props: WallProps, opts: AddWallOptions = {}): Id[] {
  const tol = opts.tol ?? NODE_TOL;
  if (dist(p, q) < tol * 2) return [];
  const dir = norm(sub(q, p));
  const L = dist(p, q);

  // Collect split parameters along p→q: endpoints, existing nodes on the segment, crossings.
  const params: number[] = [0, L];
  for (const n of g.nodes) {
    const pr = projectOnSegment(n, p, q);
    if (pr.dist <= tol && pr.t > 0 && pr.t < 1) params.push(pr.t * L);
  }
  if (opts.splitCross !== false) {
    for (const w of [...g.walls]) {
      const e = wallEnds(g, w);
      if (!e) continue;
      const hit = segmentIntersect(p, q, e[0], e[1]);
      if (!hit) continue;
      const along = hit.t * L;
      if (along > tol && along < L - tol) params.push(along);
    }
  }
  // Ends of collinear overlapping walls also split the new segment
  for (const w of g.walls) {
    const e = wallEnds(g, w);
    if (!e) continue;
    for (const end of e) {
      const pr = projectOnSegment(end, p, q);
      if (pr.dist <= tol && pr.t > 0 && pr.t < 1) params.push(pr.t * L);
    }
  }
  params.sort((x, y) => x - y);
  const uniq: number[] = [];
  for (const s of params) if (!uniq.length || s - uniq[uniq.length - 1] > tol) uniq.push(s);
  if (uniq[uniq.length - 1] < L - tol) uniq.push(L);
  else uniq[uniq.length - 1] = L;

  const pointAt = (s: number): Vec2 => ({ x: p.x + dir.x * s, y: p.y + dir.y * s });
  const nodeIds = uniq.map((s) => getOrCreateNode(g, pointAt(s), tol));
  const result: Id[] = [];
  for (let i = 0; i < nodeIds.length - 1; i++) {
    const a = nodeIds[i];
    const b = nodeIds[i + 1];
    if (a === b) continue;
    const existing = wallBetween(g, a, b);
    if (existing) {
      result.push(existing.id);
      continue;
    }
    // skip if the midpoint lies inside an existing collinear wall (overlap)
    const na = nodeById(g, a)!;
    const nb = nodeById(g, b)!;
    const m = { x: (na.x + nb.x) / 2, y: (na.y + nb.y) / 2 };
    const overlap = g.walls.find((w) => {
      const e = wallEnds(g, w);
      if (!e) return false;
      const pr = projectOnSegment(m, e[0], e[1]);
      if (pr.dist > tol || pr.t <= 0 || pr.t >= 1) return false;
      const wd = norm(sub(e[1], e[0]));
      return Math.abs(cross(wd, dir)) < 1e-3;
    });
    if (overlap) {
      result.push(overlap.id);
      continue;
    }
    const w: Wall = { ...props, finishLeft: { ...props.finishLeft }, finishRight: { ...props.finishRight }, id: newId('w'), a, b };
    g.walls.push(w);
    result.push(w.id);
  }
  return result;
}

/** Remove nodes not used by any wall. */
export function removeOrphanNodes(g: WallGraph): void {
  const used = new Set<Id>();
  for (const w of g.walls) {
    used.add(w.a);
    used.add(w.b);
  }
  for (let i = g.nodes.length - 1; i >= 0; i--) if (!used.has(g.nodes[i].id)) g.nodes.splice(i, 1);
}

/**
 * If a node joins exactly two collinear walls with identical properties, merge them back into one wall
 * (heals T-splits after the branch wall is deleted).
 */
export function healNode(g: WallGraph, nodeId: Id): void {
  const ws = wallsAtNode(g, nodeId);
  if (ws.length !== 2) return;
  const [w1, w2] = ws;
  if (w1.thickness !== w2.thickness || w1.presetId !== w2.presetId || w1.kind !== w2.kind || w1.height !== w2.height)
    return;
  const o1 = w1.a === nodeId ? w1.b : w1.a;
  const o2 = w2.a === nodeId ? w2.b : w2.a;
  const n = nodeById(g, nodeId);
  const p1 = nodeById(g, o1);
  const p2 = nodeById(g, o2);
  if (!n || !p1 || !p2 || o1 === o2) return;
  const d1 = norm(sub(n, p1));
  const d2 = norm(sub(p2, n));
  if (Math.abs(cross(d1, d2)) > 1e-4 || dot(d1, d2) < 0) return;
  // keep w1's orientation if it ends at the node, else flip logic
  const len1 = dist(p1, n);
  // new wall from o1 to o2, oriented like w1 (if w1 is o1→node)
  const w1Forward = w1.b === nodeId;
  const w2Forward = w2.a === nodeId;
  if (w1Forward !== w2Forward) return; // finishes would swap sides; keep split
  // Reassign openings of w2 to w1 with offsets measured from o1
  for (const o of g.openings) {
    if (o.wallId === w2.id) {
      o.wallId = w1.id;
      o.offset = w1Forward ? len1 + o.offset : o.offset;
    } else if (o.wallId === w1.id && !w1Forward) {
      o.offset = dist(p2, n) + o.offset;
    }
  }
  if (w1Forward) w1.b = o2;
  else w1.a = o2;
  g.walls.splice(g.walls.indexOf(w2), 1);
  const idx = g.nodes.findIndex((x) => x.id === nodeId);
  if (idx >= 0) g.nodes.splice(idx, 1);
}

export function deleteWalls(g: WallGraph, ids: Id[]): void {
  const set = new Set(ids);
  const touched = new Set<Id>();
  for (let i = g.walls.length - 1; i >= 0; i--) {
    const w = g.walls[i];
    if (set.has(w.id)) {
      touched.add(w.a);
      touched.add(w.b);
      g.walls.splice(i, 1);
    }
  }
  for (let i = g.openings.length - 1; i >= 0; i--) if (set.has(g.openings[i].wallId)) g.openings.splice(i, 1);
  removeOrphanNodes(g);
  for (const n of touched) healNode(g, n);
}

export function moveNode(g: WallGraph, nodeId: Id, p: Vec2): void {
  const n = nodeById(g, nodeId);
  if (!n) return;
  n.x = Math.round(p.x);
  n.y = Math.round(p.y);
}

/** Merge nodes that coincide (after a drag), removing zero-length and duplicate walls. */
export function mergeCoincidentNodes(g: WallGraph, tol = NODE_TOL): void {
  for (let i = 0; i < g.nodes.length; i++) {
    for (let j = g.nodes.length - 1; j > i; j--) {
      const a = g.nodes[i];
      const b = g.nodes[j];
      if (dist(a, b) > tol) continue;
      for (const w of g.walls) {
        if (w.a === b.id) w.a = a.id;
        if (w.b === b.id) w.b = a.id;
      }
      g.nodes.splice(j, 1);
    }
  }
  // remove zero-length walls and duplicates
  const seen = new Set<string>();
  for (let i = g.walls.length - 1; i >= 0; i--) {
    const w = g.walls[i];
    const k = w.a < w.b ? `${w.a}|${w.b}` : `${w.b}|${w.a}`;
    if (w.a === w.b || seen.has(k)) {
      const removed = g.walls.splice(i, 1)[0];
      for (let j = g.openings.length - 1; j >= 0; j--) if (g.openings[j].wallId === removed.id) g.openings.splice(j, 1);
    } else seen.add(k);
  }
  removeOrphanNodes(g);
}

/** If a dragged node lands on another wall's centreline, split that wall so the node joins it (T-junction). */
export function connectNodeToWalls(g: WallGraph, nodeId: Id, tol = NODE_TOL): void {
  const n = nodeById(g, nodeId);
  if (!n) return;
  const other = findNodeAt({ ...g, nodes: g.nodes.filter((x) => x.id !== nodeId) }, n, tol);
  if (other) {
    mergeCoincidentNodes(g, tol);
    return;
  }
  const own = wallsAtNode(g, nodeId).map((w) => w.id);
  const hit = findWallAt(g, n, tol, own);
  if (!hit) return;
  const e = wallEnds(g, hit.wall);
  if (!e) return;
  if (dist(e[0], n) <= tol || dist(e[1], n) <= tol) return;
  // split the host wall at the node position, reusing the dragged node
  const L = dist(e[0], e[1]);
  const s = hit.t * L;
  const w = hit.wall;
  const second: Wall = { ...structuredCloneWall(w), id: newId('w'), a: nodeId, b: w.b };
  w.b = nodeId;
  g.walls.push(second);
  for (const o of g.openings) if (o.wallId === w.id && o.offset > s) {
    o.wallId = second.id;
    o.offset -= s;
  }
}

/** Openings of a wall sorted by offset. */
export function wallOpenings(openings: Opening[], wallId: Id): Opening[] {
  return openings.filter((o) => o.wallId === wallId).sort((a, b) => a.offset - b.offset);
}

/** Translate whole walls (both nodes); used for the wall middle-handle drag. */
export function translateWalls(g: WallGraph, wallIds: Id[], delta: Vec2): void {
  const nodeIds = new Set<Id>();
  for (const w of g.walls) if (wallIds.includes(w.id)) {
    nodeIds.add(w.a);
    nodeIds.add(w.b);
  }
  for (const n of g.nodes) if (nodeIds.has(n.id)) {
    n.x = Math.round(n.x + delta.x);
    n.y = Math.round(n.y + delta.y);
  }
}
