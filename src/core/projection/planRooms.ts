import type { Level, Project, Room } from '../model/types';
import { resolveRooms, type ResolvedRoom } from '../geometry/rooms';
import { bbox } from '../geometry/polygon';
import { clipSegmentToRings } from '../geometry/clip';
import { rotate } from '../geometry/vec';
import { formatLevel } from '../units/format';
import type { Prim2D } from './prim';
import { LW } from './prim';

/** Floor-finish code: F01, F02… by order of floor materials in the project. */
export function floorCode(project: Project, materialId: string): string {
  const floors = project.materials.filter((m) => m.category === 'floor');
  const i = floors.findIndex((m) => m.id === materialId);
  const m = project.materials.find((x) => x.id === materialId);
  return m?.code || (i >= 0 ? `F${String(i + 1).padStart(2, '0')}` : 'F--');
}

export function roomLabelLines(project: Project, r: ResolvedRoom, level: Level): string[] {
  return [
    r.room.name,
    `${(r.area / 1e6).toFixed(2)} m²`,
    `▽ ${formatLevel(level.elevation + r.room.floorOffset)} · ${floorCode(project, r.room.floorMaterialId)}`,
  ];
}

export function planRoomPrims(project: Project, level: Level, opts: { scale: number; patterns: boolean }): Prim2D[] {
  const prims: Prim2D[] = [];
  for (const r of resolveRooms(level)) {
    if (!r.rings) continue;
    if (opts.patterns && r.room.floorPattern) prims.push(...floorPatternPrims(r.room, r.rings));
    prims.push(...roomTagPrims(project, r, level, opts.scale));
  }
  return prims;
}

export function roomTagPrims(project: Project, r: ResolvedRoom, level: Level, scale: number): Prim2D[] {
  const [name, area, lvl] = roomLabelLines(project, r, level);
  const c = r.center;
  const k = scale;
  return [
    { t: 'text', p: { x: c.x, y: c.y + 3.6 * k }, text: name, size: 3, rot: 0, anchor: 'middle', baseline: 'bottom', bold: true, id: r.room.id, layer: 'A-ANNO', halo: true },
    { t: 'text', p: { x: c.x, y: c.y + 0.3 * k }, text: area, size: 2.5, rot: 0, anchor: 'middle', baseline: 'bottom', id: r.room.id, layer: 'A-ANNO', halo: true },
    { t: 'text', p: { x: c.x, y: c.y - 2.9 * k }, text: lvl, size: 2, rot: 0, anchor: 'middle', baseline: 'bottom', id: r.room.id, layer: 'A-ANNO', halo: true },
  ];
}

function floorPatternPrims(room: Room, rings: ReturnType<typeof resolveRooms>[number]['rings'] & object): Prim2D[] {
  const fp = room.floorPattern!;
  const out: Prim2D[] = [];
  const b = bbox(rings[0]);
  const o = fp.origin;
  const diag = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) + Math.max(fp.tileW, fp.tileH) * 2;
  const cx = (b.minX + b.maxX) / 2,
    cy = (b.minY + b.maxY) / 2;
  const families: [number, number][] = [
    [fp.tileW, 0],
    [fp.tileH, 90],
  ];
  for (const [step, extra] of families) {
    if (step < 20) continue;
    const ang = fp.angle + extra;
    // lines perpendicular to direction `ang`, spaced `step`, passing through origin offsets
    const dir = rotate({ x: 0, y: 1 }, ang);
    const nrm = rotate({ x: 1, y: 0 }, ang);
    const base = (cx - o.x) * nrm.x + (cy - o.y) * nrm.y;
    const k0 = Math.floor((base - diag / 2) / step);
    const k1 = Math.ceil((base + diag / 2) / step);
    for (let k = k0; k <= k1 && k - k0 < 2000; k++) {
      const pc = { x: o.x + nrm.x * k * step, y: o.y + nrm.y * k * step };
      // move pc close to bbox centre along dir
      const along = (cx - pc.x) * dir.x + (cy - pc.y) * dir.y;
      const m = { x: pc.x + dir.x * along, y: pc.y + dir.y * along };
      const a = { x: m.x - dir.x * diag, y: m.y - dir.y * diag };
      const bb = { x: m.x + dir.x * diag, y: m.y + dir.y * diag };
      for (const [p, q] of clipSegmentToRings(a, bb, rings)) out.push({ t: 'line', a: p, b: q, s: { lw: LW.hatch, color: 'hatch' }, layer: 'A-FLOR' });
    }
  }
  return out;
}
