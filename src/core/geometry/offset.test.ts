import { describe, expect, it } from 'vitest';
import { offsetPolyline } from './offset';

describe('offsetPolyline', () => {
  it('offsets an open L to the right', () => {
    const r = offsetPolyline([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], -50, false);
    expect(r[0]).toEqual({ x: 0, y: -50 });
    expect(r[1].x).toBeCloseTo(1050);
    expect(r[1].y).toBeCloseTo(-50);
    expect(r[2].x).toBeCloseTo(1050);
  });
  it('offsets a closed CCW square outward (right)', () => {
    const sq = [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 4000 }, { x: 0, y: 4000 }];
    const r = offsetPolyline(sq, -50, true);
    expect(r[0].x).toBeCloseTo(-50);
    expect(r[0].y).toBeCloseTo(-50);
    expect(r[2].x).toBeCloseTo(3050);
    expect(r[2].y).toBeCloseTo(4050);
  });
});
