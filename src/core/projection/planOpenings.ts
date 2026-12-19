import type { Level, Opening, Vec2 } from '../model/types';
import { openingGeoms, isCutByPlane, type OpeningGeom } from '../geometry/openings';
import { angleOf, sub } from '../geometry/vec';
import type { LineStyle, Prim2D } from './prim';
import { LW } from './prim';
import type { Poly } from '../geometry/polygon';

const V: LineStyle = { lw: LW.visible };
const THIN: LineStyle = { lw: LW.visibleThin };
const ARC: LineStyle = { lw: LW.hatch };
const HID: LineStyle = { lw: LW.hidden, dash: 'hidden' };

/** Cutouts (per wall) for openings that the cut plane passes through. */
export function openingCutouts(level: Level): Map<string, Poly[]> {
  const out = new Map<string, Poly[]>();
  for (const g of openingGeoms(level).values()) {
    if (!isCutByPlane(g.o, level.cutPlaneHeight)) continue;
    const arr = out.get(g.o.wallId) ?? [];
    arr.push(g.cutout);
    out.set(g.o.wallId, arr);
  }
  return out;
}

export function planOpeningPrims(level: Level, opts: { showTags: boolean; scale: number }): Prim2D[] {
  const prims: Prim2D[] = [];
  for (const g of openingGeoms(level).values()) {
    const layer = g.o.category === 'window' ? 'A-WIND' : 'A-DOOR';
    const add = (p: Prim2D) => prims.push({ ...p, id: g.o.id, layer });
    const cut = isCutByPlane(g.o, level.cutPlaneHeight);
    if (!cut) {
      // entirely above (high window) or below the cut plane: dashed outline
      const h = g.wall.half;
      add({ t: 'polyline', pts: [g.P(g.t0, -h), g.P(g.t1, -h), g.P(g.t1, h), g.P(g.t0, h)], closed: true, s: HID });
      add({ t: 'line', a: g.P(g.t0, 0), b: g.P(g.t1, 0), s: HID });
    } else if (g.o.category === 'door') doorSymbol(g, add);
    else if (g.o.category === 'window') windowSymbol(g, add);
    else voidSymbol(g, add);
    if (opts.showTags && g.o.tag) tagPrims(g, opts.scale).forEach((p) => prims.push({ ...p, id: g.o.id, layer: 'A-ANNO' }));
    if (g.issue) add({ t: 'polygon', rings: [g.cutout], s: { lw: 0.35, color: 'warn' }, fill: { color: 'warn', opacity: 0.25 } });
  }
  return prims;
}

type Add = (p: Prim2D) => void;

function rect(g: OpeningGeom, u0: number, u1: number, v0: number, v1: number): Vec2[] {
  return [g.P(u0, v0), g.P(u1, v0), g.P(u1, v1), g.P(u0, v1)];
}

function frames(g: OpeningGeom, add: Add) {
  const fw = g.o.frame.width;
  const h = Math.min(g.wall.half, g.o.frame.depth / 2 || g.wall.half);
  add({ t: 'polygon', rings: [rect(g, g.t0, g.t0 + fw, -h, h)], s: THIN, fill: { color: 'paper' } });
  add({ t: 'polygon', rings: [rect(g, g.t1 - fw, g.t1, -h, h)], s: THIN, fill: { color: 'paper' } });
}

function swingLeaf(g: OpeningGeom, add: Add, hingeU: number, len: number, dirU: 1 | -1, s: 1 | -1, glass = false) {
  const h = g.wall.half;
  const H = g.P(hingeU, s * h);
  const th = glass ? 12 : 40;
  const angle = g.o.swingAngle ?? 90;
  // open leaf (perpendicular for 90°): rotate the closed leaf about the hinge
  const rad = (angle * Math.PI) / 180;
  const closedTip = g.P(hingeU + dirU * len, s * h);
  const openTipLocal = { u: hingeU + dirU * len * Math.cos(rad), v: s * (h + len * Math.sin(rad)) };
  const openTip = g.P(openTipLocal.u, openTipLocal.v);
  const perpLocal = (du: number, dv: number) => ({ u: du, v: dv });
  void perpLocal;
  // leaf rectangle along the open direction
  const along = { u: (openTipLocal.u - hingeU) / len, v: (openTipLocal.v - s * h) / len };
  const across = { u: along.v * dirU * s, v: -along.u * dirU * s };
  const q = (a: number, b: number) => g.P(hingeU + along.u * a + across.u * b, s * h + along.v * a + across.v * b);
  const leaf = [q(0, 0), q(len, 0), q(len, th), q(0, th)];
  add({ t: 'polygon', rings: [leaf], s: glass ? THIN : V, fill: { color: 'paper' } });
  const a0 = angleOf(sub(closedTip, H));
  const a1 = angleOf(sub(openTip, H));
  // choose CCW sweep ≤ 180
  let s0 = a0,
    s1 = a1;
  let sweep = (s1 - s0 + 360) % 360;
  if (sweep > 180) {
    s0 = a1;
    s1 = a0;
    sweep = 360 - sweep;
  }
  add({ t: 'arc', c: H, r: len, a0: s0, a1: s1, s: ARC });
}

function doorSymbol(g: OpeningGeom, add: Add) {
  const o = g.o;
  const fw = o.frame.width;
  const h = g.wall.half;
  const s: 1 | -1 = o.opensTo === 'right' ? -1 : 1;
  const atStart = o.hinge !== 'end';
  const clear = g.t1 - g.t0 - 2 * fw;
  const u0 = g.t0 + fw;
  const u1 = g.t1 - fw;
  switch (o.type) {
    case 'double-swing':
      frames(g, add);
      swingLeaf(g, add, u0, clear / 2, 1, s);
      swingLeaf(g, add, u1, clear / 2, -1, s);
      break;
    case 'unequal-double': {
      frames(g, add);
      const big = (clear * 2) / 3;
      const small = clear - big;
      swingLeaf(g, add, atStart ? u0 : u1, big, atStart ? 1 : -1, s);
      swingLeaf(g, add, atStart ? u1 : u0, small, atStart ? -1 : 1, s);
      break;
    }
    case 'sliding': {
      frames(g, add);
      const ov = 50;
      const v0 = s * (h + 10);
      const v1 = s * (h + 50);
      const shift = atStart ? 0 : 0;
      add({ t: 'polygon', rings: [rect(g, u0 - ov + shift, u1 + ov + shift, v0, v1)], s: V, fill: { color: 'paper' } });
      arrow(g, add, atStart ? u0 + clear * 0.25 : u1 - clear * 0.25, atStart ? u0 + clear * 0.65 : u1 - clear * 0.65, s * (h + 120));
      break;
    }
    case 'sliding-double': {
      frames(g, add);
      const m = (u0 + u1) / 2;
      add({ t: 'polygon', rings: [rect(g, u0, m + 25, 0, s * 35)], s: V, fill: { color: 'paper' } });
      add({ t: 'polygon', rings: [rect(g, m - 25, u1, 0, -s * 35)], s: V, fill: { color: 'paper' } });
      break;
    }
    case 'pocket': {
      frames(g, add);
      const L = clear;
      const pu0 = atStart ? u0 - L : u1;
      const pu1 = atStart ? u0 : u1 + L;
      add({ t: 'polyline', pts: rect(g, pu0, pu1, -20, 20), closed: true, s: HID });
      const lu0 = atStart ? u0 - L * 0.4 : u0 + L * 0.4;
      add({ t: 'polygon', rings: [rect(g, lu0, lu0 + L, -18, 18)], s: V, fill: { color: 'paper' } });
      break;
    }
    case 'bifold':
    case 'folding': {
      frames(g, add);
      const n = o.type === 'bifold' ? 2 : Math.max(2, o.leafCount);
      const segs = n * 2 > 2 ? n : 2;
      const pts: Vec2[] = [];
      const panel = clear / segs;
      const depth = panel * 0.6;
      for (let i = 0; i <= segs; i++) pts.push(g.P(u0 + i * panel, s * (h + (i % 2 ? depth : 0))));
      add({ t: 'polyline', pts, s: V });
      break;
    }
    case 'barn': {
      add({ t: 'polygon', rings: [rect(g, g.t0 - 30, g.t1 + 30, s * (h + 20), s * (h + 60))], s: V, fill: { color: 'paper' } });
      const trackLen = g.t1 - g.t0 + 60;
      const tu0 = atStart ? g.t0 - 30 : g.t0 - trackLen;
      add({ t: 'line', a: g.P(tu0, s * (h + 75)), b: g.P(tu0 + trackLen * 2, s * (h + 75)), s: HID });
      break;
    }
    case 'glass-swing':
      frames(g, add);
      swingLeaf(g, add, atStart ? u0 : u1, clear, atStart ? 1 : -1, s, true);
      break;
    case 'single-swing':
    default:
      frames(g, add);
      swingLeaf(g, add, atStart ? u0 : u1, clear, atStart ? 1 : -1, s);
  }
}

function arrow(g: OpeningGeom, add: Add, ua: number, ub: number, v: number) {
  add({ t: 'line', a: g.P(ua, v), b: g.P(ub, v), s: ARC });
  const d = ub > ua ? -1 : 1;
  add({ t: 'line', a: g.P(ub, v), b: g.P(ub + d * 60, v + 35), s: ARC });
  add({ t: 'line', a: g.P(ub, v), b: g.P(ub + d * 60, v - 35), s: ARC });
}

function windowSymbol(g: OpeningGeom, add: Add) {
  const o = g.o;
  const h = g.wall.half;
  const fw = o.frame.width;
  const s: 1 | -1 = o.opensTo === 'right' ? -1 : 1;
  // sill (wall below the window seen from above) on both faces
  add({ t: 'line', a: g.P(g.t0, h), b: g.P(g.t1, h), s: THIN });
  add({ t: 'line', a: g.P(g.t0, -h), b: g.P(g.t1, -h), s: THIN });
  const u0 = g.t0 + fw;
  const u1 = g.t1 - fw;
  const fd = Math.min(h, 40);
  add({ t: 'polyline', pts: rect(g, g.t0, u0, -fd, fd), closed: true, s: THIN });
  add({ t: 'polyline', pts: rect(g, u1, g.t1, -fd, fd), closed: true, s: THIN });
  const glass = (a: number, b: number, v: number) => {
    add({ t: 'line', a: g.P(a, v - 6), b: g.P(b, v - 6), s: THIN });
    add({ t: 'line', a: g.P(a, v + 6), b: g.P(b, v + 6), s: THIN });
  };
  switch (o.type) {
    case 'sliding-2':
    case 'sliding-3':
    case 'sliding-4': {
      const n = o.type === 'sliding-2' ? 2 : o.type === 'sliding-3' ? 3 : 4;
      const w = (u1 - u0) / n;
      for (let i = 0; i < n; i++) glass(u0 + i * w - (i ? 25 : 0), u0 + (i + 1) * w + (i < n - 1 ? 25 : 0), i % 2 ? -16 : 16);
      break;
    }
    case 'casement':
    case 'casement-double': {
      glass(u0, u1, 0);
      const n = o.type === 'casement' ? 1 : 2;
      const w = (u1 - u0) / n;
      for (let i = 0; i < n; i++) {
        const hingeU = i === 0 ? (o.hinge === 'end' && n === 1 ? u1 : u0) : u1;
        const dir = i === 0 ? (o.hinge === 'end' && n === 1 ? -1 : 1) : -1;
        const H = g.P(hingeU, s * h);
        const tip = g.P(hingeU, s * (h + w));
        add({ t: 'line', a: H, b: tip, s: ARC });
        const closed = g.P(hingeU + dir * w, s * h);
        let a0 = angleOf(sub(closed, H)),
          a1 = angleOf(sub(tip, H));
        if ((a1 - a0 + 360) % 360 > 180) [a0, a1] = [a1, a0];
        add({ t: 'arc', c: H, r: w, a0, a1, s: { lw: LW.hatch, dash: 'dashed' } });
      }
      break;
    }
    case 'louver': {
      glass(u0, u1, 0);
      for (let u = u0 + 60; u < u1 - 30; u += 80) add({ t: 'line', a: g.P(u - 30, -25), b: g.P(u + 30, 25), s: ARC });
      break;
    }
    case 'bay': {
      const d = 450;
      const pts = [g.P(g.t0, s * h), g.P(g.t0 + 300, s * (h + d)), g.P(g.t1 - 300, s * (h + d)), g.P(g.t1, s * h)];
      add({ t: 'polyline', pts, s: V });
      const pts2 = [g.P(g.t0 + 60, s * h), g.P(g.t0 + 330, s * (h + d - 60)), g.P(g.t1 - 330, s * (h + d - 60)), g.P(g.t1 - 60, s * h)];
      add({ t: 'polyline', pts: pts2, s: THIN });
      break;
    }
    case 'awning':
    case 'fixed':
    case 'corner':
    default:
      glass(u0, u1, 0);
  }
}

function voidSymbol(g: OpeningGeom, add: Add) {
  const h = g.wall.half;
  add({ t: 'line', a: g.P(g.t0, h), b: g.P(g.t1, h), s: HID });
  add({ t: 'line', a: g.P(g.t0, -h), b: g.P(g.t1, -h), s: HID });
  if (g.o.type === 'arch') add({ t: 'line', a: g.P(g.t0, 0), b: g.P(g.t1, 0), s: { lw: LW.center, dash: 'center' } });
}

function tagPrims(g: OpeningGeom, scale: number): Prim2D[] {
  const o: Opening = g.o;
  const s = o.opensTo === 'right' ? 1 : -1; // opposite side of the swing
  const off = g.wall.half + 5 * scale;
  const c = g.P(o.offset, s * off);
  const r = 2.6 * scale;
  const shape: Prim2D =
    o.category === 'window'
      ? { t: 'polygon', rings: [hexagon(c, r)], s: { lw: LW.dim }, fill: { color: 'paper' } }
      : { t: 'circle', c, r, s: { lw: LW.dim }, fill: { color: 'paper' } };
  return [shape, { t: 'text', p: c, text: o.tag, size: 2, rot: 0, anchor: 'middle', baseline: 'middle' }];
}

function hexagon(c: Vec2, r: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    out.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) * 0.8 });
  }
  return out;
}
