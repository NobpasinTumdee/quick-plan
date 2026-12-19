import { describe, expect, it } from 'vitest';
import { createLevel, createProject, createRoom } from '../model/factory';
import { addWall, type WallProps, splitWall } from './wallGraph';
import { computeOpening, createOpening, edgeGaps, isCutByPlane, nextTag, openingGeoms, clampOffset } from './openings';
import { wallGeometryOf } from './levelGeometry';
import { buildPlanDrawing } from '../projection/plan';
import { detectRooms } from './rooms';
import { roomLabelLines } from '../projection/planRooms';
import { resolveRoom } from './rooms';

const props: WallProps = {
  thickness: 100, height: 'level', baseOffset: 0, kind: 'interior', presetId: 'brick-half',
  finishLeft: { materialId: 'm' }, finishRight: { materialId: 'm' }, layerId: 'l',
};

function room() {
  const lvl = createLevel('L1');
  const p = [{ x: -50, y: -50 }, { x: 3050, y: -50 }, { x: 3050, y: 4050 }, { x: -50, y: 4050 }];
  for (let i = 0; i < 4; i++) addWall(lvl, p[i], p[(i + 1) % 4], props);
  return lvl;
}

describe('openings', () => {
  it('door 300 from the inner corner', () => {
    const lvl = room();
    const bottom = lvl.walls[0]; // (-50,-50) → (3050,-50)
    const g = wallGeometryOf(lvl).walls.get(bottom.id)!;
    // inner face is the left side (towards +y); its corner is at t = 50 (inner face starts at x = 0)
    const offset = 50 + 300 + 400;
    const o = createOpening('door', 'single-swing', bottom.id, offset, { tag: 'D1' });
    lvl.openings.push(o);
    const og = computeOpening(g, o, lvl.openings);
    expect(og.issue).toBeNull();
    const gaps = edgeGaps(og, 'left');
    expect(gaps.start).toBeCloseTo(300, 6);
    expect(og.cutout.length).toBe(4);
  });

  it('flags overlap and outside', () => {
    const lvl = room();
    const w = lvl.walls[0];
    lvl.openings.push(createOpening('door', 'single-swing', w.id, 600, { tag: 'D1' }));
    lvl.openings.push(createOpening('window', 'sliding-2', w.id, 900, { tag: 'W1', sill: 0 }));
    lvl.openings.push(createOpening('door', 'single-swing', w.id, 100, { tag: 'D2' }));
    const gs = openingGeoms(lvl);
    expect(gs.get(lvl.openings[1].id)!.issue).toBe('overlap');
    expect(gs.get(lvl.openings[2].id)!.issue).toBe('outside');
  });

  it('openings move with wall splits', () => {
    const lvl = room();
    const w = lvl.walls[0];
    lvl.openings.push(createOpening('door', 'single-swing', w.id, 2500, { tag: 'D1' }));
    splitWall(lvl, w.id, { x: 1500, y: -50 });
    expect(lvl.openings[0].wallId).not.toBe(w.id);
    expect(lvl.openings[0].offset).toBe(950);
  });

  it('cut plane decides gap vs dashed', () => {
    const d = createOpening('door', 'single-swing', 'w', 0, { tag: 'D1' });
    const high = createOpening('window', 'fixed', 'w', 0, { tag: 'W1', sill: 1500, height: 600 });
    expect(isCutByPlane(d, 1200)).toBe(true);
    expect(isCutByPlane(high, 1200)).toBe(false);
  });

  it('openings do not break room detection and plan subtracts the cut', () => {
    const lvl = room();
    lvl.openings.push(createOpening('door', 'single-swing', lvl.walls[0].id, 1000, { tag: 'D1' }));
    expect(detectRooms(lvl).length).toBe(1);
    const prj = createProject('p');
    prj.levels[0] = lvl;
    const d = buildPlanDrawing(prj, lvl, { scale: 50, showHatch: true });
    expect(d.prims.some((p) => p.t === 'arc' && p.id === lvl.openings[0].id)).toBe(true);
  });

  it('tags auto-number and clamp keeps openings inside', () => {
    const lvl = room();
    lvl.openings.push(createOpening('door', 'single-swing', lvl.walls[0].id, 1000, { tag: 'D1' }));
    lvl.openings.push(createOpening('door', 'single-swing', lvl.walls[1].id, 1000, { tag: 'D4' }));
    expect(nextTag(lvl, 'D')).toBe('D5');
    expect(nextTag(lvl, 'W')).toBe('W1');
    const g = wallGeometryOf(lvl).walls.get(lvl.walls[0].id)!;
    expect(clampOffset(g, 800, 0)).toBe(450);
  });

  it('room tag reads 12.00 m²', () => {
    const lvl = room();
    lvl.rooms.push(createRoom({ x: 1500, y: 2000 }, 'ห้องนอน', 'bedroom'));
    const prj = createProject('p');
    const lines = roomLabelLines(prj, resolveRoom(lvl, lvl.rooms[0]), lvl);
    expect(lines[1]).toBe('12.00 m²');
    expect(lines[2]).toContain('±0.00');
  });
});
