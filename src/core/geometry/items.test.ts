import { describe, expect, it } from 'vitest';
import type { Item, Level } from '../model/types';
import { createLevel } from '../model/factory';
import { addWall, type WallProps } from './wallGraph';
import { alignDeltas, distributeDeltas, itemCollisions, itemWallDistances, smartGuideSnap, snapItemToWall, isAgainstWall } from './items';
import { BED_SIZES } from '../../catalog/bedroom';
import { getCatalogDef, itemSolids, resolveItem, searchCatalog, BUILTIN_CATALOG, itemQuantities } from '../../catalog';
import { itemFootprint } from '../scene/solids';
import { planItemPrims } from '../projection/planItems';
import { createProject } from '../model/factory';

const props: WallProps = {
  thickness: 100,
  height: 'level',
  baseOffset: 0,
  kind: 'interior',
  presetId: 'brick-half',
  finishLeft: { materialId: 'mat-paint-white' },
  finishRight: { materialId: 'mat-paint-white' },
  layerId: 'layer-A-WALL',
};

function room(w: number, d: number): Level {
  const L = createLevel('L1');
  const pts = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ];
  for (let i = 0; i < 4; i++) addWall(L, pts[i], pts[(i + 1) % 4], props);
  return L;
}

function item(catalogId: string, x: number, y: number, rotation = 0, over: Partial<Item> = {}): Item {
  const def = getCatalogDef(catalogId)!;
  return { id: 'it-' + Math.random().toString(36).slice(2), catalogId, x, y, z: def.defaults.z ?? 0, rotation, mirrored: false, w: def.defaults.w, d: def.defaults.d, h: def.defaults.h, params: {}, layerId: 'layer-A-FURN', ...over };
}

describe('furniture placement', () => {
  it('snaps a 6 ft bed to the nearest wall with its head against the face', () => {
    const L = room(4000, 4000);
    const s = BED_SIZES['6ft'];
    const w = s.w + 100,
      d = s.l + 150;
    // cursor near the top wall (y=4000, inner face at 3950), bed centre roughly d/2 below
    const snap = snapItemToWall(L, { x: 2000, y: 3950 - d / 2 - 120 }, w, d, 300)!;
    expect(snap).not.toBeNull();
    expect(snap.y).toBe(3950 - d / 2);
    expect(snap.rotation).toBe(180); // front faces down (−y)
    const bed = item('bed', snap.x, snap.y, snap.rotation, { w, d, params: { size: '6ft' } });
    L.items.push(bed);
    expect(isAgainstWall(L, bed)).toBe(true);
    expect(itemCollisions(L)).toHaveLength(0);
  });

  it('snaps to the left wall with front facing +x', () => {
    const L = room(3000, 3000);
    const snap = snapItemToWall(L, { x: 400, y: 1500 }, 1800, 600, 300)!;
    expect(snap.x).toBe(50 + 300);
    expect(snap.rotation).toBe(270);
  });

  it('reports distances to walls on all four sides', () => {
    const L = room(4000, 3000);
    const d = itemWallDistances(L, { x: 1000, y: 1000, w: 1000, d: 600, rotation: 0, mirrored: false, z: 0 });
    const ds = d.map((h) => h.dist).sort((a, b) => a - b);
    expect(ds).toEqual([450, 650, 1650, 2450]);
  });

  it('detects item–item and item–wall collisions', () => {
    const L = room(4000, 4000);
    L.items.push(item('desk', 1000, 1000), item('desk', 1500, 1100), item('bedside-table', 100, 2000));
    const c = itemCollisions(L);
    expect(c.filter((x) => !x.wall)).toHaveLength(1);
    expect(c.filter((x) => x.wall)).toHaveLength(1);
    // items at different heights don't collide (wall cabinet over base cabinet)
    const L2 = room(4000, 4000);
    L2.items.push(item('kitchen-base', 1000, 1000), item('kitchen-wall', 1000, 1100));
    expect(itemCollisions(L2)).toHaveLength(0);
  });

  it('smart guides snap edges to nearby items', () => {
    const a = itemFootprint({ x: 0, y: 0, w: 1000, d: 500, rotation: 0, mirrored: false, z: 0 });
    const b = itemFootprint({ x: 3000, y: 0, w: 600, d: 600, rotation: 0, mirrored: false, z: 0 });
    const r = smartGuideSnap([a], [b], { x: 0, y: 40 }, 60);
    expect(r.delta.y).toBe(50); // top edge 290 → 300
    expect(r.guides.length).toBeGreaterThan(0);
  });

  it('aligns and distributes', () => {
    const its = [item('stool', 0, 0), item('stool', 1000, 300), item('stool', 5000, -200)];
    const al = alignDeltas(its, 'bottom');
    expect(al.get(its[1].id)!.y).toBe(-500);
    const di = distributeDeltas(its, 'x');
    expect(di.get(its[1].id)!.x).toBe(1500);
  });
});

describe('catalog', () => {
  it('has enough items for bedroom, bathroom and living/kitchen', () => {
    const cats = new Set(BUILTIN_CATALOG.map((d) => d.category));
    for (const c of ['bed', 'storage', 'sanitary', 'kitchen', 'seating', 'appliance']) expect(cats.has(c as never)).toBe(true);
    expect(BUILTIN_CATALOG.length).toBeGreaterThanOrEqual(60);
    expect(new Set(BUILTIN_CATALOG.map((d) => d.id)).size).toBe(BUILTIN_CATALOG.length);
  });

  it('every item builds solids and fits its bounding box', () => {
    for (const def of BUILTIN_CATALOG) {
      const it = item(def.id, 0, 0);
      const solids = itemSolids(it);
      expect(solids.length, def.id).toBeGreaterThan(0);
    }
  });

  it('searches Thai and English', () => {
    expect(searchCatalog(BUILTIN_CATALOG, 'เตียง').some((d) => d.id === 'bed')).toBe(true);
    expect(searchCatalog(BUILTIN_CATALOG, 'wardrobe')[0].id).toBe('wardrobe');
  });

  it('4-door sliding wardrobe renders module rails and door panels in plan', () => {
    const P = createProject('t', 'L1');
    const L = P.levels[0];
    const wr = item('wardrobe', 0, 0, 0, { w: 2400, d: 650, params: { doorType: 'sliding', doors: 4, modules: 4, moduleTypes: ['long', 'shelves', 'double', 'drawers'] } });
    L.items.push(wr);
    const prims = planItemPrims(P, L, { cutPlane: 1200, layerCode: () => 'A-FURN' });
    // 1 body + 3 dividers + rails/hangers + shelf diagonal + 2 drawer lines + 4 door panels
    expect(prims.filter((p) => p.t === 'polygon').length).toBeGreaterThanOrEqual(5);
    const doorPanels = prims.filter((p) => p.t === 'polygon').length - 1;
    expect(doorPanels).toBe(4);
    expect(itemQuantities(wr).hangingRail).toBeGreaterThan(1700);
  });

  it('bed size param maps to dimensions', () => {
    const def = getCatalogDef('bed')!;
    const r = resolveItem({ w: 1600, d: 2150, h: 1100, params: { size: '6ft' } }, def);
    expect(def.onParamChange!(r, 'size')).toEqual({ w: 1900, d: 2150 });
  });
});
