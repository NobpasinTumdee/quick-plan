import { describe, expect, it } from 'vitest';
import { createStair, stairGeometry, stairPlanPrims } from './stairs';
import { createProject } from './factory';
import { runLint } from '../lint/runLint';

describe('stairs', () => {
  it('straight stair: riser count from the rise, treads laid along the run', () => {
    const s = createStair('straight', { x: 0, y: 0 }, 0, 3000, 900);
    expect(s.riserCount).toBe(18);
    const g = stairGeometry(s);
    expect(g.riser).toBeCloseTo(166.7, 1);
    expect(g.steps.length).toBe(17);
    expect(g.flights[0]).toBe(17 * 250);
    expect(g.steps.at(-1)!.z).toBeCloseTo(3000 - g.riser);
  });
  it('L and U stairs have a landing', () => {
    for (const k of ['L', 'U'] as const) {
      const g = stairGeometry(createStair(k, { x: 0, y: 0 }, 90, 3000, 900));
      expect(g.landings.length).toBe(1);
      expect(g.steps.length).toBe(16);
    }
  });
  it('plan symbol dashes treads above the cut plane and draws one break line', () => {
    const prims = stairPlanPrims(createStair('straight', { x: 0, y: 0 }, 0, 3000), 1200, 50, 'UP');
    const dashed = prims.filter((p) => p.t === 'polyline' && p.s.dash === 'hidden');
    const solid = prims.filter((p) => p.t === 'polyline' && p.closed && !p.s.dash);
    expect(solid.length).toBe(7); // treads up to 1.2 m
    expect(dashed.length).toBe(10);
  });
  it('LAW-STAIR flags steep or narrow stairs with the reference', () => {
    const p = createProject('t');
    p.levels[0].stairs.push(createStair('straight', { x: 0, y: 0 }, 0, 3000, 900));
    expect(runLint(p).issues.some((i) => i.ruleId === 'LAW-STAIR')).toBe(false);
    p.levels[0].stairs = [createStair('straight', { x: 0, y: 0 }, 0, 3000, 700, { riserCount: 14, tread: 200 })];
    const hit = runLint(p).issues.find((i) => i.ruleId === 'LAW-STAIR');
    expect(hit?.message.en).toMatch(/width/);
    expect(hit?.message.en).toMatch(/riser/);
    expect(hit?.message.en).toMatch(/tread/);
    expect(hit?.reference?.th).toContain('55');
  });
});
