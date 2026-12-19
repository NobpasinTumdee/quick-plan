import type { Level, Room, Vec2 } from '../model/types';
import { wallGeometryOf } from './levelGeometry';
import { area, areaWithHoles, ensureCCW, interiorPoint, perimeter, pointInPolygon, pointInRings, type PolyWithHoles, union } from './polygon';

export interface RoomRegion {
  /** rings[0] = boundary along inner wall faces (CCW), rest = islands (freestanding walls/columns) */
  rings: PolyWithHoles;
  area: number;
}

const regionCache = new WeakMap<object, RoomRegion[]>();

/**
 * Automatic room detection: union all wall polygons (openings treated as closed); the holes of the union are
 * room boundaries measured along the inner wall faces. Islands inside a hole become holes of that room.
 */
export function detectRooms(level: Pick<Level, 'nodes' | 'walls'>): RoomRegion[] {
  const geo = wallGeometryOf(level);
  const cached = regionCache.get(geo);
  if (cached) return cached;
  const polys: PolyWithHoles[] = [...geo.walls.values()].map((w) => [w.polygon]);
  for (const f of geo.junctionFills) polys.push([f.polygon]);
  const u = union(polys);
  const regions: RoomRegion[] = [];
  for (const poly of u) {
    for (const hole of poly.slice(1)) {
      if (area(hole) < 10_000) continue; // < 0.01 m²: slivers
      const outer = ensureCCW(hole);
      const islands = u.filter((other) => other !== poly && pointInPolygon(other[0][0], outer)).map((o) => o[0]);
      const rings = [outer, ...islands];
      regions.push({ rings, area: areaWithHoles(rings) });
    }
  }
  regionCache.set(geo, regions);
  return regions;
}

export interface ResolvedRoom {
  room: Room;
  rings: PolyWithHoles | null;
  area: number;
  perimeter: number;
  center: Vec2;
}

export function resolveRoom(level: Level, room: Room): ResolvedRoom {
  let rings: PolyWithHoles | null;
  if (room.boundary.mode === 'manual') {
    rings = room.boundary.polygon.length >= 3 ? [ensureCCW(room.boundary.polygon)] : null;
  } else {
    const seed = room.boundary.seed;
    const regions = detectRooms(level);
    const hit = regions.filter((r) => pointInRings(seed, r.rings)).sort((a, b) => a.area - b.area)[0];
    rings = hit ? hit.rings : null;
  }
  const a = rings ? areaWithHoles(rings) : 0;
  return {
    room,
    rings,
    area: a,
    perimeter: rings ? perimeter(rings[0]) : 0,
    center: room.tagPosition ?? (rings ? interiorPoint(rings) : room.boundary.mode === 'auto' ? room.boundary.seed : { x: 0, y: 0 }),
  };
}

export function resolveRooms(level: Level): ResolvedRoom[] {
  return level.rooms.map((r) => resolveRoom(level, r));
}

/** Room containing a point (smallest). */
export function roomAt(level: Level, p: Vec2): ResolvedRoom | undefined {
  return resolveRooms(level)
    .filter((r) => r.rings && pointInRings(p, r.rings))
    .sort((a, b) => a.area - b.area)[0];
}
