import type { Level, MepKind, MepPoint, Vec2 } from '../../core/model/types';
import { wallGeometryOf } from '../../core/geometry/levelGeometry';
import { isWallKind, rotationFacing } from '../../core/mep/symbols';

export interface MepPlacement {
  x: number;
  y: number;
  rotation: number;
  wallMount?: MepPoint['wallMount'];
}

/** Wall-mounted kinds sit on the nearest wall face within `reach`; others stay where they are. */
export function placeMep(level: Level, kind: MepKind, p: Vec2, reach = 400, noSnap = false): MepPlacement | null {
  if (!isWallKind(kind) || noSnap) return { x: Math.round(p.x), y: Math.round(p.y), rotation: 0 };
  let best: { d: number; pl: MepPlacement } | null = null;
  for (const g of wallGeometryOf(level).walls.values()) {
    const rx = p.x - g.a.x,
      ry = p.y - g.a.y;
    const t = rx * g.dir.x + ry * g.dir.y;
    if (t < 0 || t > g.length) continue;
    const v = rx * g.n.x + ry * g.n.y;
    const d = Math.abs(Math.abs(v) - g.half);
    if (Math.abs(v) > g.half + reach) continue;
    if (best && best.d <= d) continue;
    const side: 1 | -1 = v >= 0 ? 1 : -1;
    best = {
      d,
      pl: {
        x: Math.round(g.a.x + g.dir.x * t + g.n.x * g.half * side),
        y: Math.round(g.a.y + g.dir.y * t + g.n.y * g.half * side),
        rotation: rotationFacing(g.dir, side),
        wallMount: { wallId: g.id, side: side > 0 ? 'left' : 'right' },
      },
    };
  }
  return best?.pl ?? null;
}
