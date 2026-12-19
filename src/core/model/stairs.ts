import type { Level, Stair, Vec2 } from './types';
import type { Prim2D } from '../projection/prim';
import { newId } from './ids';
import { layerId } from './defaults';

/** Ideal riser used when creating a stair (Thai practice ≈ 170–180 mm, limit 200). */
export const IDEAL_RISER = 175;
export const DEFAULT_TREAD = 250;

export interface StairStep {
  /** riser index (1 = first step up) */
  index: number;
  /** tread top height above the level's floor */
  z: number;
  poly: Vec2[];
}

export interface StairGeometry {
  riser: number;
  steps: StairStep[];
  landings: { poly: Vec2[]; z: number }[];
  /** walking line (centre of the flights), start → end */
  path: Vec2[];
  outline: Vec2[][];
  /** total horizontal going of each flight */
  flights: number[];
}

export function createStair(kind: Stair['kind'], origin: Vec2, rotation: number, rise: number, width = 900, over: Partial<Stair> = {}): Stair {
  const riserCount = Math.max(2, Math.ceil(rise / IDEAL_RISER));
  return {
    id: newId('stair'),
    kind,
    origin: { x: Math.round(origin.x), y: Math.round(origin.y) },
    rotation,
    width,
    rise,
    riserCount,
    tread: DEFAULT_TREAD,
    firstFlight: Math.ceil(riserCount / 2),
    landing: width,
    turn: 'left',
    materialId: 'mat-concrete',
    layerId: layerId('A-STRS'),
    ...over,
  };
}

/**
 * Local frame: origin at the centre of the first riser, +x = walking direction of the first flight,
 * +y = left. riserCount risers give riserCount − 1 treads; a landing replaces one tread at the turn.
 */
export function stairGeometry(s: Stair): StairGeometry {
  const riser = s.rise / Math.max(1, s.riserCount);
  const w = s.width;
  const t = s.tread;
  const side = s.turn === 'left' ? 1 : -1;
  const steps: StairStep[] = [];
  const landings: { poly: Vec2[]; z: number }[] = [];
  const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
  const path: Vec2[] = [];
  const flights: number[] = [];
  if (s.kind === 'straight') {
    const n = s.riserCount - 1;
    for (let i = 0; i < n; i++) steps.push({ index: i + 1, z: (i + 1) * riser, poly: rect(i * t, -w / 2, (i + 1) * t, w / 2) });
    path.push({ x: 0, y: 0 }, { x: n * t, y: 0 });
    flights.push(n * t);
  } else {
    const f1 = Math.max(1, Math.min(s.riserCount - 2, s.firstFlight));
    const n1 = f1 - 1;
    const n2 = s.riserCount - f1 - 1;
    const L = Math.max(s.landing, w);
    for (let i = 0; i < n1; i++) steps.push({ index: i + 1, z: (i + 1) * riser, poly: rect(i * t, -w / 2, (i + 1) * t, w / 2) });
    const x1 = n1 * t;
    flights.push(x1);
    if (s.kind === 'L') {
      // landing square, then the second flight turns 90° towards `turn`
      landings.push({ poly: rect(x1, -w / 2, x1 + L, w / 2).map((p) => (side > 0 ? p : p)), z: f1 * riser });
      const cx = x1 + L / 2;
      const yStart = side > 0 ? w / 2 : -w / 2;
      for (let i = 0; i < n2; i++) {
        const a = yStart + side * i * t;
        const b = yStart + side * (i + 1) * t;
        steps.push({ index: f1 + i + 1, z: (f1 + i + 1) * riser, poly: rect(cx - L / 2, Math.min(a, b), cx + L / 2, Math.max(a, b)) });
      }
      path.push({ x: 0, y: 0 }, { x: cx, y: 0 }, { x: cx, y: yStart + side * n2 * t });
      flights.push(n2 * t);
    } else {
      // U: landing across both flights, second flight returns parallel, gap 100 mm
      const gap = 100;
      const off = side * (w + gap);
      const yA = side > 0 ? -w / 2 : w / 2;
      const yB = off + (side > 0 ? w / 2 : -w / 2);
      landings.push({ poly: rect(x1, Math.min(yA, yB), x1 + L, Math.max(yA, yB)), z: f1 * riser });
      for (let i = 0; i < n2; i++) {
        const xa = x1 - i * t;
        steps.push({ index: f1 + i + 1, z: (f1 + i + 1) * riser, poly: rect(xa - t, off - w / 2, xa, off + w / 2) });
      }
      path.push({ x: 0, y: 0 }, { x: x1 + L / 2, y: 0 }, { x: x1 + L / 2, y: off }, { x: x1 - n2 * t, y: off });
      flights.push(n2 * t);
    }
  }
  const T = toWorld(s);
  return {
    riser,
    steps: steps.map((st) => ({ ...st, poly: st.poly.map(T) })),
    landings: landings.map((l) => ({ ...l, poly: l.poly.map(T) })),
    path: path.map(T),
    outline: [...steps.map((st) => st.poly.map(T)), ...landings.map((l) => l.poly.map(T))],
    flights,
  };
}

export function toWorld(s: Pick<Stair, 'origin' | 'rotation'>) {
  const a = (s.rotation * Math.PI) / 180;
  const c = Math.cos(a),
    sn = Math.sin(a);
  return (p: Vec2): Vec2 => ({ x: s.origin.x + p.x * c - p.y * sn, y: s.origin.y + p.x * sn + p.y * c });
}

/** Plan symbol: treads below the cut plane solid, above it dashed, break line, walking line + arrow, UP label. */
export function stairPlanPrims(s: Stair, cutPlane: number, scale: number, upLabel: string, layer = 'A-STRS'): Prim2D[] {
  const g = stairGeometry(s);
  const out: Prim2D[] = [];
  let breakDone = false;
  for (const st of g.steps) {
    const above = st.z > cutPlane;
    out.push({ t: 'polyline', id: s.id, layer, pts: st.poly, closed: true, s: above ? { lw: 0.18, dash: 'hidden' } : { lw: 0.25 } });
    if (above && !breakDone) {
      breakDone = true;
      // diagonal break line across this tread
      const [a, , c] = st.poly;
      const m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
      const d = { x: (c.x - a.x) / 2, y: (c.y - a.y) / 2 };
      const z = 0.12;
      out.push({
        t: 'polyline',
        id: s.id,
        layer,
        pts: [{ x: m.x - d.x, y: m.y - d.y }, { x: m.x - d.x * z + d.y * z, y: m.y - d.y * z - d.x * z }, { x: m.x + d.x * z - d.y * z, y: m.y + d.y * z + d.x * z }, { x: m.x + d.x, y: m.y + d.y }],
        s: { lw: 0.35 },
      });
    }
  }
  for (const l of g.landings) out.push({ t: 'polyline', id: s.id, layer, pts: l.poly, closed: true, s: l.z > cutPlane ? { lw: 0.18, dash: 'hidden' } : { lw: 0.25 } });
  // walking line with arrow head at the top
  out.push({ t: 'polyline', id: s.id, layer, pts: g.path, s: { lw: 0.18 } });
  const n = g.path.length;
  if (n >= 2) {
    const e = g.path[n - 1],
      b = g.path[n - 2];
    const L = Math.hypot(e.x - b.x, e.y - b.y) || 1;
    const u = { x: (e.x - b.x) / L, y: (e.y - b.y) / L };
    const ah = 2.5 * scale;
    out.push({
      t: 'polygon',
      id: s.id,
      layer,
      rings: [[e, { x: e.x - u.x * ah - u.y * ah * 0.35, y: e.y - u.y * ah + u.x * ah * 0.35 }, { x: e.x - u.x * ah + u.y * ah * 0.35, y: e.y - u.y * ah - u.x * ah * 0.35 }]],
      fill: { color: 'ink' },
    });
    out.push({ t: 'circle', id: s.id, layer, c: g.path[0], r: 0.8 * scale, s: { lw: 0.18 }, fill: { color: 'paper' } });
    out.push({ t: 'text', id: s.id, layer, p: { x: g.path[0].x, y: g.path[0].y - 2.2 * scale }, text: `${upLabel} ${s.riserCount}R`, size: 2, rot: 0, anchor: 'middle', baseline: 'top', halo: true });
  }
  return out;
}

export function stairsOf(level: Level): Stair[] {
  return level.stairs;
}
