import type { Item, Level, Project } from '../model/types';
import type { Prim2D } from './prim';
import { LW } from './prim';
import { getCatalogDef, itemSolids, resolveItem } from '../../catalog';
import { itemTransform, solidFootprint } from '../scene/solids';

const symCache = new WeakMap<Item, Prim2D[]>();

/** Plan symbol in item-local coordinates: catalog symbol, or the outline of solids seen from above. */
export function itemLocalSymbol(it: Item, project: Project | null): Prim2D[] {
  const c = symCache.get(it);
  if (c) return c;
  const def = getCatalogDef(it.catalogId, project);
  let out: Prim2D[];
  if (def?.planSymbol) out = def.planSymbol(resolveItem(it, def));
  else {
    out = [];
    const solids = itemSolids(it, project);
    // draw from bottom to top so upper parts hide lower parts (paper fill)
    const fps = solids.map(solidFootprint).sort((a, b) => a.z1 - b.z1);
    fps.forEach((f, i) => {
      if (f.circle) out.push({ t: 'circle', c: f.circle.c, r: f.circle.r, s: { lw: i === fps.length - 1 ? LW.furniture : LW.hatch }, fill: { color: 'paper' } });
      else out.push({ t: 'polygon', rings: [f.poly], s: { lw: i === fps.length - 1 ? LW.furniture : LW.hatch }, fill: { color: 'paper' } });
    });
    if (!out.length) out.push({ t: 'polygon', rings: [[{ x: -it.w / 2, y: -it.d / 2 }, { x: it.w / 2, y: -it.d / 2 }, { x: it.w / 2, y: it.d / 2 }, { x: -it.w / 2, y: it.d / 2 }]], s: { lw: LW.furniture }, fill: { color: 'paper' } });
  }
  symCache.set(it, out);
  return out;
}

export function transformPrim(pr: Prim2D, it: Pick<Item, 'x' | 'y' | 'z' | 'rotation' | 'mirrored'>): Prim2D {
  const T = itemTransform(it);
  const m = T.p2;
  switch (pr.t) {
    case 'line':
      return { ...pr, a: m(pr.a), b: m(pr.b) };
    case 'polyline':
      return { ...pr, pts: pr.pts.map(m) };
    case 'polygon':
      return { ...pr, rings: pr.rings.map((r) => r.map(m)) };
    case 'circle':
      return { ...pr, c: m(pr.c) };
    case 'arc': {
      // rotate/mirror the angular range
      let a0 = pr.a0,
        a1 = pr.a1;
      if (it.mirrored) [a0, a1] = [180 - a1, 180 - a0];
      return { ...pr, c: m(pr.c), a0: a0 + it.rotation, a1: a1 + it.rotation };
    }
    case 'text':
      return { ...pr, p: m(pr.p) };
  }
}

export interface PlanItemOpts {
  /** items above this z are dashed (overhead), e.g. wall cabinets */
  cutPlane: number;
  layerCode: (layerId: string) => string;
}

export function planItemPrims(project: Project, level: Level, opts: PlanItemOpts): Prim2D[] {
  const out: Prim2D[] = [];
  const items = [...level.items].filter((i) => !i.hidden).sort((a, b) => a.z + a.h - (b.z + b.h));
  for (const it of items) {
    const layer = opts.layerCode(it.layerId);
    const overhead = it.z >= opts.cutPlane;
    for (const pr of itemLocalSymbol(it, project)) {
      const tp = transformPrim(pr, it);
      tp.id = it.id;
      tp.layer = layer;
      if (overhead && 's' in tp && tp.s) tp.s = { ...tp.s, dash: tp.s.dash ?? 'hidden' };
      if (overhead && tp.t === 'polygon') tp.fill = undefined;
      out.push(tp);
    }
    if (it.tag) {
      // small tag text at centre-front handled by annotation phase; keep plan clean here
    }
  }
  return out;
}
