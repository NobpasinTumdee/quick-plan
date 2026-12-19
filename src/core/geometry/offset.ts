import type { Vec2 } from '../model/types';
import { add, lineIntersect, mul, norm, perp, sub } from './vec';

/**
 * Offset a polyline by `d` to the LEFT of its direction (negative = right), mitring the joints.
 * Used to turn a wall's face "location line" into its centreline.
 */
export function offsetPolyline(pts: Vec2[], d: number, closed: boolean): Vec2[] {
  const n = pts.length;
  if (n < 2 || d === 0) return pts.map((p) => ({ ...p }));
  const segs: { p: Vec2; dir: Vec2 }[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dir = norm(sub(b, a));
    segs.push({ p: add(a, mul(perp(dir), d)), dir });
  }
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = closed ? segs[(i - 1 + count) % count] : segs[i - 1];
    const next = closed ? segs[i % count] : segs[i];
    if (!prev && next) out.push(next.p);
    else if (prev && !next) out.push(add(pts[i], mul(perp(prev.dir), d)));
    else if (prev && next) {
      const x = lineIntersect(prev.p, prev.dir, next.p, next.dir);
      out.push(x ?? add(pts[i], mul(perp(next.dir), d)));
    }
  }
  return out;
}
