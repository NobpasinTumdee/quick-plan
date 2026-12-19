import type { Id, Level, Project, Vec2, Wall } from '../core/model/types';
import { addWall, connectNodeToWalls, deleteWalls, mergeCoincidentNodes, type WallProps } from '../core/geometry/wallGraph';
import { layerId } from '../core/model/defaults';
import { apply, findLevel } from './docStore';
import { useUi } from './uiStore';
import { perp, norm, sub, mul, add, cross } from '../core/geometry/vec';

export function activeLevel(d: Project): Level {
  return findLevel(d, useUi.getState().levelId ?? d.levels[0].id);
}

export function wallPropsFromPreset(doc: Project, presetId: string, thickness?: number): WallProps {
  const preset = doc.settings.wallPresets.find((p) => p.id === presetId) ?? doc.settings.wallPresets[0];
  return {
    thickness: thickness ?? preset.thickness,
    height: 'level',
    baseOffset: 0,
    kind: preset.kind,
    presetId: preset.id,
    finishLeft: { materialId: 'mat-paint-white' },
    finishRight: { materialId: 'mat-paint-white' },
    layerId: layerId('A-WALL'),
  };
}

export function cmdAddWallChain(points: Vec2[], closed: boolean, props: WallProps): void {
  apply('wall', (d) => {
    const lvl = activeLevel(d);
    const n = points.length;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      addWall(lvl, points[i], points[(i + 1) % n], props, { splitCross: d.settings.splitOnCross });
    }
    mergeCoincidentNodes(lvl);
  });
}

export function cmdDeleteWalls(ids: Id[]): void {
  apply('delete', (d) => deleteWalls(activeLevel(d), ids));
}

export function finishNodeDrag(lvl: Level, nodeIds: Id[]): void {
  for (const id of nodeIds) connectNodeToWalls(lvl, id);
  mergeCoincidentNodes(lvl);
}

/**
 * Change wall thickness keeping a face: shift the centreline by Δt/2 when the end nodes can move without
 * distorting other walls (free ends, or other walls perpendicular to this one).
 */
export function cmdSetWallThickness(wallIds: Id[], thickness: number, keep: 'center' | 'left' | 'right'): void {
  apply('thickness', (d) => {
    const lvl = activeLevel(d);
    for (const id of wallIds) {
      const w = lvl.walls.find((x) => x.id === id);
      if (!w) continue;
      const delta = thickness - w.thickness;
      w.thickness = thickness;
      if (keep === 'center' || delta === 0) continue;
      shiftWallCentre(lvl, w, keep === 'left' ? -delta / 2 : delta / 2);
    }
  });
}

function shiftWallCentre(lvl: Level, w: Wall, amount: number): void {
  const a = lvl.nodes.find((n) => n.id === w.a);
  const b = lvl.nodes.find((n) => n.id === w.b);
  if (!a || !b) return;
  const dir = norm(sub(b, a));
  const shift = mul(perp(dir), amount);
  const canMove = (nodeId: Id) =>
    lvl.walls
      .filter((x) => x.id !== w.id && (x.a === nodeId || x.b === nodeId))
      .every((x) => {
        const p = lvl.nodes.find((n) => n.id === x.a)!;
        const q = lvl.nodes.find((n) => n.id === x.b)!;
        const xd = norm(sub(q, p));
        return Math.abs(cross(xd, perp(dir))) < 1e-3; // other wall runs along the shift direction
      });
  if (!canMove(a.id) || !canMove(b.id)) return;
  const na = add(a, shift);
  const nb = add(b, shift);
  a.x = Math.round(na.x);
  a.y = Math.round(na.y);
  b.x = Math.round(nb.x);
  b.y = Math.round(nb.y);
}
