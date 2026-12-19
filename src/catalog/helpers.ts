import type { ParamDef, ResolvedItem, Lang2, ClearanceDef } from '../core/model/types';
import type { Prim2D } from '../core/projection/prim';
import { LW } from '../core/projection/prim';

export const L = (th: string, en: string): Lang2 => ({ th, en });

export const num = (key: string, th: string, en: string, def: number, o: { min?: number; max?: number; step?: number; length?: boolean } = {}): ParamDef => ({
  key,
  kind: 'number',
  label: L(th, en),
  default: def,
  length: o.length ?? true,
  ...o,
});
export const sel = (key: string, th: string, en: string, options: [string, string, string][], def: string): ParamDef => ({
  key,
  kind: 'select',
  label: L(th, en),
  options: options.map(([value, t, e]) => ({ value, label: L(t, e) })),
  default: def,
});
export const bool = (key: string, th: string, en: string, def: boolean): ParamDef => ({ key, kind: 'bool', label: L(th, en), default: def });

export function mat(r: ResolvedItem, part: string, def: string): string {
  return r.materials[part] ?? def;
}
export function p(r: ResolvedItem, key: string, def: string): string;
export function p(r: ResolvedItem, key: string, def: number): number;
export function p(r: ResolvedItem, key: string, def: boolean): boolean;
export function p(r: ResolvedItem, key: string, def: string | number | boolean): string | number | boolean {
  const v = r.params[key];
  return v === undefined || Array.isArray(v) ? def : v;
}

// plan-symbol helpers (local coords)
const S = { lw: LW.furniture };
const T = { lw: LW.hatch };
export const pl = {
  rect: (x0: number, y0: number, x1: number, y1: number, thin = false, fill = true): Prim2D => ({
    t: 'polygon',
    rings: [
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ],
    ],
    s: thin ? T : S,
    fill: fill ? { color: 'paper' } : undefined,
  }),
  line: (x0: number, y0: number, x1: number, y1: number, thin = true, dash?: 'hidden' | 'dashed' | 'center'): Prim2D => ({
    t: 'line',
    a: { x: x0, y: y0 },
    b: { x: x1, y: y1 },
    s: { ...(thin ? T : S), dash },
  }),
  circle: (x: number, y: number, r: number, thin = false, fill = true): Prim2D => ({ t: 'circle', c: { x, y }, r, s: thin ? T : S, fill: fill ? { color: 'paper' } : undefined }),
  ellipse: (cx: number, cy: number, rx: number, ry: number, thin = false, y0clip?: number): Prim2D => {
    const pts = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const y = cy + ry * Math.sin(a);
      pts.push({ x: cx + rx * Math.cos(a), y: y0clip !== undefined ? Math.max(y0clip, y) : y });
    }
    return { t: 'polygon', rings: [pts], s: thin ? T : S, fill: { color: 'paper' } };
  },
  rrect: (x0: number, y0: number, x1: number, y1: number, r: number, thin = false): Prim2D => {
    const pts = [];
    const corners = [
      [x1 - r, y0 + r, -90],
      [x1 - r, y1 - r, 0],
      [x0 + r, y1 - r, 90],
      [x0 + r, y0 + r, 180],
    ];
    for (const [cx, cy, a0] of corners)
      for (let i = 0; i <= 4; i++) {
        const a = ((a0 + (i * 90) / 4) * Math.PI) / 180;
        pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      }
    return { t: 'polygon', rings: [pts], s: thin ? T : S, fill: { color: 'paper' } };
  },
  arc: (x: number, y: number, r: number, a0: number, a1: number): Prim2D => ({ t: 'arc', c: { x, y }, r, a0, a1, s: T }),
  text: (x: number, y: number, text: string, size = 1.8): Prim2D => ({ t: 'text', p: { x, y }, text, size, rot: 0, anchor: 'middle', baseline: 'middle', color: 'muted' }),
};

export const clr = (id: string, side: ClearanceDef['side'], depth: number, rule: string, recommended?: number, when?: ClearanceDef['when']): ClearanceDef => ({
  id,
  side,
  depth,
  rule,
  recommended,
  when,
});
