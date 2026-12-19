import type { HatchId, Id, Vec2 } from '../model/types';

/** Dash patterns (lengths in paper mm). */
export type DashKind = 'hidden' | 'center' | 'dashed' | 'dot' | 'phantom';

export const DASHES: Record<DashKind, number[]> = {
  hidden: [2, 1],
  dashed: [3, 1.5],
  center: [6, 1, 1, 1],
  dot: [0.3, 1],
  phantom: [6, 1, 1, 1, 1, 1],
};

/** Line style. `lw` is the line weight in paper millimetres (ISO 128). */
export interface LineStyle {
  lw: number;
  dash?: DashKind;
  /** 'ink' (default), 'muted', 'warn', 'accent' or a hex colour */
  color?: string;
}

export interface FillSpec {
  /** 'paper' | 'ink' | hex colour */
  color: string;
  opacity?: number;
  hatch?: HatchId;
  hatchAngle?: number;
  /** hatch scale multiplier (1 = default pattern size in paper mm) */
  hatchScale?: number;
}

interface Base {
  /** entity id (wall/opening/item/annotation …) for hit-testing & highlight */
  id?: Id;
  /** layer code, e.g. A-WALL */
  layer?: string;
}

export type Prim2D =
  | (Base & { t: 'line'; a: Vec2; b: Vec2; s: LineStyle })
  | (Base & { t: 'polyline'; pts: Vec2[]; closed?: boolean; s: LineStyle })
  | (Base & { t: 'polygon'; rings: Vec2[][]; s?: LineStyle; fill?: FillSpec })
  | (Base & { t: 'arc'; c: Vec2; r: number; a0: number; a1: number; s: LineStyle })
  | (Base & { t: 'circle'; c: Vec2; r: number; s?: LineStyle; fill?: FillSpec })
  | (Base & {
      t: 'text';
      p: Vec2;
      text: string;
      /** paper mm */
      size: number;
      /** degrees CCW */
      rot: number;
      anchor: 'start' | 'middle' | 'end';
      baseline: 'bottom' | 'middle' | 'top';
      bold?: boolean;
      color?: string;
      /** draw a paper-coloured box behind the text */
      halo?: boolean;
    });

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ViewDrawing {
  prims: Prim2D[];
  bounds: Bounds;
}

export function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function extendBounds(b: Bounds, p: Vec2): void {
  if (p.x < b.minX) b.minX = p.x;
  if (p.y < b.minY) b.minY = p.y;
  if (p.x > b.maxX) b.maxX = p.x;
  if (p.y > b.maxY) b.maxY = p.y;
}

export function primsBounds(prims: Prim2D[], scale = 50): Bounds {
  const b = emptyBounds();
  for (const p of prims) {
    switch (p.t) {
      case 'line':
        extendBounds(b, p.a);
        extendBounds(b, p.b);
        break;
      case 'polyline':
        p.pts.forEach((q) => extendBounds(b, q));
        break;
      case 'polygon':
        p.rings.forEach((r) => r.forEach((q) => extendBounds(b, q)));
        break;
      case 'arc':
      case 'circle':
        extendBounds(b, { x: p.c.x - p.r, y: p.c.y - p.r });
        extendBounds(b, { x: p.c.x + p.r, y: p.c.y + p.r });
        break;
      case 'text': {
        const h = p.size * scale;
        const w = h * 0.6 * p.text.length;
        extendBounds(b, { x: p.p.x - w, y: p.p.y - h });
        extendBounds(b, { x: p.p.x + w, y: p.p.y + h });
        break;
      }
    }
  }
  return b;
}

/** Standard line weights (paper mm). */
export const LW = {
  cutExterior: 0.7,
  cutInterior: 0.5,
  visible: 0.3,
  visibleThin: 0.25,
  furniture: 0.18,
  hatch: 0.13,
  dim: 0.15,
  hidden: 0.18,
  center: 0.13,
} as const;
