import type { Level, Project } from '../model/types';
import { planWallPrims } from './planWalls';
import type { Prim2D, ViewDrawing } from './prim';
import { primsBounds } from './prim';

export interface PlanOptions {
  scale: number;
  showHatch: boolean;
  /** hidden layer codes */
  hiddenLayers?: Set<string>;
  /** show the storey below faded */
  underLevel?: Level;
}

export function buildPlanDrawing(project: Project, level: Level, opts: PlanOptions): ViewDrawing {
  const prims: Prim2D[] = [];
  prims.push(...planWallPrims(project, level, { showHatch: opts.showHatch }));
  const visible = opts.hiddenLayers ? prims.filter((p) => !p.layer || !opts.hiddenLayers!.has(p.layer)) : prims;
  return { prims: visible, bounds: primsBounds(visible, opts.scale) };
}
