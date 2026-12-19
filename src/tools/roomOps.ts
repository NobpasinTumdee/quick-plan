import type { Vec2 } from '../core/model/types';
import type { WallProps } from '../core/geometry/wallGraph';
import { addWall, mergeCoincidentNodes } from '../core/geometry/wallGraph';
import { wallGeometryOf } from '../core/geometry/levelGeometry';
import { apply } from '../state/docStore';
import { activeLevel } from '../state/commands';
import { createRoom } from '../core/model/factory';
import { sharedWallOffset } from './RoomTool';
import { t } from '../i18n';
import { pointInRings } from '../core/geometry/polygon';
import { detectRooms } from '../core/geometry/rooms';

/** Create 4 walls around a clear rectangle (reusing existing walls whose faces lie on its sides) + a Room. */
export function createRoomFromRect(a: Vec2, b: Vec2, props: WallProps, name?: string): void {
  const x0 = Math.min(a.x, b.x),
    x1 = Math.max(a.x, b.x),
    y0 = Math.min(a.y, b.y),
    y1 = Math.max(a.y, b.y);
  apply('room', (d) => {
    const lvl = activeLevel(d);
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
    for (let i = 0; i < 4; i++) addWall(lvl, c[i], c[(i + 1) % 4], props, { splitCross: d.settings.splitOnCross });
    mergeCoincidentNodes(lvl);
    const seed = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    // only one room record per detected region
    const regions = detectRooms(lvl);
    const region = regions.find((r) => pointInRings(seed, r.rings));
    const exists = region && lvl.rooms.some((r) => r.boundary.mode === 'auto' && pointInRings(r.boundary.seed, region.rings));
    if (!exists) {
      const n = lvl.rooms.length + 1;
      lvl.rooms.push(createRoom(seed, name ?? `${t('room.defaultName')} ${n}`, 'bedroom', lvl.defaultCeilingHeight));
    }
  });
}
