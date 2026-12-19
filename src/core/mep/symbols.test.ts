import { describe, expect, it } from 'vitest';
import { bulgeArc, bulgeThrough, buildLegend, mepSymbol, ALL_MEP_KINDS, rotationFacing, wireMid } from './symbols';

describe('MEP symbols', () => {
  it('every kind has a symbol', () => {
    for (const k of ALL_MEP_KINDS) expect(mepSymbol({ kind: k, x: 0, y: 0, rotation: 0, params: {} }, 50).length, k).toBeGreaterThan(0);
  });
  it('bulge arcs pass through their ends and their mid point', () => {
    const a = { x: 0, y: 0 },
      b = { x: 1000, y: 0 };
    const pts = bulgeArc(a, b, 0.5);
    expect(pts[0].x).toBeCloseTo(0);
    expect(pts.at(-1)!.x).toBeCloseTo(1000);
    const mid = wireMid(a, b, 0.5);
    expect(mid.x).toBeCloseTo(500);
    expect(Math.abs(mid.y)).toBeCloseTo(250, 0);
    expect(bulgeThrough(a, b, mid)).toBeCloseTo(0.5, 2);
    expect(bulgeArc(a, b, 0)).toHaveLength(2);
  });
  it('legend lists only used kinds in group order', () => {
    const lg = buildLegend(['downlight', 'outlet', 'outlet'], (k) => k, 50);
    const texts = lg.prims.filter((p) => p.t === 'text').map((p) => (p as { text: string }).text);
    expect(texts).toEqual(['outlet', 'downlight']);
  });
  it('rotation faces into the room', () => {
    // wall along +x, room on the left (+y): local +y must stay +y → rotation 0
    expect(rotationFacing({ x: 1, y: 0 }, 1)).toBe(0);
    expect(rotationFacing({ x: 1, y: 0 }, -1)).toBe(180);
  });
});
