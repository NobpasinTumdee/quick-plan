import polygonClipping, { type MultiPolygon, type Polygon as PCPolygon, type Ring } from 'polygon-clipping';
import type { Vec2 } from '../model/types';
import { cross, dist, projectOnSegment, sub } from './vec';

export type Poly = Vec2[];
/** A polygon with holes: rings[0] outer, rest holes. */
export type PolyWithHoles = Poly[];

export function signedArea(p: Poly): number {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[i];
    const r = p[(i + 1) % n];
    a += q.x * r.y - r.x * q.y;
  }
  return a / 2;
}
export const area = (p: Poly): number => Math.abs(signedArea(p));

export function areaWithHoles(rings: PolyWithHoles): number {
  if (!rings.length) return 0;
  return area(rings[0]) - rings.slice(1).reduce((s, r) => s + area(r), 0);
}

export function perimeter(p: Poly): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) s += dist(p[i], p[(i + 1) % p.length]);
  return s;
}

export function centroid(p: Poly): Vec2 {
  const a = signedArea(p);
  if (Math.abs(a) < 1e-9) {
    const n = p.length || 1;
    return { x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    const r = p[(i + 1) % p.length];
    const f = q.x * r.y - r.x * q.y;
    cx += (q.x + r.x) * f;
    cy += (q.y + r.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(pt: Vec2, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function pointInRings(pt: Vec2, rings: PolyWithHoles): boolean {
  if (!rings.length || !pointInPolygon(pt, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInPolygon(pt, rings[i])) return false;
  return true;
}

export function distToPolygonEdge(pt: Vec2, poly: Poly): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, projectOnSegment(pt, poly[i], poly[(i + 1) % poly.length]).dist);
  return d;
}

export function ensureCCW(p: Poly): Poly {
  return signedArea(p) < 0 ? [...p].reverse() : p;
}

export function bbox(points: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function rectPoly(x0: number, y0: number, x1: number, y1: number): Poly {
  const minX = Math.min(x0, x1),
    maxX = Math.max(x0, x1),
    minY = Math.min(y0, y1),
    maxY = Math.max(y0, y1);
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

/** Remove consecutive duplicates and collinear points. */
export function simplify(p: Poly, tol = 0.5): Poly {
  const out: Poly = [];
  for (const q of p) if (!out.length || dist(out[out.length - 1], q) > tol) out.push(q);
  if (out.length > 1 && dist(out[0], out[out.length - 1]) <= tol) out.pop();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i - 1 + out.length) % out.length];
      const b = out[i];
      const c = out[(i + 1) % out.length];
      const ab = sub(b, a);
      const bc = sub(c, b);
      const l = Math.hypot(ab.x, ab.y) * Math.hypot(bc.x, bc.y);
      if (l > 0 && Math.abs(cross(ab, bc)) / l < 1e-4 && ab.x * bc.x + ab.y * bc.y > 0) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}

// ---------- polygon-clipping adapters ----------
const toRing = (p: Poly): Ring => {
  const r: Ring = p.map((q) => [q.x, q.y] as [number, number]);
  return r;
};
const fromRing = (r: Ring): Poly => {
  const pts = r.map(([x, y]) => ({ x, y }));
  // polygon-clipping closes rings (last == first)
  if (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
  return pts;
};
export const toPC = (rings: PolyWithHoles): PCPolygon => rings.map(toRing);
export const fromMulti = (mp: MultiPolygon): PolyWithHoles[] => mp.map((poly) => poly.map(fromRing));

function validPoly(p: Poly): boolean {
  return p.length >= 3 && area(p) > 1e-6 && p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y));
}

export function union(polys: PolyWithHoles[]): PolyWithHoles[] {
  const geoms = polys.filter((p) => p.length && validPoly(p[0])).map(toPC);
  if (!geoms.length) return [];
  try {
    return fromMulti(polygonClipping.union(geoms[0], ...geoms.slice(1)));
  } catch {
    // robustness fallback: union one by one, skipping failures
    let acc: MultiPolygon = [geoms[0]];
    for (const g of geoms.slice(1)) {
      try {
        acc = polygonClipping.union(acc, g);
      } catch {
        /* skip degenerate */
      }
    }
    return fromMulti(acc);
  }
}

export function difference(subject: PolyWithHoles[], clips: PolyWithHoles[]): PolyWithHoles[] {
  const s = subject.filter((p) => p.length && validPoly(p[0])).map(toPC);
  const c = clips.filter((p) => p.length && validPoly(p[0])).map(toPC);
  if (!s.length) return [];
  if (!c.length) return subject;
  try {
    return fromMulti(polygonClipping.difference(s as MultiPolygon, ...c));
  } catch {
    return subject;
  }
}

export function intersection(a: PolyWithHoles[], b: PolyWithHoles[]): PolyWithHoles[] {
  const s = a.filter((p) => p.length && validPoly(p[0])).map(toPC);
  const c = b.filter((p) => p.length && validPoly(p[0])).map(toPC);
  if (!s.length || !c.length) return [];
  try {
    return fromMulti(polygonClipping.intersection(s as MultiPolygon, c as MultiPolygon));
  } catch {
    return [];
  }
}

/** Width of the minimum-area oriented bounding rectangle (shortest side of a room). */
export function minRectSides(p: Poly): { short: number; long: number; angle: number } {
  let best = { short: 0, long: 0, angle: 0, area: Infinity };
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const d = sub(b, a);
    const l = Math.hypot(d.x, d.y);
    if (l < 1e-6) continue;
    const ux = d.x / l,
      uy = d.y / l;
    let minU = Infinity,
      maxU = -Infinity,
      minV = Infinity,
      maxV = -Infinity;
    for (const q of p) {
      const u = q.x * ux + q.y * uy;
      const v = -q.x * uy + q.y * ux;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    const w = maxU - minU,
      h = maxV - minV;
    if (w * h < best.area - 1e-6)
      best = { short: Math.min(w, h), long: Math.max(w, h), angle: (Math.atan2(uy, ux) * 180) / Math.PI, area: w * h };
  }
  return { short: best.short, long: best.long, angle: best.angle };
}

/** Find a point well inside a polygon (for labels): centroid if inside, otherwise best grid sample. */
export function interiorPoint(rings: PolyWithHoles): Vec2 {
  const outer = rings[0];
  const c = centroid(outer);
  if (pointInRings(c, rings)) return c;
  const b = bbox(outer);
  let best = c;
  let bestD = -1;
  const N = 12;
  for (let i = 1; i < N; i++)
    for (let j = 1; j < N; j++) {
      const q = { x: b.minX + ((b.maxX - b.minX) * i) / N, y: b.minY + ((b.maxY - b.minY) * j) / N };
      if (!pointInRings(q, rings)) continue;
      const d = Math.min(...rings.map((r) => distToPolygonEdge(q, r)));
      if (d > bestD) {
        bestD = d;
        best = q;
      }
    }
  return best;
}
