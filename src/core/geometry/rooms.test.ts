import { describe, expect, it } from 'vitest';
import { createLevel, createRoom } from '../model/factory';
import { addWall, type WallProps } from './wallGraph';
import { detectRooms, resolveRoom, roomAt } from './rooms';

const props = (t = 100): WallProps => ({
  thickness: t, height: 'level', baseOffset: 0, kind: 'interior', presetId: 'brick-half',
  finishLeft: { materialId: 'm' }, finishRight: { materialId: 'm' }, layerId: 'l',
});

function rect(level: ReturnType<typeof createLevel>, x0: number, y0: number, x1: number, y1: number, t = 100) {
  const p = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  for (let i = 0; i < 4; i++) addWall(level, p[i], p[(i + 1) % 4], props(t));
}

describe('room detection', () => {
  it('3000×4000 clear room → 12.00 m²', () => {
    const lvl = createLevel('L1');
    rect(lvl, -50, -50, 3050, 4050);
    const regions = detectRooms(lvl);
    expect(regions.length).toBe(1);
    expect((regions[0].area / 1e6).toFixed(2)).toBe('12.00');
    lvl.rooms.push(createRoom({ x: 1500, y: 2000 }, 'Bed', 'bedroom'));
    const r = resolveRoom(lvl, lvl.rooms[0]);
    expect((r.area / 1e6).toFixed(2)).toBe('12.00');
    expect(r.perimeter).toBe(14000);
  });

  it('two rooms sharing a wall', () => {
    const lvl = createLevel('L1');
    rect(lvl, 0, 0, 3000, 3000);
    rect(lvl, 3000, 0, 5000, 3000);
    expect(lvl.walls.length).toBe(7);
    const regions = detectRooms(lvl);
    expect(regions.length).toBe(2);
    const areas = regions.map((r) => Math.round(r.area / 1e4) / 100).sort();
    expect(areas).toEqual([1.9 * 2.9, 2.9 * 2.9].map((a) => Math.round(a * 100) / 100).sort());
  });

  it('room data survives wall edits via seed', () => {
    const lvl = createLevel('L1');
    rect(lvl, -50, -50, 3050, 4050);
    lvl.rooms.push(createRoom({ x: 1500, y: 2000 }, 'Bed', 'bedroom'));
    lvl.nodes.forEach((n) => {
      if (n.x > 3000) n.x += 500;
    });
    const r = roomAt(lvl, { x: 1500, y: 2000 });
    expect(r?.room.name).toBe('Bed');
    expect((r!.area / 1e6).toFixed(2)).toBe('14.00');
  });

  it('open walls → no room', () => {
    const lvl = createLevel('L1');
    addWall(lvl, { x: 0, y: 0 }, { x: 3000, y: 0 }, props());
    addWall(lvl, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, props());
    expect(detectRooms(lvl).length).toBe(0);
  });
});
