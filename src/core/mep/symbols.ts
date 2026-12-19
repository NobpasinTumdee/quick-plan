import type { Level, MepKind, MepPoint, Project, Vec2, Wire } from '../model/types';
import type { Prim2D, LineStyle } from '../projection/prim';

export type MepGroup = 'power' | 'lighting' | 'comm' | 'hvac' | 'plumbing';

export const MEP_GROUPS: { id: MepGroup; kinds: MepKind[] }[] = [
  { id: 'power', kinds: ['outlet', 'outlet-usb', 'outlet-wp', 'outlet-ac', 'outlet-heater', 'outlet-curtain', 'db'] },
  { id: 'lighting', kinds: ['switch-1', 'switch-2', 'switch-3', 'switch-2way', 'dimmer', 'light-ceiling', 'downlight', 'cove-light', 'wall-light', 'reading-light', 'night-light', 'wardrobe-light', 'ceiling-fan'] },
  { id: 'comm', kinds: ['tv', 'lan', 'wifi', 'cctv', 'smoke'] },
  { id: 'hvac', kinds: ['ac-indoor', 'ac-outdoor', 'exhaust-fan', 'vent'] },
  { id: 'plumbing', kinds: ['water-cold', 'water-hot', 'waste', 'floor-drain', 'water-heater'] },
];
export const ALL_MEP_KINDS: MepKind[] = MEP_GROUPS.flatMap((g) => g.kinds);
export const mepGroupOf = (k: MepKind): MepGroup => MEP_GROUPS.find((g) => g.kinds.includes(k))?.id ?? 'power';

/** Ceiling-mounted kinds (no wall snap, drawn in the RCP). */
export const CEILING_KINDS: MepKind[] = ['light-ceiling', 'downlight', 'cove-light', 'ceiling-fan', 'exhaust-fan', 'smoke', 'wifi', 'cctv'];
export const FLOOR_KINDS: MepKind[] = ['floor-drain', 'waste'];
export const isWallKind = (k: MepKind) => !CEILING_KINDS.includes(k) && !FLOOR_KINDS.includes(k);
export const isSwitchKind = (k: MepKind) => k.startsWith('switch') || k === 'dimmer';
export const isLightKind = (k: MepKind) => ['light-ceiling', 'downlight', 'cove-light', 'wall-light', 'reading-light', 'night-light', 'wardrobe-light', 'ceiling-fan', 'exhaust-fan'].includes(k);

const LW: LineStyle = { lw: 0.25 };
const THIN: LineStyle = { lw: 0.18 };
const TXT = 1.5;

/**
 * Plan symbol of one MEP point. Symbols are drawn at a fixed paper size (radius 1.6 mm), in the
 * point's local frame: +y points away from the wall into the room.
 */
export function mepSymbol(m: Pick<MepPoint, 'kind' | 'x' | 'y' | 'rotation' | 'params'> & { id?: string }, scale: number, layer?: string): Prim2D[] {
  const u = 1.6 * scale;
  const out: Prim2D[] = [];
  const ang = (m.rotation * Math.PI) / 180;
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const P = (x: number, y: number): Vec2 => ({ x: m.x + x * c - y * s, y: m.y + x * s + y * c });
  const base = { id: m.id, layer };
  const line = (a: [number, number], b: [number, number], st = LW) => out.push({ ...base, t: 'line', a: P(a[0] * u, a[1] * u), b: P(b[0] * u, b[1] * u), s: st });
  const circle = (x: number, y: number, r: number, fill?: string, st: LineStyle | undefined = LW) => out.push({ ...base, t: 'circle', c: P(x * u, y * u), r: r * u, s: st, fill: { color: fill ?? 'paper' } });
  const poly = (pts: [number, number][], fill?: string) => out.push({ ...base, t: 'polygon', rings: [pts.map(([x, y]) => P(x * u, y * u))], s: LW, fill: { color: fill ?? 'paper' } });
  const text = (x: number, y: number, t: string, size = TXT) => out.push({ ...base, t: 'text', p: P(x * u, y * u), text: t, size, rot: 0, anchor: 'middle', baseline: 'middle' });
  /** half disc against the wall (outlet family) */
  const halfDisc = (fill?: string) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 10; i++) pts.push([Math.cos((Math.PI * i) / 10), Math.sin((Math.PI * i) / 10)]);
    poly(pts, fill);
  };
  const box = (w: number, h: number, y0 = 0, fill?: string) => poly([[-w / 2, y0], [w / 2, y0], [w / 2, y0 + h], [-w / 2, y0 + h]], fill);
  const gangTicks = (n: number, y: number) => {
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.35;
      line([x, y], [x, y + 0.45]);
    }
  };

  switch (m.kind) {
    case 'outlet':
    case 'outlet-usb':
    case 'outlet-wp':
    case 'outlet-ac':
    case 'outlet-heater':
    case 'outlet-curtain': {
      halfDisc(m.kind === 'outlet-wp' ? 'ink' : undefined);
      const g = Number(m.params.gang ?? 1);
      if (m.kind === 'outlet' || m.kind === 'outlet-usb') gangTicks(g, 1.05);
      const lbl = { 'outlet-usb': 'USB', 'outlet-wp': 'WP', 'outlet-ac': 'AC', 'outlet-heater': 'WH', 'outlet-curtain': 'M' }[m.kind as string];
      if (lbl) text(0, 1.9, lbl, 1.3);
      if (m.params.usb && m.kind === 'outlet') text(0, 2.0, 'USB', 1.2);
      break;
    }
    case 'tv':
    case 'lan':
      box(1.8, 1.2, 0);
      text(0, 0.6, m.kind === 'tv' ? 'TV' : 'LAN', 1.2);
      break;
    case 'switch-1':
    case 'switch-2':
    case 'switch-3':
    case 'switch-2way':
    case 'dimmer': {
      circle(0, 1, 0.38, 'ink');
      line([0, 1], [0.9, 1.9]);
      const n = m.kind === 'switch-2' ? 2 : m.kind === 'switch-3' ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const t = 0.55 + i * 0.22;
        line([0.9 * t, 1 + 0.9 * t], [0.9 * t + 0.35, 1 + 0.9 * t - 0.35]);
      }
      if (m.kind === 'switch-2way') line([0, 1], [-0.9, 0.1]);
      if (m.kind === 'dimmer') text(-0.8, 1.5, 'D', 1.3);
      break;
    }
    case 'light-ceiling':
      circle(0, 0, 1);
      line([-0.707, -0.707], [0.707, 0.707]);
      line([-0.707, 0.707], [0.707, -0.707]);
      break;
    case 'downlight':
      circle(0, 0, 0.7);
      circle(0, 0, 0.25, 'ink', undefined);
      break;
    case 'cove-light':
      box(2.4, 0.5, -0.25);
      line([-1.2, 0], [1.2, 0], { lw: 0.18, dash: 'dashed' });
      break;
    case 'wardrobe-light':
      circle(0, 0.8, 0.5);
      line([-0.35, 0.45], [0.35, 1.15], THIN);
      line([-0.35, 1.15], [0.35, 0.45], THIN);
      break;
    case 'wall-light':
    case 'reading-light':
    case 'night-light':
      halfDisc();
      line([-0.707, 0], [0, 1], THIN);
      line([0.707, 0], [0, 1], THIN);
      if (m.kind !== 'wall-light') text(0, 1.8, m.kind === 'reading-light' ? 'R' : 'N', 1.3);
      break;
    case 'ceiling-fan':
      circle(0, 0, 0.35);
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + Math.PI / 4;
        line([Math.cos(a) * 0.35, Math.sin(a) * 0.35], [Math.cos(a) * 1.4, Math.sin(a) * 1.4]);
      }
      out.push({ ...base, t: 'circle', c: P(0, 0), r: 1.5 * u, s: { lw: 0.13, dash: 'dashed' } });
      break;
    case 'exhaust-fan':
      box(2, 2, -1);
      circle(0, 0, 0.75);
      for (let k = 0; k < 3; k++) {
        const a = (k * 2 * Math.PI) / 3;
        line([0, 0], [Math.cos(a) * 0.75, Math.sin(a) * 0.75], THIN);
      }
      break;
    case 'smoke':
      circle(0, 0, 0.9);
      text(0, 0, 'SD', 1.2);
      break;
    case 'wifi':
      circle(0, 0, 0.9);
      text(0, 0, 'AP', 1.2);
      break;
    case 'cctv':
      poly([[-0.8, -0.6], [0.8, -0.6], [0, 0.9]]);
      text(0, -0.05, 'C', 1.1);
      break;
    case 'db':
      box(2.4, 1, 0);
      poly([[-1.2, 0], [1.2, 0], [1.2, 1]], 'ink');
      text(0, 1.7, 'DB', 1.3);
      break;
    case 'ac-indoor': {
      // drawn at true size (model mm), wall-hung split unit 900 × 220
      const w = Number(m.params.w ?? 900) / u,
        d = 220 / u;
      box(w, d, 0);
      line([0, d], [0, d + 1.5]);
      line([-0.4, d + 1.0], [0, d + 1.5]);
      line([0.4, d + 1.0], [0, d + 1.5]);
      text(0, d / 2, 'AC', 1.3);
      break;
    }
    case 'ac-outdoor': {
      const w = 800 / u,
        d = 300 / u;
      box(w, d, 0);
      circle(0, d / 2, Math.min(d, w) * 0.38);
      break;
    }
    case 'vent':
      circle(0, 0.9, 0.9);
      text(0, 0.9, 'V', 1.2);
      break;
    case 'water-cold':
    case 'water-hot':
      circle(0, 0.9, 0.7, m.kind === 'water-hot' ? 'ink' : undefined);
      out.push({ ...base, t: 'text', p: P(0, 0.9 * u), text: m.kind === 'water-hot' ? 'H' : 'C', size: 1.1, rot: 0, anchor: 'middle', baseline: 'middle', color: m.kind === 'water-hot' ? 'paper' : undefined });
      break;
    case 'water-heater':
      box(1.6, 2.2, 0);
      text(0, 1.1, 'WH', 1.2);
      break;
    case 'waste':
      circle(0, 0, 0.8);
      poly(
        Array.from({ length: 11 }, (_, i): [number, number] => [Math.cos(Math.PI + (Math.PI * i) / 10) * 0.8, Math.sin(Math.PI + (Math.PI * i) / 10) * 0.8]),
        'ink',
      );
      break;
    case 'floor-drain':
      box(1.8, 1.8, -0.9);
      circle(0, 0, 0.6);
      line([-0.6, 0], [0.6, 0], THIN);
      line([0, -0.6], [0, 0.6], THIN);
      break;
  }
  return out;
}

/** Points on a circular arc between two points; bulge = tan(sweep/4) as in DXF (sign = side). */
export function bulgeArc(a: Vec2, b: Vec2, bulge: number, segments = 16): Vec2[] {
  if (Math.abs(bulge) < 1e-6) return [a, b];
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return [a, b];
  const theta = 4 * Math.atan(bulge);
  const r = chord / (2 * Math.sin(theta / 2));
  // centre: from chord midpoint along the left normal by r·cos(theta/2)
  const mx = (a.x + b.x) / 2,
    my = (a.y + b.y) / 2;
  const nx = -dy / chord,
    ny = dx / chord;
  const h = r * Math.cos(theta / 2);
  const cx = mx + nx * h,
    cy = my + ny * h;
  const R = Math.hypot(a.x - cx, a.y - cy);
  const a0 = Math.atan2(a.y - cy, a.x - cx);
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = a0 + (theta * i) / segments;
    pts.push({ x: cx + R * Math.cos(t), y: cy + R * Math.sin(t) });
  }
  pts[segments] = { ...b };
  return pts;
}

/** Sagitta-height point of a wire (for the bulge handle). */
export function wireMid(a: Vec2, b: Vec2, bulge: number): Vec2 {
  const pts = bulgeArc(a, b, bulge, 2);
  return pts[1] ?? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Bulge that makes the arc pass through `p` (inverse of wireMid). */
export function bulgeThrough(a: Vec2, b: Vec2, p: Vec2): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1) return 0;
  // signed sagitta: distance of p from the chord along the left normal
  const sag = ((p.x - a.x) * -dy + (p.y - a.y) * dx) / chord;
  // a positive bulge sweeps CCW with the centre on the left, so the arc itself lies on the right
  return Math.max(-1, Math.min(1, (-2 * sag) / chord));
}

export function wirePrims(level: Level, scale: number, layer = 'E-LITE'): Prim2D[] {
  const out: Prim2D[] = [];
  const pts = new Map(level.mep.map((m) => [m.id, m]));
  for (const w of level.wires) {
    const a = pts.get(w.from),
      b = pts.get(w.to);
    if (!a || !b) continue;
    out.push({ t: 'polyline', id: w.id, layer, pts: bulgeArc(a, b, w.bulge), s: { lw: 0.18, dash: 'dashed' } });
    void scale;
  }
  return out;
}

export function newWire(id: string, from: string, to: string, bulge = 0.35): Wire {
  return { id, from, to, bulge };
}

/** Plan MEP prims for a level (wall + floor kinds; ceiling kinds too unless `skipCeiling`). */
export function planMepPrims(p: Project, level: Level, scale: number, layerCode: (id: string) => string, opts: { skipCeiling?: boolean } = {}): Prim2D[] {
  const out: Prim2D[] = [];
  for (const m of level.mep) {
    if (opts.skipCeiling && CEILING_KINDS.includes(m.kind)) continue;
    out.push(...mepSymbol(m, scale, layerCode(m.layerId)));
  }
  void p;
  return out;
}

// ---------- legend ----------
export interface Legend {
  prims: Prim2D[];
  /** model-space size at the given scale */
  w: number;
  h: number;
}

/** Symbol legend of the kinds actually used (in group order), laid out top-down from (x, y). */
export function buildLegend(kinds: Iterable<MepKind>, label: (k: MepKind) => string, scale: number, origin: Vec2 = { x: 0, y: 0 }, title = ''): Legend {
  const used = new Set(kinds);
  const list = ALL_MEP_KINDS.filter((k) => used.has(k));
  const row = 6 * scale;
  const out: Prim2D[] = [];
  let y = origin.y;
  if (title) {
    out.push({ t: 'text', p: { x: origin.x, y }, text: title, size: 2.5, rot: 0, anchor: 'start', baseline: 'top', bold: true });
    y += row;
  }
  const colW = 60 * scale;
  for (const k of list) {
    const cy = y + row / 2;
    // legend symbols are drawn with the wall below them (rotation 180 flips +y to point up in the
    // y-down sheet frame) so they read like the plan
    const sym = mepSymbol({ kind: k, x: origin.x + 4 * scale, y: cy + (isWallKind(k) ? 1.2 * scale : 0), rotation: 180, params: { gang: 1 } }, scale * (k === 'ac-indoor' || k === 'ac-outdoor' ? 0.6 : 1));
    out.push(...sym);
    out.push({ t: 'text', p: { x: origin.x + 10 * scale, y: cy }, text: label(k), size: 2, rot: 0, anchor: 'start', baseline: 'middle' });
    y += row;
  }
  return { prims: out, w: colW, h: y - origin.y };
}

/** wall direction under p → MEP rotation facing into the room (`side` = which face) */
export function rotationFacing(wallDir: Vec2, side: 1 | -1): number {
  // local +y must point along the face normal: n = left normal × side
  const n = { x: -wallDir.y * side, y: wallDir.x * side };
  return Math.round(((Math.atan2(n.y, n.x) * 180) / Math.PI - 90 + 360) % 360);
}

