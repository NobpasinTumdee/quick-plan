import type { CatalogItemDef, CustomItemDef, Material, Project, ResolvedItem, Solid, SolidTemplate } from '../model/types';
import type { Prim2D } from '../projection/prim';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { z } from 'zod';

// ---------------- safe expression evaluator ----------------
/**
 * Arithmetic only: numbers, + − × ÷, parentheses, unary minus, variables (w, d, h and numeric params)
 * and min/max/abs/round. No property access, no calls to anything else (no eval).
 */
export function evalExpr(src: string, vars: Record<string, number>): number {
  const s = src.replace(/\s+/g, '');
  let i = 0;
  const fail = (msg: string): never => {
    throw new Error(`${msg} at ${i} in "${src}"`);
  };
  const FN: Record<string, (...a: number[]) => number> = { min: Math.min, max: Math.max, abs: Math.abs, round: Math.round };
  function primary(): number {
    if (s[i] === '(') {
      i++;
      const v = add();
      if (s[i] !== ')') fail('expected )');
      i++;
      return v;
    }
    if (s[i] === '-') {
      i++;
      return -primary();
    }
    if (s[i] === '+') {
      i++;
      return primary();
    }
    const num = /^(\d+(\.\d*)?|\.\d+)/.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      i += id[0].length;
      const name = id[0];
      if (s[i] === '(') {
        const fn = FN[name];
        if (!fn) fail(`unknown function ${name}`);
        i++;
        const args = [add()];
        while (s[i] === ',') {
          i++;
          args.push(add());
        }
        if (s[i] !== ')') fail('expected )');
        i++;
        return fn(...args);
      }
      if (!(name in vars)) fail(`unknown name ${name}`);
      return vars[name];
    }
    return fail('unexpected input');
  }
  function mul(): number {
    let v = primary();
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i++];
      const r = primary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function add(): number {
    let v = mul();
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++];
      const r = mul();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  if (!s) return 0;
  const v = add();
  if (i < s.length) fail('unexpected input');
  if (!Number.isFinite(v)) fail('not a finite number');
  return v;
}

export function exprVars(r: ResolvedItem): Record<string, number> {
  const v: Record<string, number> = { w: r.w, d: r.d, h: r.h };
  for (const [k, x] of Object.entries(r.params)) if (typeof x === 'number') v[k] = x;
  return v;
}

export function templateSolids(tpls: SolidTemplate[], r: ResolvedItem): Solid[] {
  const vars = exprVars(r);
  return tpls.map((t) => {
    const a = t.min.map((e) => evalExpr(e, vars));
    const b = t.max.map((e) => evalExpr(e, vars));
    return {
      kind: 'box' as const,
      part: t.part,
      min: { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), z: Math.min(a[2], b[2]) },
      max: { x: Math.max(a[0], b[0]), y: Math.max(a[1], b[1]), z: Math.max(a[2], b[2]) },
      materialId: r.materials[t.part] ?? t.materialId,
    };
  });
}

/** Plan symbol of a custom item: outline of every box seen from above (tallest drawn last). */
export function templatePlanSymbol(tpls: SolidTemplate[], r: ResolvedItem): Prim2D[] {
  const solids = templateSolids(tpls, r).sort((a, b) => (a.kind === 'box' && b.kind === 'box' ? a.max.z - b.max.z : 0));
  return solids.flatMap((s): Prim2D[] =>
    s.kind === 'box'
      ? [
          {
            t: 'polygon',
            rings: [[{ x: s.min.x, y: s.min.y }, { x: s.max.x, y: s.min.y }, { x: s.max.x, y: s.max.y }, { x: s.min.x, y: s.max.y }]],
            s: { lw: 0.25 },
            fill: { color: 'paper' },
          },
        ]
      : [],
  );
}

/** Turn a serialisable custom definition into a catalog definition. */
export function customToCatalog(c: CustomItemDef): CatalogItemDef {
  return {
    ...c,
    tagPrefix: 'C',
    build: (r) => {
      try {
        return templateSolids(c.solids, r);
      } catch {
        return [];
      }
    },
    planSymbol: (r) => {
      try {
        return templatePlanSymbol(c.solids, r);
      } catch {
        return [];
      }
    },
  };
}

/** Validation of every expression (for the editor): returns the first error message or null. */
export function validateCustom(c: CustomItemDef): string | null {
  const r: ResolvedItem = { w: c.defaults.w, d: c.defaults.d, h: c.defaults.h, params: {}, materials: {} };
  for (const p of c.params ?? []) if (typeof p.default === 'number') r.params[p.key] = p.default;
  if (!c.solids.length) return 'no solids';
  try {
    templateSolids(c.solids, r);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function newCustomItem(id: string, name: { th: string; en: string }): CustomItemDef {
  return {
    id,
    category: 'storage',
    name,
    keywords: [],
    defaults: { w: 800, d: 400, h: 800 },
    mount: 'floor',
    snapToWall: true,
    solids: [
      { kind: 'box', part: 'body', min: ['-w/2', '-d/2', '100'], max: ['w/2', 'd/2', 'h'], materialId: 'mat-laminate-white' },
      { kind: 'box', part: 'plinth', min: ['-w/2+20', '-d/2', '0'], max: ['w/2-20', 'd/2-50', '100'], materialId: 'mat-laminate-grey' },
    ],
  };
}

// ---------------- .qplib ----------------
export const QPLIB_MIME = 'application/vnd.quickplan-lib+zip';

export interface QpLibrary {
  items: CustomItemDef[];
  materials: Material[];
}

const libSchema = z.object({
  format: z.literal('quickplan-lib'),
  version: z.number(),
  items: z.array(z.looseObject({ id: z.string(), name: z.looseObject({ th: z.string(), en: z.string() }), defaults: z.looseObject({ w: z.number(), d: z.number(), h: z.number() }), solids: z.array(z.looseObject({ part: z.string(), min: z.array(z.string()), max: z.array(z.string()) })) })),
  materials: z.array(z.looseObject({ id: z.string() })),
});

export function packQplib(lib: QpLibrary, name: string): Uint8Array {
  const json = JSON.stringify({ format: 'quickplan-lib', version: 1, name, createdAt: new Date().toISOString(), items: lib.items, materials: lib.materials }, null, 1);
  return zipSync({ mimetype: [strToU8(QPLIB_MIME), { level: 0 }], 'library.json': strToU8(json) });
}

export function unpackQplib(bytes: Uint8Array): QpLibrary {
  let json: unknown;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes);
    if (!files['library.json']) throw new Error('library.json missing');
    json = JSON.parse(strFromU8(files['library.json']));
  } else json = JSON.parse(strFromU8(bytes));
  const r = libSchema.safeParse(json);
  if (!r.success) throw new Error(r.error.issues[0]?.message ?? 'invalid library');
  const lib = r.data as unknown as QpLibrary;
  for (const it of lib.items) {
    const err = validateCustom(it);
    if (err) throw new Error(`${it.id}: ${err}`);
  }
  return lib;
}

/** Merge a library into a project (same id → replaced). Returns the number of items added or updated. */
export function mergeLibrary(p: Project, lib: QpLibrary): number {
  for (const it of lib.items) {
    const i = p.customCatalog.findIndex((x) => x.id === it.id);
    if (i >= 0) p.customCatalog[i] = it;
    else p.customCatalog.push(it);
  }
  for (const m of lib.materials) if (!p.materials.some((x) => x.id === m.id)) p.materials.push(m);
  return lib.items.length;
}

/** Materials referenced by custom items that are not built in (so a library carries them along). */
export function libraryFromProject(p: Project, builtinMaterialIds: Set<string>): QpLibrary {
  const used = new Set(p.customCatalog.flatMap((c) => c.solids.map((s) => s.materialId)));
  return { items: p.customCatalog, materials: p.materials.filter((m) => used.has(m.id) && !builtinMaterialIds.has(m.id)) };
}
