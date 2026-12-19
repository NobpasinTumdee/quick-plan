import { describe, expect, it } from 'vitest';
import { buildDxf, dxfBytes, hatchLines, hexToAci } from './dxf';
import { createFromTemplate } from '../templates';
import { buildPlanDrawing } from '../projection/plan';
import type { Prim2D } from '../projection/prim';

/** parse "code\nvalue" pairs */
const pairs = (s: string) => {
  const l = s.split('\r\n');
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < l.length; i += 2) out.push([l[i].trim(), l[i + 1]]);
  return out;
};

describe('DXF R12', () => {
  it('has HEADER/TABLES/BLOCKS/ENTITIES/EOF and counts entities', () => {
    const prims: Prim2D[] = [
      { t: 'line', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, s: { lw: 0.5 }, layer: 'A-WALL' },
      { t: 'polyline', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], closed: true, s: { lw: 0.25, dash: 'hidden' }, layer: 'A-FURN' },
      { t: 'circle', c: { x: 50, y: 50 }, r: 25, s: { lw: 0.25 }, layer: 'E-LITE' },
      { t: 'arc', c: { x: 0, y: 0 }, r: 800, a0: 0, a1: 90, s: { lw: 0.18 }, layer: 'A-DOOR' },
      { t: 'text', p: { x: 10, y: 10 }, text: 'ห้องนอน', size: 2.5, rot: 0, anchor: 'middle', baseline: 'middle', layer: 'A-ANNO' },
    ];
    const { text, stats } = buildDxf(prims, { scale: 50, layers: [{ code: 'A-WALL', color: '#000000' }, { code: 'E-LITE', color: '#ff0000' }] });
    const p = pairs(text);
    const sections = p.filter(([c], i) => c === '2' && p[i - 1]?.[1] === 'SECTION').map(([, v]) => v);
    expect(sections).toEqual(['HEADER', 'TABLES', 'BLOCKS', 'ENTITIES']);
    expect(p.at(-1)).toEqual(['0', 'EOF']);
    expect(stats).toEqual({ LINE: 1, POLYLINE: 1, CIRCLE: 1, ARC: 1, TEXT: 1 });
    expect(text).toContain('AC1009');
    // layer table includes project layers and every used layer
    const layerNames = p.filter(([c], i) => c === '2' && p[i - 1]?.[1] === 'LAYER').map(([, v]) => v);
    for (const L of ['A-WALL', 'E-LITE', 'A-FURN', 'A-DOOR', 'A-ANNO']) expect(layerNames).toContain(L);
    // the 3 m wall line keeps its true length (mm)
    const i = p.findIndex(([c, v]) => c === '0' && v === 'LINE');
    expect(p[i + 5]).toEqual(['11', '3000']);
    // text height = 2.5 mm × 50
    expect(text).toContain('\r\n 40\r\n125\r\n'.replace(' 40', '40'));
    expect(text).toContain('HIDDEN');
  });

  it('encodes Thai as cp874', () => {
    const b = dxfBytes('Aก๛');
    expect([...b]).toEqual([0x41, 0xa1, 0xfb]);
    expect(new TextDecoder().decode(dxfBytes('é'))).toBe('\\U+00E9');
  });

  it('explodes hatches into clipped lines', () => {
    const sq = [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]];
    const ls = hatchLines(sq, 0, 10);
    expect(ls.length).toBe(10);
    for (const [a, b] of ls) expect(Math.abs(b.x - a.x)).toBeCloseTo(100);
    // a hole removes the middle
    const holed = [...sq, [{ x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 }]];
    expect(hatchLines(holed, 0, 10).length).toBe(12);
  });

  it('maps colours to ACI', () => {
    expect(hexToAci('#ff0000')).toBe(1);
    expect(hexToAci('#0000ff')).toBe(5);
    expect(hexToAci('#222222')).toBe(7);
  });

  it('exports the master-suite plan', () => {
    const p = createFromTemplate('master-suite', 'm', 'th');
    const d = buildPlanDrawing(p, p.levels[0], { scale: 50, showHatch: true });
    const { text, stats } = buildDxf(d.prims, { scale: 50, layers: p.layers });
    expect(stats.LINE + stats.POLYLINE).toBeGreaterThan(50);
    expect(stats.TEXT).toBeGreaterThan(5);
    expect(text).toContain('A-WALL');
    expect(text).toContain('E-POWR');
  });
});
