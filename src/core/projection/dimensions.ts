import type { DimDir, DimStyle, Vec2 } from '../model/types';
import type { Prim2D, LineStyle } from './prim';
import { LW } from './prim';
import { add, angleOf, dot, len, mul, norm, perp, sub, fromAngle, dist } from '../geometry/vec';

/** Unit measuring direction for a dimension. */
export function dimAxis(a: Vec2, b: Vec2, dir: DimDir): Vec2 {
  if (dir === 'horizontal') return { x: 1, y: 0 };
  if (dir === 'vertical') return { x: 0, y: 1 };
  const d = sub(b, a);
  return len(d) < 1e-9 ? { x: 1, y: 0 } : norm(d);
}

/** Text angle so it reads from the bottom or the right: range (−90°, 90°]. */
export function readableAngle(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 90 && a <= 270) a -= 180;
  if (a > 270) a -= 360;
  return a;
}

export interface DimDrawOpts {
  style: DimStyle;
  /** view scale denominator: paper mm × scale = model mm */
  scale: number;
  format: (mm: number) => string;
  id?: string;
  layer?: string;
  warn?: boolean;
  /** text overrides per segment (linear: one) */
  texts?: (string | undefined)[];
}

/** Project the measured points onto the dimension line: it runs through points[0] + n·offset along u. */
export function dimLinePoints(points: Vec2[], u: Vec2, offset: number): { feet: Vec2[]; n: Vec2; base: Vec2 } {
  const n = perp(u);
  const base = add(points[0], mul(n, offset));
  const feet = points.map((p) => add(base, mul(u, dot(sub(p, base), u))));
  return { feet, n, base };
}

/** Measured values along u for consecutive points (chain). */
export function chainValues(points: Vec2[], u: Vec2): number[] {
  const out: number[] = [];
  for (let i = 1; i < points.length; i++) out.push(Math.abs(dot(sub(points[i], points[i - 1]), u)));
  return out;
}

function terminator(p: Vec2, u: Vec2, o: DimDrawOpts, s: LineStyle, sign: 1 | -1): Prim2D[] {
  const k = o.scale;
  const st = o.style;
  if (st.terminator === 'tick') {
    const d = mul(fromAngle(angleOf(u) + 45), (st.tickSize * k) / 2);
    return [{ t: 'line', a: sub(p, d), b: add(p, d), s: { ...s, lw: LW.visible } }];
  }
  if (st.terminator === 'dot') return [{ t: 'circle', c: p, r: 0.6 * k, s, fill: { color: s.color === 'warn' ? 'warn' : 'ink' } }];
  const L = st.arrowSize * k;
  const back = add(p, mul(u, sign * L));
  const w = mul(perp(u), L / 6);
  return [{ t: 'polygon', rings: [[p, add(back, w), sub(back, w)]], s, fill: { color: s.color === 'warn' ? 'warn' : 'ink' } }];
}

/**
 * Draw a linear / chain dimension. Extension lines start `extOffset` from the object and pass the dimension line by
 * `extBeyond`; text sits `textGap` above the line, rotated to read from the bottom or the right; text that does not
 * fit between the terminators moves outside with a short leader.
 */
export function drawDimension(points: Vec2[], dir: DimDir, offset: number, o: DimDrawOpts): Prim2D[] {
  if (points.length < 2) return [];
  const u = dimAxis(points[0], points[points.length - 1], dir);
  const { feet, n } = dimLinePoints(points, u, offset);
  const k = o.scale;
  const st = o.style;
  const s: LineStyle = { lw: LW.dim, color: o.warn ? 'warn' : undefined };
  const out: Prim2D[] = [];
  // order along u
  const order = feet.map((f, i) => ({ f, p: points[i], t: dot(f, u) })).sort((a, b) => a.t - b.t);
  const first = order[0].f;
  const last = order[order.length - 1].f;
  const ext = st.extBeyond * k;
  out.push({ t: 'line', a: sub(first, mul(u, st.terminator === 'tick' ? ext * 0.6 : 0)), b: add(last, mul(u, st.terminator === 'tick' ? ext * 0.6 : 0)), s });
  for (const { f, p } of order) {
    const v = sub(f, p);
    const L = len(v);
    if (L > st.extOffset * k + 1) {
      const dv = norm(v);
      out.push({ t: 'line', a: add(p, mul(dv, st.extOffset * k)), b: add(f, mul(dv, ext)), s });
    } else if (L <= 1) {
      // point on the line: short extension both sides
      out.push({ t: 'line', a: sub(f, mul(n, ext)), b: add(f, mul(n, ext)), s });
    }
  }
  const angle = readableAngle(angleOf(u));
  const up = fromAngle(angle + 90);
  const th = st.textHeight;
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1].f;
    const b = order[i].f;
    out.push(...terminator(a, u, o, s, 1), ...terminator(b, u, o, s, -1));
    const value = dist(a, b);
    if (value < 0.5) continue;
    const text = o.texts?.[i - 1] ?? o.format(value);
    const textW = text.length * th * 0.55 * k;
    const mid = mul(add(a, b), 0.5);
    let p = add(mid, mul(up, st.textGap * k));
    if (textW > value - 2 * st.tickSize * k) {
      // outside: past b (or before a for the first segment) with a leader
      const outward = i === 1 && order.length > 2 ? -1 : 1;
      const anchorPt = outward > 0 ? b : a;
      const tp = add(anchorPt, mul(u, outward * (textW / 2 + 2 * k)));
      out.push({ t: 'line', a: anchorPt, b: add(anchorPt, mul(u, outward * 1.5 * k)), s });
      p = add(tp, mul(up, st.textGap * k));
    }
    out.push({ t: 'text', p, text, size: th, rot: angle, anchor: 'middle', baseline: 'bottom', color: o.warn ? 'warn' : undefined });
  }
  for (const pr of out) {
    pr.id = o.id;
    pr.layer = o.layer ?? 'A-DIMS';
  }
  return out;
}

/** Angular dimension: arc between rays centre→a and centre→b at `radius`. */
export function drawAngular(c: Vec2, a: Vec2, b: Vec2, radius: number, o: DimDrawOpts): Prim2D[] {
  const s: LineStyle = { lw: LW.dim, color: o.warn ? 'warn' : undefined };
  const aa = angleOf(sub(a, c));
  const ab = angleOf(sub(b, c));
  let a0 = aa;
  let sweep = (ab - aa + 360) % 360;
  if (sweep > 180) {
    a0 = ab;
    sweep = 360 - sweep;
  }
  const mid = a0 + sweep / 2;
  const tp = add(c, mul(fromAngle(mid), radius + o.style.textGap * o.scale));
  const out: Prim2D[] = [
    { t: 'arc', c, r: radius, a0, a1: a0 + sweep, s },
    { t: 'line', a: c, b: add(c, mul(fromAngle(a0), radius + 2 * o.scale)), s },
    { t: 'line', a: c, b: add(c, mul(fromAngle(a0 + sweep), radius + 2 * o.scale)), s },
    { t: 'text', p: tp, text: `${Math.round(sweep * 10) / 10}°`, size: o.style.textHeight, rot: readableAngle(mid - 90), anchor: 'middle', baseline: 'bottom', color: o.warn ? 'warn' : undefined },
  ];
  for (const pr of out) {
    pr.id = o.id;
    pr.layer = o.layer ?? 'A-DIMS';
  }
  return out;
}

export function drawRadius(c: Vec2, r: number, angle: number, o: DimDrawOpts): Prim2D[] {
  const s: LineStyle = { lw: LW.dim };
  const e = add(c, mul(fromAngle(angle), r));
  const u = fromAngle(angle);
  const out: Prim2D[] = [
    { t: 'line', a: c, b: e, s },
    ...terminator(e, mul(u, -1), { ...o, style: { ...o.style, terminator: 'arrow' } }, s, 1),
    { t: 'text', p: add(mul(add(c, e), 0.5), mul(fromAngle(readableAngle(angle) + 90), o.style.textGap * o.scale)), text: 'R' + o.format(r), size: o.style.textHeight, rot: readableAngle(angle), anchor: 'middle', baseline: 'bottom' },
  ];
  for (const pr of out) {
    pr.id = o.id;
    pr.layer = o.layer ?? 'A-DIMS';
  }
  return out;
}
