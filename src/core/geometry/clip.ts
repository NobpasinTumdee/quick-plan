import type { Vec2 } from '../model/types';
import type { PolyWithHoles } from './polygon';
import { pointInRings } from './polygon';

/** Clip segment ab to the inside of a polygon with holes. Returns inside sub-segments. */
export function clipSegmentToRings(a: Vec2, b: Vec2, rings: PolyWithHoles): [Vec2, Vec2][] {
  const ts: number[] = [0, 1];
  const dx = b.x - a.x,
    dy = b.y - a.y;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i],
        q = ring[(i + 1) % ring.length];
      const ex = q.x - p.x,
        ey = q.y - p.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den;
      const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
  }
  ts.sort((x, y) => x - y);
  const out: [Vec2, Vec2][] = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i],
      t1 = ts[i + 1];
    if (t1 - t0 < 1e-9) continue;
    const m = { x: a.x + dx * ((t0 + t1) / 2), y: a.y + dy * ((t0 + t1) / 2) };
    if (pointInRings(m, rings)) out.push([{ x: a.x + dx * t0, y: a.y + dy * t0 }, { x: a.x + dx * t1, y: a.y + dy * t1 }]);
  }
  return out;
}
