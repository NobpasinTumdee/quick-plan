import type { Item, Solid, Vec2, Vec3 } from '../model/types';
import { rotate } from '../geometry/vec';
import type { Poly } from '../geometry/polygon';

// ---------- builders (local item coordinates: x right, y front, z up; origin = footprint centre, floor) ----------
export function box(part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, materialId: string): Solid {
  return {
    kind: 'box',
    part,
    min: { x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) },
    max: { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) },
    materialId,
  };
}
export function cyl(part: string, cx: number, cy: number, z0: number, r: number, h: number, materialId: string, axis: 'x' | 'y' | 'z' = 'z'): Solid {
  return { kind: 'cyl', part, center: { x: cx, y: cy, z: z0 }, r, h, axis, materialId };
}
export function prism(part: string, profile: Vec2[], plane: 'xy' | 'xz' | 'yz', from: number, to: number, materialId: string): Solid {
  return { kind: 'prism', part, profile, plane, from, to, materialId };
}

/** Item-local → world transform (mirror on local x, rotate CCW, translate; z offset). */
export function itemTransform(it: Pick<Item, 'x' | 'y' | 'z' | 'rotation' | 'mirrored'>) {
  return {
    p2: (p: Vec2): Vec2 => {
      const q = rotate({ x: it.mirrored ? -p.x : p.x, y: p.y }, it.rotation);
      return { x: q.x + it.x, y: q.y + it.y };
    },
    p3: (p: Vec3): Vec3 => {
      const q = rotate({ x: it.mirrored ? -p.x : p.x, y: p.y }, it.rotation);
      return { x: q.x + it.x, y: q.y + it.y, z: p.z + it.z };
    },
  };
}

/** Item footprint (rotated rectangle) in world coordinates. */
export function itemFootprint(it: Pick<Item, 'x' | 'y' | 'rotation' | 'w' | 'd' | 'mirrored' | 'z'>): Poly {
  const T = itemTransform(it);
  const hw = it.w / 2,
    hd = it.d / 2;
  return [T.p2({ x: -hw, y: -hd }), T.p2({ x: hw, y: -hd }), T.p2({ x: hw, y: hd }), T.p2({ x: -hw, y: hd })];
}

export function itemPoint(it: Item, point: 'left' | 'right' | 'front' | 'back' | 'center'): Vec2 {
  const T = itemTransform(it);
  switch (point) {
    case 'left':
      return T.p2({ x: -it.w / 2, y: 0 });
    case 'right':
      return T.p2({ x: it.w / 2, y: 0 });
    case 'front':
      return T.p2({ x: 0, y: it.d / 2 });
    case 'back':
      return T.p2({ x: 0, y: -it.d / 2 });
    default:
      return { x: it.x, y: it.y };
  }
}

/** Top-view footprint polygon of a solid in local coordinates, with its z range. */
export function solidFootprint(s: Solid): { poly: Poly; z0: number; z1: number; circle?: { c: Vec2; r: number } } {
  switch (s.kind) {
    case 'box':
      return {
        poly: [
          { x: s.min.x, y: s.min.y },
          { x: s.max.x, y: s.min.y },
          { x: s.max.x, y: s.max.y },
          { x: s.min.x, y: s.max.y },
        ],
        z0: s.min.z,
        z1: s.max.z,
      };
    case 'cyl': {
      const c = s.center;
      if (s.axis === 'z') {
        const pts: Poly = [];
        for (let i = 0; i < 24; i++) pts.push({ x: c.x + s.r * Math.cos((i / 24) * Math.PI * 2), y: c.y + s.r * Math.sin((i / 24) * Math.PI * 2) });
        return { poly: pts, z0: c.z, z1: c.z + s.h, circle: { c: { x: c.x, y: c.y }, r: s.r } };
      }
      if (s.axis === 'x')
        return {
          poly: [
            { x: c.x, y: c.y - s.r },
            { x: c.x + s.h, y: c.y - s.r },
            { x: c.x + s.h, y: c.y + s.r },
            { x: c.x, y: c.y + s.r },
          ],
          z0: c.z - s.r,
          z1: c.z + s.r,
        };
      return {
        poly: [
          { x: c.x - s.r, y: c.y },
          { x: c.x + s.r, y: c.y },
          { x: c.x + s.r, y: c.y + s.h },
          { x: c.x - s.r, y: c.y + s.h },
        ],
        z0: c.z - s.r,
        z1: c.z + s.r,
      };
    }
    case 'prism': {
      const xs = s.profile.map((p) => p.x);
      const ys = s.profile.map((p) => p.y);
      if (s.plane === 'xy') return { poly: s.profile, z0: Math.min(s.from, s.to), z1: Math.max(s.from, s.to) };
      if (s.plane === 'xz') {
        // profile (x, z), extruded along y
        return {
          poly: [
            { x: Math.min(...xs), y: Math.min(s.from, s.to) },
            { x: Math.max(...xs), y: Math.min(s.from, s.to) },
            { x: Math.max(...xs), y: Math.max(s.from, s.to) },
            { x: Math.min(...xs), y: Math.max(s.from, s.to) },
          ],
          z0: Math.min(...ys),
          z1: Math.max(...ys),
        };
      }
      // yz: profile (y, z), extruded along x
      return {
        poly: [
          { x: Math.min(s.from, s.to), y: Math.min(...xs) },
          { x: Math.max(s.from, s.to), y: Math.min(...xs) },
          { x: Math.max(s.from, s.to), y: Math.max(...xs) },
          { x: Math.min(s.from, s.to), y: Math.max(...xs) },
        ],
        z0: Math.min(...ys),
        z1: Math.max(...ys),
      };
    }
  }
}

export function solidsZRange(solids: Solid[]): [number, number] {
  let z0 = Infinity,
    z1 = -Infinity;
  for (const s of solids) {
    const f = solidFootprint(s);
    z0 = Math.min(z0, f.z0);
    z1 = Math.max(z1, f.z1);
  }
  return [z0, z1];
}
