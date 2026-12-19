import type { Level, Room, RoomType, Vec2 } from './types';
import type { WallProps } from '../geometry/wallGraph';
import { addWall, mergeCoincidentNodes } from '../geometry/wallGraph';
import { wallGeometryOf } from '../geometry/levelGeometry';
import type { WallGeom } from '../geometry/wallJoins';
import { createRoom } from './factory';
import { pointInRings } from '../geometry/polygon';
import { detectRooms } from '../geometry/rooms';
import { cross, dot, sub } from '../geometry/vec';

/** Half thickness of an existing wall whose face lies on the side p0→p1 (outward normal given), else null. */
export function sharedWallOffset(walls: WallGeom[], p0: Vec2, p1: Vec2, outward: Vec2): number | null {
  const dir = sub(p1, p0);
  const L = Math.hypot(dir.x, dir.y);
  const u = { x: dir.x / L, y: dir.y / L };
  for (const w of walls) {
    if (Math.abs(cross(w.dir, u)) > 1e-3) continue;
    const s = dot(sub(w.a, p0), outward);
    if (Math.abs(s - w.half) > 2) continue;
    const ta = dot(sub(w.a, p0), u);
    const tb = dot(sub(w.b, p0), u);
    const lo = Math.max(Math.min(ta, tb), 0);
    const hi = Math.min(Math.max(ta, tb), L);
    if (hi - lo > L * 0.5 || hi - lo > 300) return w.half;
  }
  return null;
}

/**
 * Walls around a clear rectangle (x0,y0)–(x1,y1), reusing existing walls whose faces already lie on a side, and a
 * Room record for the region (unless one exists). Returns the room (new or existing).
 */
export function addRectRoom(
  lvl: Level,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  props: WallProps,
  name: string,
  type: RoomType = 'bedroom',
  splitCross = true,
): Room | undefined {
  const walls = [...wallGeometryOf(lvl).walls.values()];
  const h = props.thickness / 2;
  const off = (p0: Vec2, p1: Vec2, out: Vec2) => sharedWallOffset(walls, p0, p1, out) ?? h;
  const ob = off({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: 0, y: -1 });
  const or = off({ x: x1, y: y0 }, { x: x1, y: y1 }, { x: 1, y: 0 });
  const ot = off({ x: x1, y: y1 }, { x: x0, y: y1 }, { x: 0, y: 1 });
  const ol = off({ x: x0, y: y1 }, { x: x0, y: y0 }, { x: -1, y: 0 });
  const c = [
    { x: x0 - ol, y: y0 - ob },
    { x: x1 + or, y: y0 - ob },
    { x: x1 + or, y: y1 + ot },
    { x: x0 - ol, y: y1 + ot },
  ].map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  for (let i = 0; i < 4; i++) addWall(lvl, c[i], c[(i + 1) % 4], props, { splitCross });
  mergeCoincidentNodes(lvl);
  // geometry caches are keyed by array identity: hand out fresh arrays after in-place edits
  lvl.walls = [...lvl.walls];
  lvl.nodes = [...lvl.nodes];
  const seed = { x: Math.round((x0 + x1) / 2), y: Math.round((y0 + y1) / 2) };
  const region = detectRooms(lvl).find((r) => pointInRings(seed, r.rings));
  const existing = region ? lvl.rooms.find((r) => r.boundary.mode === 'auto' && pointInRings(r.boundary.seed, region.rings)) : undefined;
  if (existing) return existing;
  const room = createRoom(seed, name, type, lvl.defaultCeilingHeight);
  lvl.rooms.push(room);
  return room;
}
