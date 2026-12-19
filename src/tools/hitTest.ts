import type { Id, Level, Project, Vec2 } from '../core/model/types';
import { wallGeometryOf } from '../core/geometry/levelGeometry';
import { pointInPolygon, pointInRings, distToPolygonEdge, type Poly } from '../core/geometry/polygon';
import { resolveRooms } from '../core/geometry/rooms';

/** A pickable shape in plan, in model coordinates. Ordered top-most first by `hitTest`. */
export interface Pickable {
  id: Id;
  /** priority: higher wins */
  z: number;
  /** outline used for box selection and highlight */
  outline: Poly;
  /** precise hit test */
  hit: (p: Vec2, tol: number) => boolean;
  layerCode?: string;
}

type Provider = (project: Project, level: Level) => Pickable[];
const providers: Provider[] = [];

/** Each phase registers providers for its entity types (openings, items, MEP, annotations…). */
export function registerPickables(p: Provider): void {
  providers.push(p);
}

registerPickables((_project, level) => {
  const geo = wallGeometryOf(level);
  const out: Pickable[] = [];
  for (const w of level.walls) {
    const g = geo.walls.get(w.id);
    if (!g) continue;
    out.push({
      id: w.id,
      z: 10,
      outline: g.polygon,
      hit: (p, tol) => pointInPolygon(p, g.polygon) || distToPolygonEdge(p, g.polygon) <= tol,
      layerCode: 'A-WALL',
    });
  }
  return out;
});

registerPickables((_project, level) =>
  resolveRooms(level)
    .filter((r) => r.rings)
    .map((r) => ({
      id: r.room.id,
      z: 0,
      outline: r.rings![0],
      hit: (p: Vec2) => pointInRings(p, r.rings!),
    })),
);

export function allPickables(project: Project, level: Level, hiddenLayers: Set<string>, lockedLayers: Set<string>): Pickable[] {
  const all: Pickable[] = [];
  for (const prov of providers) all.push(...prov(project, level));
  return all.filter((p) => !p.layerCode || (!hiddenLayers.has(p.layerCode) && !lockedLayers.has(p.layerCode)));
}

export function hitTest(pickables: Pickable[], p: Vec2, tol: number): Pickable | null {
  let best: Pickable | null = null;
  for (const k of pickables) if (k.hit(p, tol) && (!best || k.z > best.z)) best = k;
  return best;
}

/** Window (fully inside) or crossing (touching) box selection. */
export function boxSelect(pickables: Pickable[], a: Vec2, b: Vec2, crossing: boolean): Id[] {
  const minX = Math.min(a.x, b.x),
    maxX = Math.max(a.x, b.x),
    minY = Math.min(a.y, b.y),
    maxY = Math.max(a.y, b.y);
  const inside = (q: Vec2) => q.x >= minX && q.x <= maxX && q.y >= minY && q.y <= maxY;
  const box: Poly = [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
  const out: Id[] = [];
  for (const k of pickables) {
    if (k.z === 0) continue; // rooms are not box-selected
    if (k.outline.every(inside)) out.push(k.id);
    else if (crossing && (k.outline.some(inside) || box.some((q) => pointInPolygon(q, k.outline)) || edgesCross(k.outline, box)))
      out.push(k.id);
  }
  return out;
}

function edgesCross(a: Poly, b: Poly): boolean {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      const p = a[i], p2 = a[(i + 1) % a.length], q = b[j], q2 = b[(j + 1) % b.length];
      const d = (p2.x - p.x) * (q2.y - q.y) - (p2.y - p.y) * (q2.x - q.x);
      if (Math.abs(d) < 1e-12) continue;
      const t = ((q.x - p.x) * (q2.y - q.y) - (q.y - p.y) * (q2.x - q.x)) / d;
      const u = ((q.x - p.x) * (p2.y - p.y) - (q.y - p.y) * (p2.x - p.x)) / d;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
    }
  return false;
}
