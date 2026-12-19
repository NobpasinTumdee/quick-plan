import { describe, expect, it, beforeEach } from 'vitest';
import { useDoc } from './docStore';
import { createProject } from '../core/model/factory';
import { addWall } from '../core/geometry/wallGraph';
import type { WallProps } from '../core/geometry/wallGraph';

const props: WallProps = {
  thickness: 100, height: 'level', baseOffset: 0, kind: 'interior', presetId: 'brick-half',
  finishLeft: { materialId: 'mat-paint-white' }, finishRight: { materialId: 'mat-paint-white' }, layerId: 'layer-A-WALL',
};

describe('docStore history', () => {
  beforeEach(() => useDoc.getState().load(createProject('t')));

  it('50 undo/redo steps restore exact states', () => {
    const s = useDoc.getState;
    const snapshots = [s().doc];
    for (let i = 0; i < 50; i++) {
      s().apply({ label: 'wall', run: (d) => void addWall(d.levels[0], { x: i * 1000, y: 0 }, { x: i * 1000, y: 3000 }, props) });
      snapshots.push(s().doc);
    }
    expect(s().doc!.levels[0].walls.length).toBe(50);
    for (let i = 50; i > 0; i--) {
      s().undo();
      expect(s().doc).toEqual(snapshots[i - 1]);
    }
    expect(s().doc!.levels[0].walls.length).toBe(0);
    for (let i = 1; i <= 50; i++) {
      s().redo();
      expect(s().doc!.levels[0].walls).toEqual(snapshots[i]!.levels[0].walls);
    }
  });

  it('transaction = one step; cancel reverts', () => {
    const s = useDoc.getState;
    s().apply({ label: 'w', run: (d) => void addWall(d.levels[0], { x: 0, y: 0 }, { x: 1000, y: 0 }, props) });
    const before = s().doc;
    s().begin('drag');
    for (let i = 1; i <= 20; i++) s().apply({ label: 'm', run: (d) => void (d.levels[0].nodes[1].x = 1000 + i * 10) });
    s().commit();
    expect(s().doc!.levels[0].nodes[1].x).toBe(1200);
    expect(s().past.length).toBe(2);
    s().undo();
    expect(s().doc!.levels[0].nodes).toEqual(before!.levels[0].nodes);
    s().begin('drag2');
    s().apply({ label: 'm', run: (d) => void (d.levels[0].nodes[1].x = 5) });
    s().cancel();
    expect(s().doc!.levels[0].nodes).toEqual(before!.levels[0].nodes);
  });

  it('new edit clears redo stack; limit 200', () => {
    const s = useDoc.getState;
    for (let i = 0; i < 210; i++) s().apply({ label: 'n', run: (d) => void (d.name = 'n' + i) });
    expect(s().past.length).toBe(200);
    s().undo();
    expect(s().future.length).toBe(1);
    s().apply({ label: 'x', run: (d) => void (d.name = 'x') });
    expect(s().future.length).toBe(0);
  });
});
