import { describe, expect, it } from 'vitest';
import type { Annotation, Level, Vec2 } from '../model/types';
import { createLevel, createRoom } from '../model/factory';
import { addWall, moveNode, type WallProps } from '../geometry/wallGraph';
import { createOpening } from '../geometry/openings';
import { DEFAULT_DIM_STYLE } from '../model/defaults';
import { autoDimensions } from './autoDim';
import { findAnchor, resolveAnchor } from './anchors';
import { annotationPoints, annotationPrims } from '../projection/planAnnotations';
import { chainValues, dimAxis, drawDimension, readableAngle } from '../projection/dimensions';
import { wallGeometryOf } from '../geometry/levelGeometry';

const props = (t = 100): WallProps => ({
  thickness: t,
  height: 'level',
  baseOffset: 0,
  kind: 'exterior',
  presetId: 'brick-half',
  finishLeft: { materialId: 'mat-paint-white' },
  finishRight: { materialId: 'mat-paint-white' },
  layerId: 'layer-A-WALL',
});
const P = (x: number, y: number): Vec2 => ({ x, y });

/** Two rooms side by side (3000 + 2000) × 4000, centreline coordinates, 100 walls; door + window on the bottom. */
function plan(): Level {
  const L = createLevel('L1');
  const pts = [P(0, 0), P(5000, 0), P(5000, 4000), P(0, 4000)];
  for (let i = 0; i < 4; i++) addWall(L, pts[i], pts[(i + 1) % 4], props());
  addWall(L, P(3000, 0), P(3000, 4000), props());
  const bottomLeft = L.walls.find((w) => {
    const a = L.nodes.find((n) => n.id === w.a)!;
    const b = L.nodes.find((n) => n.id === w.b)!;
    return a.y === 0 && b.y === 0 && Math.min(a.x, b.x) === 0;
  })!;
  const a = L.nodes.find((n) => n.id === bottomLeft.a)!;
  const fromA = (x: number) => (a.x === 0 ? x : 3000 - x);
  L.openings.push(createOpening('window', 'sliding-2', bottomLeft.id, fromA(1500), { tag: 'W1', width: 1200 }));
  L.rooms.push(createRoom(P(1500, 2000), 'A', 'bedroom'), createRoom(P(4000, 2000), 'B', 'bathroom'));
  return L;
}

function values(L: Level, a: Annotation): number[] {
  const { pts } = annotationPoints(L, a);
  const dir = a.kind === 'dim-chain' || a.kind === 'dim-linear' ? a.dir : 'aligned';
  return chainValues(pts, dimAxis(pts[0], pts[pts.length - 1], dir)).map(Math.round);
}

describe('dimension drawing', () => {
  it('keeps text readable from the bottom or the right', () => {
    expect(readableAngle(0)).toBe(0);
    expect(readableAngle(180)).toBe(0);
    expect(readableAngle(90)).toBe(90);
    expect(readableAngle(270)).toBe(90);
    expect(readableAngle(200)).toBe(20);
    expect(readableAngle(-30)).toBe(-30);
  });

  it('draws extension lines, ticks and a formatted value', () => {
    const prims = drawDimension([P(0, 0), P(3000, 0)], 'horizontal', -500, { style: DEFAULT_DIM_STYLE, scale: 50, format: (v) => (v / 1000).toFixed(2) });
    const texts = prims.filter((p) => p.t === 'text');
    expect(texts).toHaveLength(1);
    expect((texts[0] as { text: string }).text).toBe('3.00');
    // dim line + 2 extension lines + 2 ticks
    expect(prims.filter((p) => p.t === 'line')).toHaveLength(5);
    // text is above the line (larger y than the dimension line at y=-500)
    expect((texts[0] as { p: Vec2 }).p.y).toBeGreaterThan(-500);
  });
});

describe('associative dimensions', () => {
  it('follow a moved wall and turn free (warning) when the anchor is deleted', () => {
    const L = plan();
    const geo = wallGeometryOf(L);
    const right = [...geo.walls.values()].find((g) => Math.abs(g.a.x - 5000) < 1 && Math.abs(g.b.x - 5000) < 1)!;
    const left = [...geo.walls.values()].find((g) => Math.abs(g.a.x) < 1 && Math.abs(g.b.x) < 1)!;
    const a = findAnchor(L, P(-50, 2000), 30);
    const b = findAnchor(L, P(5050, 2000), 30);
    expect(a.ref.t).toBe('wallFace');
    expect(b.ref.t).toBe('wallFace');
    const dim: Annotation = { id: 'd1', kind: 'dim-linear', a: a.ref, b: b.ref, dir: 'horizontal', offset: 0 };
    L.annotations.push(dim);
    expect(values(L, dim)).toEqual([5100]);
    // move the right wall 500 mm outward
    const wr = L.walls.find((w) => w.id === right.id)!;
    for (const nid of [wr.a, wr.b]) {
      const n = L.nodes.find((x) => x.id === nid)!;
      moveNode(L, nid, P(n.x + 500, n.y));
    }
    L.nodes = [...L.nodes];
    expect(values(L, dim)).toEqual([5600]);
    void left;
    // delete the right wall: dimension keeps last position but is flagged lost
    L.walls = L.walls.filter((w) => w.id !== right.id);
    const r = annotationPoints(L, dim);
    expect(r.lost).toBe(true);
    const prims = annotationPrims(L, dim, { style: DEFAULT_DIM_STYLE, scale: 50, format: String, northAngle: 90 });
    expect(prims.some((p) => 's' in p && p.s?.color === 'warn')).toBe(true);
    expect(resolveAnchor(L, b.ref)).toBeNull();
  });
});

describe('auto-dimension', () => {
  it('creates 3 rows on the side with openings and junctions, sums matching the overall size', () => {
    const L = plan();
    const dims = autoDimensions(L, DEFAULT_DIM_STYLE, 50);
    L.annotations.push(...dims);
    const chains = dims.filter((d) => d.kind === 'dim-chain') as Extract<Annotation, { kind: 'dim-chain' }>[];
    // bottom side (horizontal, below y=0): openings, segments, overall
    const bottom = chains.filter((c) => c.dir === 'horizontal' && annotationPoints(L, c).pts[0].y < 10);
    expect(bottom).toHaveLength(3);
    const rows = bottom.map((c) => values(L, c));
    const sums = rows.map((r) => r.reduce((s, v) => s + v, 0));
    expect(sums).toEqual([5100, 5100, 5100]);
    expect(rows[2]).toEqual([5100]);
    // segments: outer corner → centre of the T-junction wall → corner
    expect(rows[1]).toEqual([3050, 2050]);
    // openings row includes the 1200 window centred at 1500
    expect(rows[0]).toContain(1200);
    expect(rows[0][0]).toBe(950);
    // rows are spaced outward: overall furthest
    const ys = bottom.map((c) => annotationPoints(L, c).pts[0].y + c.offset);
    expect(ys[0]).toBeGreaterThan(ys[1]);
    expect(ys[1]).toBeGreaterThan(ys[2]);
    // top side has no openings: segments + overall
    const top = chains.filter((c) => c.dir === 'horizontal' && annotationPoints(L, c).pts[0].y > 3000);
    expect(top).toHaveLength(2);
    // clear room sizes
    const lin = dims.filter((d) => d.kind === 'dim-linear');
    const clear = lin.map((d) => values(L, d)[0]).sort((a, b) => a - b);
    expect(clear).toEqual([1900, 2900, 3900, 3900]);
  });
});
