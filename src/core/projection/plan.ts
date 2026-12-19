import type { Level, Project } from '../model/types';
import { planWallPrims } from './planWalls';
import { openingCutouts, planOpeningPrims } from './planOpenings';
import { planRoomPrims } from './planRooms';
import type { Prim2D, ViewDrawing } from './prim';
import { primsBounds } from './prim';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { stairGeometry } from '../model/stairs';

/** Storey below, faded: wall outlines and stairs as thin muted lines (screen aid, not exported). */
export function underlayPrims(under: Level): Prim2D[] {
  const out: Prim2D[] = [];
  for (const g of wallGeometryOf(under).walls.values()) out.push({ t: 'polyline', pts: g.polygon, closed: true, s: { lw: 0.13, color: 'muted' }, layer: 'REF' });
  for (const st of under.stairs) for (const r of stairGeometry(st).outline) out.push({ t: 'polyline', pts: r, closed: true, s: { lw: 0.13, color: 'muted', dash: 'dot' }, layer: 'REF' });
  return out;
}

export interface PlanOptions {
  scale: number;
  showHatch: boolean;
  /** hidden layer codes */
  hiddenLayers?: Set<string>;
  /** show the storey below faded */
  underLevel?: Level;
  /** omit room tags etc. (thumbnails) */
  noAnnotations?: boolean;
}

type PlanLayerFn = (project: Project, level: Level, opts: PlanOptions) => Prim2D[];
const extraLayers: { order: number; fn: PlanLayerFn }[] = [];
/** Later phases add plan content (furniture, MEP, annotations…) by order (walls = 50). */
export function registerPlanLayer(order: number, fn: PlanLayerFn): void {
  extraLayers.push({ order, fn });
  extraLayers.sort((a, b) => a.order - b.order);
}

export function buildPlanDrawing(project: Project, level: Level, opts: PlanOptions): ViewDrawing {
  const prims: Prim2D[] = [];
  const before = extraLayers.filter((l) => l.order < 50);
  const after = extraLayers.filter((l) => l.order >= 50);
  if (opts.underLevel) prims.push(...underlayPrims(opts.underLevel));
  prims.push(...planRoomPrims(project, level, { scale: opts.scale, patterns: true }).filter((p) => p.layer === 'A-FLOR'));
  for (const l of before) prims.push(...l.fn(project, level, opts));
  prims.push(...planWallPrims(project, level, { showHatch: opts.showHatch, cutouts: openingCutouts(level) }));
  prims.push(...planOpeningPrims(level, { showTags: !opts.noAnnotations, scale: opts.scale }));
  for (const l of after) prims.push(...l.fn(project, level, opts));
  if (!opts.noAnnotations) prims.push(...planRoomPrims(project, level, { scale: opts.scale, patterns: false }));
  const visible = opts.hiddenLayers ? prims.filter((p) => !p.layer || !opts.hiddenLayers!.has(p.layer)) : prims;
  return { prims: visible, bounds: primsBounds(visible.filter((p) => p.t !== 'text'), opts.scale) };
}
