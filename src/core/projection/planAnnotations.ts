import type { Annotation, DimStyle, Level, Vec2 } from '../model/types';
import type { Prim2D } from './prim';
import { LW } from './prim';
import { resolveAnchor } from '../annotation/anchors';
import { drawAngular, drawDimension, drawRadius, readableAngle } from './dimensions';
import { formatLevel } from '../units/format';
import { add, angleOf, dist, fromAngle, mul, norm, sub, perp } from '../geometry/vec';

export interface AnnotationDrawOpts {
  style: DimStyle;
  scale: number;
  format: (mm: number) => string;
  northAngle: number;
  /** only annotations of this view (undefined = plan annotations without viewId) */
  viewId?: string;
}

const lastKnown = new Map<string, Vec2>();

function anchorPoint(level: Level, key: string, ref: Parameters<typeof resolveAnchor>[1]): { p: Vec2 | null; lost: boolean } {
  const p = resolveAnchor(level, ref);
  if (p) {
    lastKnown.set(key, p);
    return { p, lost: false };
  }
  return { p: lastKnown.get(key) ?? null, lost: true };
}

/** Resolved points of an annotation's anchors (used by drawing, picking and the inspector). */
export function annotationPoints(level: Level, a: Annotation): { pts: Vec2[]; lost: boolean } {
  const refs = a.kind === 'dim-linear' ? [a.a, a.b] : a.kind === 'dim-chain' ? a.anchors : a.kind === 'dim-angular' ? [a.center, a.a, a.b] : [];
  let lost = false;
  const pts: Vec2[] = [];
  refs.forEach((r, i) => {
    const q = anchorPoint(level, `${a.id}:${i}`, r);
    if (q.lost) lost = true;
    if (q.p) pts.push(q.p);
  });
  return { pts, lost };
}

function text(p: Vec2, s: string, size: number, rot = 0, extra: Partial<Extract<Prim2D, { t: 'text' }>> = {}): Prim2D {
  return { t: 'text', p, text: s, size, rot, anchor: 'middle', baseline: 'middle', ...extra };
}

export function annotationPrims(level: Level, a: Annotation, o: AnnotationDrawOpts): Prim2D[] {
  const k = o.scale;
  const base = { style: o.style, scale: k, format: o.format, id: a.id };
  let out: Prim2D[] = [];
  switch (a.kind) {
    case 'dim-linear':
    case 'dim-chain': {
      const { pts, lost } = annotationPoints(level, a);
      out = drawDimension(pts, a.dir, a.offset, { ...base, warn: lost, texts: a.kind === 'dim-linear' && a.text ? [a.text] : undefined });
      break;
    }
    case 'dim-angular': {
      const { pts, lost } = annotationPoints(level, a);
      if (pts.length === 3) out = drawAngular(pts[0], pts[1], pts[2], a.radius, { ...base, warn: lost });
      break;
    }
    case 'dim-radius':
      out = drawRadius(a.center, a.r, a.angle, base);
      break;
    case 'level-mark': {
      const s = 2.5 * k;
      out = [
        { t: 'polygon', rings: [[a.p, add(a.p, { x: -s / 2, y: s * 0.8 }), add(a.p, { x: s / 2, y: s * 0.8 })]], s: { lw: LW.dim }, fill: { color: 'paper' } },
        { t: 'line', a: add(a.p, { x: -s / 2, y: s * 0.8 }), b: add(a.p, { x: s * 3.2, y: s * 0.8 }), s: { lw: LW.dim } },
        text(add(a.p, { x: s * 0.7, y: s * 0.8 + 0.8 * k }), formatLevel(a.value), 2.5, 0, { anchor: 'start', baseline: 'bottom' }),
      ];
      break;
    }
    case 'text':
      out = [text(a.p, a.text, a.size, a.rotation, { anchor: 'start', baseline: 'bottom', halo: true })];
      break;
    case 'leader': {
      if (a.points.length < 2) break;
      const [p0, p1] = a.points;
      const d = norm(sub(p1, p0));
      const L = 2.5 * k;
      const w = mul(perp(d), L / 5);
      const back = add(p0, mul(d, L));
      out = [
        { t: 'polygon', rings: [[p0, add(back, w), sub(back, w)]], s: { lw: LW.dim }, fill: { color: 'ink' } },
        { t: 'polyline', pts: a.points, s: { lw: LW.dim } },
      ];
      const end = a.points[a.points.length - 1];
      const prev = a.points[a.points.length - 2];
      const right = end.x >= prev.x;
      out.push({ t: 'line', a: end, b: add(end, { x: (right ? 1 : -1) * 3 * k, y: 0 }), s: { lw: LW.dim } });
      out.push(text(add(end, { x: (right ? 1 : -1) * 4 * k, y: 0 }), a.text, 2.5, 0, { anchor: right ? 'start' : 'end' }));
      break;
    }
    case 'north-arrow': {
      const r = 8 * k;
      const ang = o.northAngle;
      const tip = add(a.p, mul(fromAngle(ang), r));
      const l = add(a.p, mul(fromAngle(ang + 140), r * 0.7));
      const rr = add(a.p, mul(fromAngle(ang - 140), r * 0.7));
      out = [
        { t: 'circle', c: a.p, r, s: { lw: LW.dim } },
        { t: 'polygon', rings: [[tip, l, a.p]], s: { lw: LW.dim }, fill: { color: 'ink' } },
        { t: 'polygon', rings: [[tip, a.p, rr]], s: { lw: LW.dim }, fill: { color: 'paper' } },
        text(add(a.p, mul(fromAngle(ang), r + 3 * k)), 'N', 3.5, readableAngle(ang - 90), { bold: true }),
      ];
      break;
    }
    case 'scale-bar': {
      // 0 … 5 m in 1 m steps (adapts for small scales)
      const step = k <= 50 ? 1000 : k <= 100 ? 2000 : 5000;
      const n = 5;
      const h = 1.5 * k;
      for (let i = 0; i < n; i++) {
        const x0 = a.p.x + i * step;
        out.push({
          t: 'polygon',
          rings: [[{ x: x0, y: a.p.y }, { x: x0 + step, y: a.p.y }, { x: x0 + step, y: a.p.y + h }, { x: x0, y: a.p.y + h }]],
          s: { lw: LW.dim },
          fill: { color: i % 2 ? 'paper' : 'ink' },
        });
        out.push(text({ x: x0, y: a.p.y + h + 1.2 * k }, String((i * step) / 1000), 2, 0, { baseline: 'bottom' }));
      }
      out.push(text({ x: a.p.x + n * step, y: a.p.y + h + 1.2 * k }, `${(n * step) / 1000} m`, 2, 0, { baseline: 'bottom' }));
      out.push(text({ x: a.p.x + (n * step) / 2, y: a.p.y - 1.5 * k }, `1:${k}`, 2.5, 0, { baseline: 'top' }));
      break;
    }
    case 'grid-line': {
      const r = 4 * k;
      const d = norm(sub(a.b, a.a));
      const ca = sub(a.a, mul(d, r));
      const cb = add(a.b, mul(d, r));
      out = [
        { t: 'line', a: a.a, b: a.b, s: { lw: LW.center, dash: 'center' } },
        { t: 'circle', c: ca, r, s: { lw: LW.dim }, fill: { color: 'paper' } },
        { t: 'circle', c: cb, r, s: { lw: LW.dim }, fill: { color: 'paper' } },
        text(ca, a.label, 3.5, 0, { bold: true }),
        text(cb, a.label, 3.5, 0, { bold: true }),
      ];
      for (const p of out) p.layer = 'A-GRID';
      for (const p of out) p.id = a.id;
      return out;
    }
    case 'revision-cloud': {
      const pts: Vec2[] = [];
      const poly = a.polygon;
      const arc = 4 * k;
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i],
          p1 = poly[(i + 1) % poly.length];
        const L = dist(p0, p1);
        const n = Math.max(1, Math.round(L / arc));
        const dir = norm(sub(p1, p0));
        const nn = perp(dir);
        for (let j = 0; j < n; j++) {
          const s0 = add(p0, mul(dir, (j * L) / n));
          for (let q = 0; q <= 6; q++) {
            const t = q / 6;
            pts.push(add(add(s0, mul(dir, (t * L) / n)), mul(nn, -Math.sin(t * Math.PI) * (L / n) * 0.35)));
          }
        }
      }
      out = [{ t: 'polyline', pts, closed: true, s: { lw: LW.visible } }];
      break;
    }
    case 'section-marker':
    case 'elevation-marker':
      // drawn by the views module (phase 6)
      return [];
  }
  for (const p of out) {
    p.id = a.id;
    p.layer = p.layer ?? (a.kind.startsWith('dim') ? 'A-DIMS' : 'A-ANNO');
  }
  void angleOf;
  return out;
}

export function planAnnotationPrims(level: Level, o: AnnotationDrawOpts): Prim2D[] {
  const out: Prim2D[] = [];
  for (const a of level.annotations) {
    if ((a.viewId ?? undefined) !== o.viewId) continue;
    out.push(...annotationPrims(level, a, o));
  }
  return out;
}
