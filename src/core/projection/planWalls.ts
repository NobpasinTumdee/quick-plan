import type { Level, Project, Wall } from '../model/types';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { difference, type Poly, type PolyWithHoles, union } from '../geometry/polygon';
import { projectOnSegment } from '../geometry/vec';
import type { Prim2D } from './prim';
import { LW } from './prim';

export interface WallPlanOptions {
  showHatch: boolean;
  /** extra polygons subtracted from walls (openings), keyed by wall id */
  cutouts?: Map<string, Poly[]>;
}

export function wallMaterialId(project: Project, w: Wall): string {
  const preset = project.settings.wallPresets.find((p) => p.id === w.presetId);
  return preset?.materialId ?? 'mat-brick';
}

export function wallCutHatch(project: Project, w: Wall) {
  const preset = project.settings.wallPresets.find((p) => p.id === w.presetId);
  const mat = project.materials.find((m) => m.id === wallMaterialId(project, w));
  return mat?.cutHatch ?? preset?.cutHatch ?? 'brick';
}

/**
 * Cut walls in plan: walls of the same material are unioned (no seams), filled with the cut hatch,
 * and outlined with 0.70 (exterior) / 0.50 (interior) depending on which wall each outline edge belongs to.
 */
export function planWallPrims(project: Project, level: Level, opts: WallPlanOptions): Prim2D[] {
  const geo = wallGeometryOf(level);
  const groups = new Map<string, { walls: Wall[]; polys: PolyWithHoles[] }>();
  for (const w of level.walls) {
    const g = geo.walls.get(w.id);
    if (!g) continue;
    const key = wallMaterialId(project, w);
    let grp = groups.get(key);
    if (!grp) {
      grp = { walls: [], polys: [] };
      groups.set(key, grp);
    }
    grp.walls.push(w);
    grp.polys.push([g.polygon]);
  }
  for (const f of geo.junctionFills) {
    const w = level.walls.find((x) => x.id === f.wallIds[0]);
    if (!w) continue;
    groups.get(wallMaterialId(project, w))?.polys.push([f.polygon]);
  }

  const prims: Prim2D[] = [];
  const outlines: Prim2D[] = [];
  for (const [matId, grp] of groups) {
    let merged = union(grp.polys);
    if (opts.cutouts?.size) {
      merged = subtractCutouts(merged, grp.walls, opts.cutouts);
    }
    const hatch = wallCutHatch(project, grp.walls[0]);
    for (const rings of merged) {
      prims.push({
        t: 'polygon',
        rings,
        layer: 'A-WALL',
        fill: opts.showHatch ? { color: 'paper', hatch, hatchAngle: 45 } : { color: 'poche' },
        id: undefined,
      });
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % ring.length];
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const owner = nearestWall(level, geo, grp.walls, m);
          const lw = owner && owner.kind === 'exterior' ? LW.cutExterior : LW.cutInterior;
          outlines.push({ t: 'line', a, b, s: { lw }, layer: 'A-WALL' });
        }
      }
    }
    void matId;
  }
  return [...prims, ...mergeOutlineLines(outlines)];
}

function nearestWall(level: Level, geo: ReturnType<typeof wallGeometryOf>, walls: Wall[], p: { x: number; y: number }): Wall | undefined {
  let best: Wall | undefined;
  let bd = Infinity;
  for (const w of walls) {
    const g = geo.walls.get(w.id);
    if (!g) continue;
    for (let i = 0; i < g.polygon.length; i++) {
      const d = projectOnSegment(p, g.polygon[i], g.polygon[(i + 1) % g.polygon.length]).dist;
      if (d < bd) {
        bd = d;
        best = w;
      }
    }
  }
  void level;
  return best;
}

/** Join consecutive collinear outline segments with the same style into single lines. */
function mergeOutlineLines(lines: Prim2D[]): Prim2D[] {
  const out: Prim2D[] = [];
  for (const l of lines) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.t === 'line' &&
      l.t === 'line' &&
      prev.s.lw === l.s.lw &&
      Math.abs(prev.b.x - l.a.x) < 1e-6 &&
      Math.abs(prev.b.y - l.a.y) < 1e-6
    ) {
      const d1 = { x: prev.b.x - prev.a.x, y: prev.b.y - prev.a.y };
      const d2 = { x: l.b.x - l.a.x, y: l.b.y - l.a.y };
      const cr = d1.x * d2.y - d1.y * d2.x;
      if (Math.abs(cr) < 1e-6 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y) && d1.x * d2.x + d1.y * d2.y > 0) {
        prev.b = l.b;
        continue;
      }
    }
    out.push(l);
  }
  return out;
}

function subtractCutouts(merged: PolyWithHoles[], walls: Wall[], cutouts: Map<string, Poly[]>): PolyWithHoles[] {
  const clips: PolyWithHoles[] = [];
  for (const w of walls) for (const c of cutouts.get(w.id) ?? []) clips.push([c]);
  return clips.length ? difference(merged, clips) : merged;
}
