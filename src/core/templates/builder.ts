import type { Item, Level, Opening, OpeningType, Project, RoomType, Vec2 } from '../model/types';
import type { WallProps } from '../geometry/wallGraph';
import { addRectRoom } from '../model/roomBuilder';
import { layerId } from '../model/defaults';
import { createOpening, nearestWallFor, nextTag } from '../geometry/openings';
import { createItem, nextItemTag } from '../model/itemFactory';
import { getCatalogDef, resolveItem } from '../../catalog';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { dot, sub } from '../geometry/vec';
import { bbox } from '../geometry/polygon';

export type Lang = 'th' | 'en';

export function wallProps(project: Project, presetId: string): WallProps {
  const preset = project.settings.wallPresets.find((p) => p.id === presetId) ?? project.settings.wallPresets[0];
  return {
    thickness: preset.thickness,
    height: 'level',
    baseOffset: 0,
    kind: preset.kind,
    presetId: preset.id,
    finishLeft: { materialId: 'mat-paint-white' },
    finishRight: { materialId: 'mat-paint-white' },
    layerId: layerId('A-WALL'),
  };
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const rect = (x0: number, y0: number, w: number, d: number): Rect => ({ x0, y0, x1: x0 + w, y1: y0 + d });

export function room(level: Level, r: Rect, props: WallProps, name: string, type: RoomType) {
  return addRectRoom(level, r.x0, r.y0, r.x1, r.y1, props, name, type);
}

/**
 * Make the walls on the outer boundary of the plan exterior walls of thickness `t`, keeping their inner faces where
 * they are (nodes move outward), so the clear room sizes do not change.
 */
export function thickenOuterWalls(level: Level, project: Project, presetId: string): void {
  const preset = project.settings.wallPresets.find((p) => p.id === presetId)!;
  const geo = wallGeometryOf(level);
  const all = [...geo.walls.values()];
  const B = bbox(all.flatMap((g) => g.polygon));
  const tol = 2;
  const shift = new Map<string, { x: number; y: number }>();
  for (const g of all) {
    const w = level.walls.find((x) => x.id === g.id)!;
    const dt = (preset.thickness - w.thickness) / 2;
    let out: Vec2 | null = null;
    for (const side of ['left', 'right'] as const) {
      const a = side === 'left' ? g.leftA : g.rightA;
      const b = side === 'left' ? g.leftB : g.rightB;
      if (Math.abs(a.y - B.minY) < tol && Math.abs(b.y - B.minY) < tol) out = { x: 0, y: -1 };
      else if (Math.abs(a.y - B.maxY) < tol && Math.abs(b.y - B.maxY) < tol) out = { x: 0, y: 1 };
      else if (Math.abs(a.x - B.minX) < tol && Math.abs(b.x - B.minX) < tol) out = { x: -1, y: 0 };
      else if (Math.abs(a.x - B.maxX) < tol && Math.abs(b.x - B.maxX) < tol) out = { x: 1, y: 0 };
      if (out) break;
    }
    if (!out) continue;
    w.thickness = preset.thickness;
    w.kind = 'exterior';
    w.presetId = preset.id;
    for (const nid of [w.a, w.b]) {
      const s = shift.get(nid) ?? { x: 0, y: 0 };
      if (out.x) s.x = out.x * dt;
      if (out.y) s.y = out.y * dt;
      shift.set(nid, s);
    }
  }
  for (const n of level.nodes) {
    const s = shift.get(n.id);
    if (s) {
      n.x = Math.round(n.x + s.x);
      n.y = Math.round(n.y + s.y);
    }
  }
  level.nodes = [...level.nodes];
  level.walls = [...level.walls];
}

/** Put an opening on the wall at point p (a point on the wall centreline); `into` is a point in the room it opens into. */
export function opening(level: Level, category: Opening['category'], type: OpeningType, p: Vec2, into: Vec2, over: Partial<Opening> = {}): Opening {
  const hit = nearestWallFor(level, p, 50);
  if (!hit) throw new Error('template: no wall at ' + JSON.stringify(p));
  const side = dot(sub(into, hit.wall.a), hit.wall.n) >= 0 ? 'left' : 'right';
  const prefix = category === 'door' ? 'D' : category === 'window' ? 'W' : 'O';
  const o = createOpening(category, type, hit.wall.id, hit.offset, { tag: nextTag(level, prefix), opensTo: side, ...over });
  level.openings.push(o);
  return o;
}

export type WallSide = 'top' | 'bottom' | 'left' | 'right';
const ROT: Record<WallSide, number> = { bottom: 0, top: 180, left: 270, right: 90 };

/**
 * Place a catalog item with its back against one side of a clear room rectangle.
 * `along` = centre coordinate along that wall (x for top/bottom, y for left/right).
 */
export function against(level: Level, catalogId: string, r: Rect, side: WallSide, along: number, over: Partial<Item> = {}, gap = 0): Item {
  const def = getCatalogDef(catalogId);
  if (!def) throw new Error('template: unknown item ' + catalogId);
  const it = createItem(def, { x: 0, y: 0 }, ROT[side]);
  Object.assign(it, over);
  if (over.params && def.onParamChange) {
    for (const k of Object.keys(over.params)) {
      const ch = def.onParamChange(resolveItem(it, def), k);
      if (ch) Object.assign(it, ch, over.w ? { w: over.w } : {}, over.d ? { d: over.d } : {});
    }
  }
  const d = it.d;
  if (side === 'bottom') Object.assign(it, { x: along, y: r.y0 + d / 2 + gap });
  if (side === 'top') Object.assign(it, { x: along, y: r.y1 - d / 2 - gap });
  if (side === 'left') Object.assign(it, { x: r.x0 + d / 2 + gap, y: along });
  if (side === 'right') Object.assign(it, { x: r.x1 - d / 2 - gap, y: along });
  it.x = Math.round(it.x);
  it.y = Math.round(it.y);
  level.items.push(it);
  return it;
}

/** Free-standing item at (x, y). */
export function at(level: Level, catalogId: string, x: number, y: number, rotation = 0, over: Partial<Item> = {}): Item {
  const def = getCatalogDef(catalogId);
  if (!def) throw new Error('template: unknown item ' + catalogId);
  const it = createItem(def, { x, y }, rotation);
  Object.assign(it, over);
  level.items.push(it);
  return it;
}

/** Number item tags (F1, S1, K1, E1…) in placement order. */
export function tagItems(project: Project): void {
  for (const l of project.levels)
    for (const it of l.items) {
      const def = getCatalogDef(it.catalogId);
      if (def?.tagPrefix && !it.tag) it.tag = nextItemTag(project.levels, def.tagPrefix);
    }
}
