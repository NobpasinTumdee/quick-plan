import type { CatalogItemDef, CustomItemDef, Item, ItemParams, Project, ResolvedItem, Solid } from '../core/model/types';
import { customToCatalog } from '../core/catalog/custom';
import { BEDROOM } from './bedroom';
import { BATHROOM } from './bathroom';
import { LIVING } from './living';

export const BUILTIN_CATALOG: CatalogItemDef[] = [...BEDROOM, ...BATHROOM, ...LIVING];
const byId = new Map(BUILTIN_CATALOG.map((d) => [d.id, d]));

type CustomResolver = (project: Project | null, id: string) => CatalogItemDef | undefined;
const customCache = new WeakMap<CustomItemDef, CatalogItemDef>();
let activeCustom: CustomItemDef[] = [];
/** The editor keeps the open document's custom items here for lookups made without a project. */
export function setActiveCustomCatalog(list: CustomItemDef[] | undefined): void {
  activeCustom = list ?? [];
}
const defaultResolver: CustomResolver = (project, id) => {
  const c = (project?.customCatalog ?? activeCustom).find((x) => x.id === id);
  if (!c) return undefined;
  let d = customCache.get(c);
  if (!d) {
    d = customToCatalog(c);
    customCache.set(c, d);
  }
  return d;
};
let customResolver: CustomResolver = defaultResolver;
/** Phase 8 plugs project custom items in here. */
export function setCustomCatalogResolver(fn: CustomResolver): void {
  customResolver = fn;
}

export function getCatalogDef(id: string, project: Project | null = null): CatalogItemDef | undefined {
  return byId.get(id) ?? customResolver(project, id);
}

export function catalogList(project: Project | null = null): CatalogItemDef[] {
  if (!project) return BUILTIN_CATALOG;
  const custom = project.customCatalog.map((c) => customResolver(project, c.id)).filter((d): d is CatalogItemDef => !!d);
  return [...BUILTIN_CATALOG, ...custom];
}

export function defaultParams(def: CatalogItemDef): ItemParams {
  const out: ItemParams = {};
  for (const p of def.params ?? []) out[p.key] = Array.isArray(p.default) ? [...p.default] : p.default;
  return out;
}

export function resolveItem(it: Pick<Item, 'w' | 'd' | 'h' | 'params' | 'materialOverrides'>, def: CatalogItemDef): ResolvedItem {
  return { w: it.w, d: it.d, h: it.h, params: { ...defaultParams(def), ...it.params }, materials: { ...(it.materialOverrides ?? {}) } };
}

const solidCache = new WeakMap<Item, Solid[]>();
/** Item solids in item-local coordinates (cached per immutable item object). */
export function itemSolids(it: Item, project: Project | null = null): Solid[] {
  const c = solidCache.get(it);
  if (c) return c;
  const def = getCatalogDef(it.catalogId, project);
  let out: Solid[] = [];
  if (def) {
    try {
      out = def.build(resolveItem(it, def));
    } catch {
      out = [];
    }
  }
  solidCache.set(it, out);
  return out;
}

export function itemQuantities(it: Item, project: Project | null = null): Record<string, number> {
  const def = getCatalogDef(it.catalogId, project);
  return def?.quantities ? def.quantities(resolveItem(it, def)) : {};
}

/** Search by name (th/en) and keywords; case-insensitive, all words must match. */
export function searchCatalog(list: CatalogItemDef[], q: string): CatalogItemDef[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((d) => {
    const hay = [d.name.th, d.name.en, d.id, ...d.keywords].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const CATEGORY_ORDER = ['bed', 'storage', 'table', 'seating', 'decor', 'window-dressing', 'sanitary', 'bath-accessory', 'kitchen', 'appliance', 'laundry', 'kids', 'outdoor'] as const;
