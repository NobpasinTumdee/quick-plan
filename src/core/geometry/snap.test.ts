import { describe, expect, it } from 'vitest';
import { snapPoint, type SnapContext } from './snap';
import { DEFAULT_SNAP } from '../model/defaults';
import { computeWallGeometry } from './wallJoins';
import type { Wall } from '../model/types';

const wall: Wall = {
  id: 'w1', a: 'n1', b: 'n2', thickness: 100, height: 'level', baseOffset: 0, kind: 'interior', presetId: 'x',
  finishLeft: { materialId: 'm' }, finishRight: { materialId: 'm' }, layerId: 'l',
};
const nodes = [
  { id: 'n1', x: 0, y: 0 },
  { id: 'n2', x: 2000, y: 0 },
];
const G = computeWallGeometry(nodes, [wall]);
const ctx = (over: Partial<SnapContext> = {}): SnapContext => ({
  nodes, walls: [...G.walls.values()], tol: 20, settings: { ...DEFAULT_SNAP }, gridSize: 100, ...over,
});

describe('snap', () => {
  it('endpoint wins', () => {
    const r = snapPoint({ x: 10, y: 5 }, ctx());
    expect(r.kind).toBe('end');
    expect(r.p).toEqual({ x: 0, y: 0 });
  });
  it('midpoint', () => {
    const r = snapPoint({ x: 1005, y: 3 }, ctx());
    expect(r.kind).toBe('mid');
    expect(r.p.x).toBeCloseTo(1000);
  });
  it('face', () => {
    const r = snapPoint({ x: 1433, y: 60 }, ctx());
    expect(r.kind).toBe('face');
    expect(r.p.y).toBeCloseTo(50);
  });
  it('perpendicular from previous point', () => {
    const r = snapPoint({ x: 712, y: 58 }, ctx({ from: { x: 700, y: 1000 } }));
    expect(r.kind).toBe('perp');
    expect(r.p.x).toBeCloseTo(700);
    expect(r.p.y).toBeCloseTo(50);
  });
  it('angle snap rounds length', () => {
    const r = snapPoint({ x: 3003, y: 3020 }, ctx({ from: { x: 0, y: 3000 }, walls: [], nodes: [] }));
    expect(r.kind).toBe('angle');
    expect(r.p.y).toBeCloseTo(3000);
    expect(r.p.x).toBeCloseTo(3000);
  });
  it('grid fallback', () => {
    const r = snapPoint({ x: 5432, y: 5678 }, ctx({ walls: [], nodes: [] }));
    expect(r).toEqual({ p: { x: 5400, y: 5700 }, kind: 'grid' });
  });
});
