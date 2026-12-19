import { describe, expect, it } from 'vitest';
import { calibrateUnderlay, underlayToModel } from './underlay';
import type { Underlay } from './types';

const base: Underlay = { assetId: 'a', scale: 10, rotation: 0, offset: { x: 1000, y: 2000 }, opacity: 0.5, locked: false };

describe('underlay calibration', () => {
  it('maps pixels with y flipped', () => {
    expect(underlayToModel(base, { x: 100, y: 50 })).toEqual({ x: 2000, y: 1500 });
  });
  it('scales so the measured span becomes the real distance, keeping the first point fixed', () => {
    // pixels (100,0) and (400,0) are 3000 mm apart at 10 mm/px; the drawing says 4.5 m
    const a = underlayToModel(base, { x: 100, y: 0 });
    const b = underlayToModel(base, { x: 400, y: 0 });
    const c = calibrateUnderlay(base, a, b, 4500);
    expect(c.scale).toBeCloseTo(15);
    const a2 = underlayToModel(c, { x: 100, y: 0 });
    const b2 = underlayToModel(c, { x: 400, y: 0 });
    expect(a2.x).toBeCloseTo(a.x, 0);
    expect(Math.hypot(b2.x - a2.x, b2.y - a2.y)).toBeCloseTo(4500, 0);
  });
  it('ignores degenerate input', () => {
    expect(calibrateUnderlay(base, { x: 0, y: 0 }, { x: 0, y: 0 }, 1000)).toBe(base);
  });
});
