import { describe, expect, it } from 'vitest';
import { packQplan, unpackProjectFile, ImportError } from './qplan';
import { createFromTemplate, TEMPLATE_IDS } from '../templates';
import { migrate, NewerSchemaError } from '../model/migrations';
import { validateProject } from '../model/schema';
import { strToU8 } from 'fflate';
import { itemCollisions } from '../geometry/items';
import { getCatalogDef } from '../../catalog';
import { resolveRooms } from '../geometry/rooms';
import { openingGeoms } from '../geometry/openings';

describe('.qplan', () => {
  it('round-trips every value (export → import deep-equal)', () => {
    const p = createFromTemplate('master-suite', 'ห้องนอนใหญ่');
    p.meta = { owner: 'คุณเอ', designer: 'B', address: 'กรุงเทพฯ', drawingNo: 'A-01', notes: 'note' };
    p.assets.push({ id: 'ast_1', name: 'u.png', mime: 'image/png' });
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const bytes = packQplan(p, [{ id: 'ast_1', mime: 'image/png', bytes: png }], png);
    // mimetype is the first entry and stored uncompressed
    const head = new TextDecoder().decode(bytes.slice(30, 38));
    expect(head).toBe('mimetype');
    const back = unpackProjectFile(bytes);
    expect(back.project).toEqual(JSON.parse(JSON.stringify(p)));
    expect(back.assets[0].bytes).toEqual(png);
    expect(back.thumbnail).toEqual(png);
  });

  it('accepts raw project.json and rejects junk / newer schema', () => {
    const p = createFromTemplate('bedroom', 'x');
    const back = unpackProjectFile(strToU8(JSON.stringify(p)));
    expect(back.project.name).toBe('x');
    expect(() => unpackProjectFile(strToU8('{"hello":1}'))).toThrow(ImportError);
    expect(() => unpackProjectFile(strToU8('nope'))).toThrow(ImportError);
    expect(() => migrate({ ...p, schemaVersion: 99 })).toThrow(NewerSchemaError);
    expect(migrate({ ...p, schemaVersion: undefined }).schemaVersion).toBe(1);
  });
});

describe('templates', () => {
  it.each(TEMPLATE_IDS)('%s builds a valid project with sound geometry', (id) => {
    const p = createFromTemplate(id, id);
    expect(validateProject(JSON.parse(JSON.stringify(p))).ok).toBe(true);
    const L = p.levels[0];
    for (const r of resolveRooms(L)) expect(r.rings, r.room.name).not.toBeNull();
    for (const g of openingGeoms(L).values()) expect(g.issue, g.o.tag).toBeNull();
    const col = itemCollisions(L, (it) => !!getCatalogDef(it.catalogId)?.noCollide);
    expect(col, JSON.stringify(col.map((c) => [L.items.find((i) => i.id === c.a)?.catalogId, L.items.find((i) => i.id === c.b)?.catalogId ?? 'wall']))).toEqual([]);
  });

  it('bedroom template has the requested clear size', () => {
    const p = createFromTemplate('bedroom', 'b');
    const r = resolveRooms(p.levels[0])[0];
    expect(Math.round(r.area / 1e4) / 100).toBe(10.5);
    const m = createFromTemplate('master-suite', 'm');
    const areas = resolveRooms(m.levels[0]).map((x) => Math.round(x.area / 1e4) / 100);
    expect(areas).toEqual([18, 4.32, 3.6]);
  });
});

import { buildSvgDocument, pxAtDpi } from './svgExport';
import { buildPlanDrawing } from '../projection/plan';
describe('svg export', () => {
  it('is true-scale: 1:50 → 3.20 m wide room = 64 mm + margins', () => {
    const p = createFromTemplate('bedroom', 'b');
    const d = buildPlanDrawing(p, p.levels[0], { scale: 50, showHatch: true, noAnnotations: true });
    const { svg, widthMm } = buildSvgDocument(d.prims, d.bounds, { scale: 50, margin: 10 });
    expect(svg.startsWith('<?xml')).toBe(true);
    expect(svg).toContain('mm"');
    const drawingW = (d.bounds.maxX - d.bounds.minX) / 50;
    expect(widthMm).toBeCloseTo(drawingW + 20, 3);
    expect(pxAtDpi(25.4, 300)).toBe(300);
  });
});
