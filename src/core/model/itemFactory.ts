import type { CatalogItemDef, Item, Level, Vec2 } from './types';
import { newId } from './ids';
import { layerId } from './defaults';
import { defaultParams } from '../../catalog';
import { snapItemToWall } from '../geometry/items';
import { itemFootprint } from '../scene/solids';
import { pointInPolygon } from '../geometry/polygon';
import { getCatalogDef, resolveItem } from '../../catalog';

const FIXTURE_CATS = new Set(['sanitary', 'bath-accessory', 'kitchen', 'appliance', 'laundry']);

export function layerCodeForCategory(cat: CatalogItemDef['category']): string {
  return FIXTURE_CATS.has(cat) ? 'A-FIXT' : 'A-FURN';
}

export function createItem(def: CatalogItemDef, p: Vec2, rotation = 0): Item {
  return {
    id: newId('itm'),
    catalogId: def.id,
    x: Math.round(p.x),
    y: Math.round(p.y),
    z: def.defaults.z ?? 0,
    rotation,
    mirrored: false,
    w: def.defaults.w,
    d: def.defaults.d,
    h: def.defaults.h,
    params: defaultParams(def),
    layerId: layerId(layerCodeForCategory(def.category)),
  };
}

/** Next free tag with the given prefix (F1, F2… / S1…) across all levels. */
export function nextItemTag(levels: Level[], prefix: string): string {
  let max = 0;
  for (const l of levels)
    for (const it of l.items) {
      const m = new RegExp(`^${prefix}(\\d+)$`).exec(it.tag ?? '');
      if (m) max = Math.max(max, Number(m[1]));
    }
  return `${prefix}${max + 1}`;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  rotation: number;
  hostId?: string;
  wallId?: string;
  wallSide?: 'left' | 'right';
  snapped: boolean;
}

/**
 * Where an item would land for cursor point `p`: snapped to a wall (back against the face) when the catalog says
 * so and a wall is within `tol`; host-mounted items sit on top of the host under the cursor.
 */
export function computePlacement(level: Level, it: Pick<Item, 'catalogId' | 'w' | 'd' | 'h' | 'z' | 'rotation' | 'id'>, def: CatalogItemDef, p: Vec2, tol: number, noSnap = false): Placement {
  const out: Placement = { x: Math.round(p.x), y: Math.round(p.y), z: it.z, rotation: it.rotation, snapped: false };
  if (def.mount === 'host') {
    for (let i = level.items.length - 1; i >= 0; i--) {
      const h = level.items[i];
      if (h.id === it.id) continue;
      const hd = getCatalogDef(h.catalogId);
      if (!hd?.canHost) continue;
      if (pointInPolygon(p, itemFootprint(h))) {
        out.z = h.z + hd.canHost.topZ(resolveItem(h, hd));
        out.hostId = h.id;
        out.rotation = h.rotation;
        return out;
      }
    }
    out.z = 0;
  }
  if (def.snapToWall && !noSnap) {
    const s = snapItemToWall(level, p, it.w, it.d, tol, it.rotation);
    if (s) {
      out.x = s.x;
      out.y = s.y;
      out.rotation = s.rotation;
      out.wallId = s.wallId;
      out.wallSide = s.side;
      out.snapped = true;
    }
  }
  return out;
}
