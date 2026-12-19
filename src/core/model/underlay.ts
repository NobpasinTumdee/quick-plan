import type { Underlay, Vec2 } from './types';

/** Image pixel (u, v) (v down) → model mm: offset + R(rotation)·(u·scale, −v·scale). */
export function underlayToModel(u: Underlay, px: Vec2): Vec2 {
  const a = (u.rotation * Math.PI) / 180;
  const x = px.x * u.scale,
    y = -px.y * u.scale;
  return { x: u.offset.x + x * Math.cos(a) - y * Math.sin(a), y: u.offset.y + x * Math.sin(a) + y * Math.cos(a) };
}

/**
 * Two points clicked on the underlay are really `real` mm apart: scale the image about the first
 * point so the measured distance becomes the real one (that point stays where it is).
 */
export function calibrateUnderlay(u: Underlay, a: Vec2, b: Vec2, real: number): Underlay {
  const measured = Math.hypot(b.x - a.x, b.y - a.y);
  if (measured < 1 || !(real > 0)) return u;
  const k = real / measured;
  return { ...u, scale: u.scale * k, offset: { x: Math.round(a.x + (u.offset.x - a.x) * k), y: Math.round(a.y + (u.offset.y - a.y) * k) } };
}
