import type { Layer, Vec2 } from '../model/types';
import type { DashKind, Prim2D } from '../projection/prim';
import { DASHES } from '../projection/prim';

/**
 * ASCII DXF R12 (AC1009) writer. Model units = millimetres, y up (same as the plan/view prims).
 * Text heights and dash lengths in prims are paper mm, so they are multiplied by `scale`.
 * Hatches have no R12 entity: they are exploded into lines (optional).
 */
export interface DxfOptions {
  scale: number;
  layers: Pick<Layer, 'code' | 'color'>[];
  hatches?: boolean;
  title?: string;
}

/** AutoCAD Color Index of a few basic colours (1–9) for the LAYER table. */
const ACI: [number, [number, number, number]][] = [
  [1, [255, 0, 0]],
  [2, [255, 255, 0]],
  [3, [0, 255, 0]],
  [4, [0, 255, 255]],
  [5, [0, 0, 255]],
  [6, [255, 0, 255]],
  [7, [255, 255, 255]],
  [8, [128, 128, 128]],
  [9, [192, 192, 192]],
  [30, [255, 127, 0]],
];
export function hexToAci(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 7;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // dark/neutral colours print as black/white (7)
  if (Math.max(...c) - Math.min(...c) < 40) return Math.max(...c) < 160 ? 7 : 9;
  let best = 7,
    bd = Infinity;
  for (const [i, rgb] of ACI) {
    const d = (rgb[0] - c[0]) ** 2 + (rgb[1] - c[1]) ** 2 + (rgb[2] - c[2]) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

const LTYPE: Record<DashKind, string> = { hidden: 'HIDDEN', dashed: 'DASHED', center: 'CENTER', dot: 'DOT', phantom: 'PHANTOM' };

const num = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};
/** DXF layer names: letters, digits, - and _ only. */
export const dxfLayerName = (s: string | undefined) => (s ? s.replace(/[^A-Za-z0-9_-]/g, '_').toUpperCase() : '0');

class W {
  out: string[] = [];
  g(code: number, v: string | number) {
    this.out.push(String(code), typeof v === 'number' ? num(v) : v);
  }
}

/** Parallel hatch lines clipped to rings (even-odd), at `angle` degrees with `spacing`. */
export function hatchLines(rings: Vec2[][], angle: number, spacing: number): [Vec2, Vec2][] {
  if (spacing <= 0) return [];
  const a = (angle * Math.PI) / 180;
  const c = Math.cos(a),
    s = Math.sin(a);
  // rotate into a frame where hatch lines are horizontal
  const rot = (p: Vec2) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c });
  const back = (p: Vec2) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
  const rr = rings.map((r) => r.map(rot));
  let y0 = Infinity,
    y1 = -Infinity;
  for (const r of rr)
    for (const p of r) {
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  const out: [Vec2, Vec2][] = [];
  if (!Number.isFinite(y0) || (y1 - y0) / spacing > 5000) return out;
  for (let y = Math.ceil(y0 / spacing) * spacing; y <= y1; y += spacing) {
    const xs: number[] = [];
    for (const r of rr)
      for (let i = 0; i < r.length; i++) {
        const p = r[i],
          q = r[(i + 1) % r.length];
        if (p.y === q.y) continue;
        if ((y >= p.y && y < q.y) || (y >= q.y && y < p.y)) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
      }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-6) out.push([back({ x: xs[i], y }), back({ x: xs[i + 1], y })]);
  }
  return out;
}

/** paper-mm hatch spacing and angles per pattern */
const HATCH: Record<string, { angles: number[]; spacing: number }> = {
  solid: { angles: [45], spacing: 0.7 },
  brick: { angles: [45], spacing: 1.5 },
  block: { angles: [45, 135], spacing: 2.5 },
  concrete: { angles: [45], spacing: 3 },
  wood: { angles: [0], spacing: 1.5 },
  'tile-grid': { angles: [0, 90], spacing: 6 },
  insulation: { angles: [45, 135], spacing: 1.5 },
  earth: { angles: [45, 135], spacing: 3 },
  glass: { angles: [45], spacing: 4 },
};

export interface DxfStats {
  LINE: number;
  POLYLINE: number;
  CIRCLE: number;
  ARC: number;
  TEXT: number;
}

export function buildDxf(prims: Prim2D[], o: DxfOptions): { text: string; stats: DxfStats } {
  const stats: DxfStats = { LINE: 0, POLYLINE: 0, CIRCLE: 0, ARC: 0, TEXT: 0 };
  const e = new W();
  const used = new Set<string>(['0']);
  const usedLtypes = new Set<DashKind>();
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const ext = (p: Vec2) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  };
  const common = (layer: string | undefined, dash?: DashKind) => {
    const L = dxfLayerName(layer);
    used.add(L);
    e.g(8, L);
    if (dash) {
      usedLtypes.add(dash);
      e.g(6, LTYPE[dash]);
    }
  };
  const line = (a: Vec2, b: Vec2, layer?: string, dash?: DashKind) => {
    e.g(0, 'LINE');
    common(layer, dash);
    e.g(10, a.x);
    e.g(20, a.y);
    e.g(30, 0);
    e.g(11, b.x);
    e.g(21, b.y);
    e.g(31, 0);
    ext(a);
    ext(b);
    stats.LINE++;
  };
  const poly = (pts: Vec2[], closed: boolean, layer?: string, dash?: DashKind) => {
    if (pts.length < 2) return;
    if (pts.length === 2 && !closed) return line(pts[0], pts[1], layer, dash);
    e.g(0, 'POLYLINE');
    common(layer, dash);
    e.g(66, 1);
    e.g(10, 0);
    e.g(20, 0);
    e.g(30, 0);
    e.g(70, closed ? 1 : 0);
    for (const p of pts) {
      e.g(0, 'VERTEX');
      e.g(8, dxfLayerName(layer));
      e.g(10, p.x);
      e.g(20, p.y);
      e.g(30, 0);
      ext(p);
    }
    e.g(0, 'SEQEND');
    e.g(8, dxfLayerName(layer));
    stats.POLYLINE++;
  };

  for (const p of prims) {
    switch (p.t) {
      case 'line':
        line(p.a, p.b, p.layer, p.s.dash);
        break;
      case 'polyline':
        poly(p.pts, !!p.closed, p.layer, p.s.dash);
        break;
      case 'polygon': {
        if (p.s) for (const r of p.rings) poly(r, true, p.layer, p.s.dash);
        const h = p.fill?.hatch && p.fill.hatch !== 'none' ? p.fill.hatch : p.fill?.color === 'ink' ? 'solid' : null;
        if (o.hatches !== false && h && HATCH[h]) {
          const spec = HATCH[h];
          const sp = spec.spacing * o.scale * (p.fill?.hatchScale ?? 1);
          for (const ang of spec.angles) for (const [a, b] of hatchLines(p.rings, ang + (p.fill?.hatchAngle ?? 0), sp)) line(a, b, p.layer);
        }
        break;
      }
      case 'circle':
        if (!p.s && p.fill?.color !== 'ink') break;
        e.g(0, 'CIRCLE');
        common(p.layer, p.s?.dash);
        e.g(10, p.c.x);
        e.g(20, p.c.y);
        e.g(30, 0);
        e.g(40, p.r);
        ext({ x: p.c.x - p.r, y: p.c.y - p.r });
        ext({ x: p.c.x + p.r, y: p.c.y + p.r });
        stats.CIRCLE++;
        break;
      case 'arc':
        e.g(0, 'ARC');
        common(p.layer, p.s.dash);
        e.g(10, p.c.x);
        e.g(20, p.c.y);
        e.g(30, 0);
        e.g(40, p.r);
        e.g(50, ((p.a0 % 360) + 360) % 360);
        e.g(51, ((p.a1 % 360) + 360) % 360);
        ext({ x: p.c.x - p.r, y: p.c.y - p.r });
        ext({ x: p.c.x + p.r, y: p.c.y + p.r });
        stats.ARC++;
        break;
      case 'text': {
        if (!p.text.trim()) break;
        const h = p.size * o.scale;
        const hj = p.anchor === 'start' ? 0 : p.anchor === 'middle' ? 1 : 2;
        const vj = p.baseline === 'bottom' ? 1 : p.baseline === 'middle' ? 2 : 3;
        e.g(0, 'TEXT');
        common(p.layer);
        e.g(10, p.p.x);
        e.g(20, p.p.y);
        e.g(30, 0);
        e.g(40, h);
        e.g(1, p.text.replace(/[\r\n]+/g, ' '));
        if (p.rot) e.g(50, p.rot);
        e.g(7, 'STANDARD');
        e.g(72, hj);
        e.g(11, p.p.x);
        e.g(21, p.p.y);
        e.g(31, 0);
        e.g(73, vj);
        ext(p.p);
        stats.TEXT++;
        break;
      }
    }
  }
  if (!Number.isFinite(minX)) minX = minY = maxX = maxY = 0;

  const d = new W();
  d.g(999, `Quick Plan DXF R12 — units: millimetres${o.title ? ` — ${o.title}` : ''}`);
  // HEADER
  d.g(0, 'SECTION');
  d.g(2, 'HEADER');
  d.g(9, '$ACADVER');
  d.g(1, 'AC1009');
  d.g(9, '$DWGCODEPAGE');
  d.g(3, 'ANSI_874');
  d.g(9, '$INSBASE');
  d.g(10, 0);
  d.g(20, 0);
  d.g(30, 0);
  d.g(9, '$EXTMIN');
  d.g(10, minX);
  d.g(20, minY);
  d.g(30, 0);
  d.g(9, '$EXTMAX');
  d.g(10, maxX);
  d.g(20, maxY);
  d.g(30, 0);
  d.g(9, '$LIMMIN');
  d.g(10, minX);
  d.g(20, minY);
  d.g(9, '$LIMMAX');
  d.g(10, maxX);
  d.g(20, maxY);
  d.g(9, '$LTSCALE');
  d.g(40, 1);
  d.g(9, '$MEASUREMENT');
  d.g(70, 1);
  d.g(9, '$INSUNITS');
  d.g(70, 4);
  d.g(0, 'ENDSEC');
  // TABLES
  d.g(0, 'SECTION');
  d.g(2, 'TABLES');
  const lt = [...usedLtypes];
  d.g(0, 'TABLE');
  d.g(2, 'LTYPE');
  d.g(70, lt.length + 1);
  d.g(0, 'LTYPE');
  d.g(2, 'CONTINUOUS');
  d.g(70, 0);
  d.g(3, 'Solid line');
  d.g(72, 65);
  d.g(73, 0);
  d.g(40, 0);
  for (const k of lt) {
    const pat = DASHES[k].map((v, i) => (i % 2 === 0 ? v : -v) * o.scale);
    d.g(0, 'LTYPE');
    d.g(2, LTYPE[k]);
    d.g(70, 0);
    d.g(3, k);
    d.g(72, 65);
    d.g(73, pat.length);
    d.g(40, pat.reduce((s, v) => s + Math.abs(v), 0));
    for (const v of pat) d.g(49, v);
  }
  d.g(0, 'ENDTAB');
  const colorOf = new Map(o.layers.map((l) => [dxfLayerName(l.code), hexToAci(l.color)]));
  const layers = [...new Set([...o.layers.map((l) => dxfLayerName(l.code)), ...used])];
  d.g(0, 'TABLE');
  d.g(2, 'LAYER');
  d.g(70, layers.length);
  for (const L of layers) {
    d.g(0, 'LAYER');
    d.g(2, L);
    d.g(70, 0);
    d.g(62, colorOf.get(L) ?? 7);
    d.g(6, 'CONTINUOUS');
  }
  d.g(0, 'ENDTAB');
  d.g(0, 'TABLE');
  d.g(2, 'STYLE');
  d.g(70, 1);
  d.g(0, 'STYLE');
  d.g(2, 'STANDARD');
  d.g(70, 0);
  d.g(40, 0);
  d.g(41, 1);
  d.g(50, 0);
  d.g(71, 0);
  d.g(42, 2.5);
  d.g(3, 'txt');
  d.g(4, '');
  d.g(0, 'ENDTAB');
  d.g(0, 'ENDSEC');
  d.g(0, 'SECTION');
  d.g(2, 'BLOCKS');
  d.g(0, 'ENDSEC');
  d.g(0, 'SECTION');
  d.g(2, 'ENTITIES');
  d.out.push(...e.out);
  d.g(0, 'ENDSEC');
  d.g(0, 'EOF');
  return { text: d.out.join('\r\n') + '\r\n', stats };
}

/** Encode for $DWGCODEPAGE ANSI_874: ASCII as is, Thai to TIS-620/cp874, anything else as \U+XXXX. */
export function dxfBytes(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c >= 0x0e01 && c <= 0x0e5b) out.push(c - 0x0e01 + 0xa1);
    else for (const b of `\\U+${c.toString(16).toUpperCase().padStart(4, '0')}`) out.push(b.charCodeAt(0));
  }
  return new Uint8Array(out);
}
