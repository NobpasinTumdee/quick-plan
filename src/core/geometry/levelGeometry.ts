import type { Level, WallNode, Wall, Opening } from '../model/types';
import { computeWallGeometry, type WallGeometry } from './wallJoins';

const cache = new WeakMap<Wall[], WeakMap<WallNode[], WallGeometry>>();

/** Memoised wall geometry (immer structural sharing keeps arrays stable when untouched). */
export function wallGeometryOf(level: Pick<Level, 'nodes' | 'walls'>): WallGeometry {
  let inner = cache.get(level.walls);
  if (!inner) {
    inner = new WeakMap();
    cache.set(level.walls, inner);
  }
  let g = inner.get(level.nodes);
  if (!g) {
    g = computeWallGeometry(level.nodes, level.walls);
    inner.set(level.nodes, g);
  }
  return g;
}

export type { Opening };
