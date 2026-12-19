import type { Vec2 } from '../model/types';

export const EPS = 1e-9;

export const v2 = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);
export const dist2 = (a: Vec2, b: Vec2): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const mid = (a: Vec2, b: Vec2): Vec2 => lerp(a, b, 0.5);
export const eq = (a: Vec2, b: Vec2, tol = 1e-6): boolean => dist(a, b) <= tol;

export function norm(a: Vec2): Vec2 {
  const l = len(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}
/** Left normal (CCW 90°). */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });

export const deg = (rad: number): number => (rad * 180) / Math.PI;
export const rad = (d: number): number => (d * Math.PI) / 180;

/** Angle of a vector in degrees, [0, 360). */
export function angleOf(a: Vec2): number {
  const d = deg(Math.atan2(a.y, a.x));
  return d < 0 ? d + 360 : d;
}
export const fromAngle = (degrees: number, length = 1): Vec2 => ({
  x: Math.cos(rad(degrees)) * length,
  y: Math.sin(rad(degrees)) * length,
});
export function rotate(p: Vec2, degrees: number, about: Vec2 = { x: 0, y: 0 }): Vec2 {
  const c = Math.cos(rad(degrees));
  const s = Math.sin(rad(degrees));
  const dx = p.x - about.x;
  const dy = p.y - about.y;
  return { x: about.x + dx * c - dy * s, y: about.y + dx * s + dy * c };
}
export const normAngle = (d: number): number => ((d % 360) + 360) % 360;

/** Intersection of infinite lines p + t·d and q + s·e. Returns null for (near-)parallel lines. */
export function lineIntersect(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9 * Math.max(1, len(d) * len(e))) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}

export interface SegProjection {
  t: number;
  point: Vec2;
  dist: number;
}
/** Closest point on segment ab to p (t clamped to [0,1]). */
export function projectOnSegment(p: Vec2, a: Vec2, b: Vec2): SegProjection {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  let t = l2 < EPS ? 0 : dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  const point = add(a, mul(ab, t));
  return { t, point, dist: dist(p, point) };
}
/** Projection onto the infinite line through a,b (t unclamped). */
export function projectOnLine(p: Vec2, a: Vec2, b: Vec2): SegProjection {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 < EPS ? 0 : dot(sub(p, a), ab) / l2;
  const point = add(a, mul(ab, t));
  return { t, point, dist: dist(p, point) };
}

/** Proper segment intersection (excluding touching at endpoints within tol along each segment). */
export function segmentIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): { p: Vec2; t: number; u: number } | null {
  const r = sub(b, a);
  const s = sub(d, c);
  const den = cross(r, s);
  if (Math.abs(den) < EPS) return null;
  const t = cross(sub(c, a), s) / den;
  const u = cross(sub(c, a), r) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { p: add(a, mul(r, t)), t, u };
}

export const roundV = (p: Vec2): Vec2 => ({ x: Math.round(p.x), y: Math.round(p.y) });
