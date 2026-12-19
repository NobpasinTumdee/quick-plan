import { describe, expect, it } from 'vitest';
import { composeSheet, newSheet, planViewId, sheetSize, fitScale, scaleBar } from './compose';
import { createProject } from '../model/factory';
import { addWall } from '../geometry/wallGraph';
import { wallProps } from '../templates/builder';
import { buildSvgDocument } from '../io/svgExport';
import { createFromTemplate } from '../templates';

const tr = (k: string) => k;

describe('sheets', () => {
  it('A3 at 1:50: a 3.00 m wall measures 60 mm on paper', () => {
    const p = createProject('t');
    const L = p.levels[0];
    const [wid] = addWall(L, { x: 0, y: 0 }, { x: 3000, y: 0 }, wallProps(p, 'brick-half'), {});
    L.nodes = [...L.nodes];
    const s = newSheet(p, 'A3', 'landscape');
    s.viewports.push({ id: 'vp1', viewId: planViewId(L.id), x: 200, y: 140, scale: 50 });
    const c = composeSheet(p, s, { tr });
    expect(sheetSize(s)).toEqual({ w: 420, h: 297 });
    void wid;
    const wallPrims = c.prims.filter((q) => q.layer === 'A-WALL' && q.t === 'polygon');
    expect(wallPrims.length).toBeGreaterThan(0);
    const xs = wallPrims.flatMap((q) => (q.t === 'polygon' ? q.rings.flat().map((v) => v.x) : []));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(60, 1);
    // the viewport is centred where it was placed (paper y measured from the top)
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(200, 0);
    // true-size SVG
    const svg = buildSvgDocument(c.prims, c.bounds, { scale: 1, margin: 0 });
    expect(svg.svg).toContain('width="420mm"');
    expect(svg.svg).toContain('height="297mm"');
    // a title block, the scale and a scale bar are present
    const texts = c.prims.filter((q) => q.t === 'text').map((q) => (q.t === 'text' ? q.text : ''));
    expect(texts).toContain(s.number);
    expect(texts.some((t) => t.includes('1:50'))).toBe(true);
  });

  it('scale bar: 1 m at 1:50 is 20 mm', () => {
    const bar = scaleBar({ x: 0, y: 0 }, 50, 'scale');
    const first = bar[0];
    if (first.t !== 'polygon') throw new Error();
    const xs = first.rings[0].map((v) => v.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20);
  });

  it('fits a standard scale', () => {
    expect(fitScale(6000, 4500, 200, 150)).toBe(50);
    expect(fitScale(6000, 4500, 100, 80)).toBe(75);
  });

  it('the master-suite template has an A3 sheet with a 1:50 plan', () => {
    const p = createFromTemplate('master-suite', 'm', 'th');
    const s = p.sheets[0];
    expect(s?.paper).toBe('A3');
    const vp = s.viewports.find((v) => v.viewId.startsWith('view-plan-'));
    expect(vp?.scale).toBe(50);
    const c = composeSheet(p, s, { tr });
    expect(c.boxes.length).toBe(s.viewports.length);
    // every viewport stays inside the drawing frame
    for (const b of c.boxes) {
      expect(b.x).toBeGreaterThanOrEqual(20);
      expect(b.y).toBeGreaterThanOrEqual(10);
      expect(b.x + b.w).toBeLessThanOrEqual(410);
      expect(b.y + b.h).toBeLessThanOrEqual(287 - 42);
    }
  });
});
