import { describe, expect, it } from 'vitest';
import { evalExpr, mergeLibrary, newCustomItem, packQplib, templateSolids, unpackQplib, validateCustom } from './custom';
import { createProject } from '../model/factory';
import { getCatalogDef, itemSolids } from '../../catalog';
import { createItem } from '../model/itemFactory';

describe('custom furniture', () => {
  it('evaluates arithmetic safely', () => {
    expect(evalExpr('w-40', { w: 800 })).toBe(760);
    expect(evalExpr('-w/2 + (h - 100) * 2', { w: 800, h: 300 })).toBe(0);
    expect(evalExpr('max(d, 300)', { d: 200 })).toBe(300);
    expect(() => evalExpr('alert(1)', {})).toThrow();
    expect(() => evalExpr('w.constructor', { w: 1 })).toThrow();
    expect(() => evalExpr('x', {})).toThrow(/unknown name/);
    expect(() => evalExpr('1/0', {})).toThrow();
  });

  it('builds solids from templates and resolves in the catalog', () => {
    const c = newCustomItem('custom-cab', { th: 'ตู้', en: 'Cabinet' });
    expect(validateCustom(c)).toBeNull();
    const s = templateSolids(c.solids, { w: 1000, d: 400, h: 900, params: {}, materials: {} });
    expect(s[0]).toMatchObject({ min: { x: -500, y: -200, z: 100 }, max: { x: 500, y: 200, z: 900 } });
    const p = createProject('t');
    p.customCatalog.push(c);
    const def = getCatalogDef('custom-cab', p)!;
    expect(def.name.en).toBe('Cabinet');
    const it = createItem(def, { x: 0, y: 0 }, 0);
    expect(itemSolids(it, p).length).toBe(2);
    expect(validateCustom({ ...c, solids: [{ ...c.solids[0], max: ['w/', 'd', 'h'] }] })).toMatch(/at/);
  });

  it('.qplib round trip and merge', () => {
    const c = newCustomItem('custom-cab', { th: 'ตู้', en: 'Cabinet' });
    const mat = { id: 'mat-x', name: { th: 'x', en: 'x' }, color: '#123456', opacity: 1, render: 'opaque' as const, hatch: 'none' as const, category: 'furniture' as const };
    const bytes = packQplib({ items: [c], materials: [mat] }, 'lib');
    expect(bytes[0]).toBe(0x50);
    const lib = unpackQplib(bytes);
    expect(lib.items[0]).toEqual(c);
    const p = createProject('t');
    expect(mergeLibrary(p, lib)).toBe(1);
    expect(p.customCatalog.length).toBe(1);
    expect(p.materials.some((m) => m.id === 'mat-x')).toBe(true);
    mergeLibrary(p, lib);
    expect(p.customCatalog.length).toBe(1);
    expect(() => unpackQplib(new TextEncoder().encode('{"format":"nope"}'))).toThrow();
  });
});
