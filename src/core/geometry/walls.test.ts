import { describe, expect, it } from 'vitest';
import type { Vec2, Wall } from '../model/types';
import { addWall, deleteWalls, type WallGraph, type WallProps, mergeCoincidentNodes, moveNode, connectNodeToWalls } from './wallGraph';
import { computeWallGeometry, type WallGeom } from './wallJoins';
import { area, union, signedArea, pointInPolygon } from './polygon';

const props = (thickness = 100): WallProps => ({
  thickness,
  height: 'level',
  baseOffset: 0,
  kind: 'interior',
  presetId: 'brick-half',
  finishLeft: { materialId: 'mat-paint-white' },
  finishRight: { materialId: 'mat-paint-white' },
  layerId: 'layer-A-WALL',
});

const graph = (): WallGraph => ({ nodes: [], walls: [], openings: [] });
const P = (x: number, y: number): Vec2 => ({ x, y });

function geom(g: WallGraph) {
  return computeWallGeometry(g.nodes, g.walls);
}
function wallBy(g: WallGraph, a: Vec2, b: Vec2): Wall {
  const w = g.walls.find((w) => {
    const na = g.nodes.find((n) => n.id === w.a)!;
    const nb = g.nodes.find((n) => n.id === w.b)!;
    return (na.x === a.x && na.y === a.y && nb.x === b.x && nb.y === b.y) || (na.x === b.x && na.y === b.y && nb.x === a.x && nb.y === a.y);
  });
  if (!w) throw new Error('wall not found');
  return w;
}
const close = (p: Vec2, q: Vec2) => {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
};
function validGeom(g: WallGeom) {
  for (const p of g.polygon) {
    expect(Number.isFinite(p.x)).toBe(true);
    expect(Number.isFinite(p.y)).toBe(true);
  }
  expect(area(g.polygon)).toBeGreaterThan(0);
}
function unionArea(g: WallGraph): { outer: number; holes: number[] } {
  const G = geom(g);
  const u = union([...[...G.walls.values()].map((w) => [w.polygon]), ...G.junctionFills.map((f) => [f.polygon])]);
  expect(u.length).toBe(1);
  return { outer: area(u[0][0]), holes: u[0].slice(1).map(area) };
}

describe('wall joins', () => {
  it('free wall = butt caps (rectangle)', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props(100));
    const w = [...geom(g).walls.values()][0];
    close(w.leftA, P(0, 50));
    close(w.rightA, P(0, -50));
    close(w.leftB, P(1000, 50));
    close(w.rightB, P(1000, -50));
    expect(area(w.polygon)).toBeCloseTo(100_000, 3);
  });

  it('L corner is mitred', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props(100));
    addWall(g, P(1000, 0), P(1000, 1000), props(100));
    expect(g.nodes.length).toBe(3);
    const G = geom(g);
    const h = G.walls.get(wallBy(g, P(0, 0), P(1000, 0)).id)!;
    const v = G.walls.get(wallBy(g, P(1000, 0), P(1000, 1000)).id)!;
    close(h.leftB, P(950, 50)); // inner corner
    close(h.rightB, P(1050, -50)); // outer corner
    close(v.rightA, P(1050, -50));
    close(v.leftA, P(950, 50));
    const u = unionArea(g);
    // horizontal arm 1050×100 + vertical arm 100×950
    expect(u.outer).toBeCloseTo(1050 * 100 + 100 * 950, 0);
  });

  it('T junction: main wall stays continuous, branch trims to its face', () => {
    const g = graph();
    addWall(g, P(0, 0), P(2000, 0), props(200));
    addWall(g, P(1000, 0), P(1000, 1000), props(100)); // ends mid-wall → split
    expect(g.walls.length).toBe(3);
    const G = geom(g);
    const branch = G.walls.get(wallBy(g, P(1000, 0), P(1000, 1000)).id)!;
    // branch starts at the main wall's top face (y = 100)
    close(branch.rightA, P(1050, 100));
    close(branch.leftA, P(950, 100));
    const left = G.walls.get(wallBy(g, P(0, 0), P(1000, 0)).id)!;
    const right = G.walls.get(wallBy(g, P(1000, 0), P(2000, 0)).id)!;
    // bottom face continuous at y = -100
    close(left.rightB, P(1000, -100));
    close(right.rightA, P(1000, -100));
    const u = unionArea(g);
    expect(u.outer).toBeCloseTo(2000 * 200 + 100 * 900, 0);
  });

  it('X junction splits both walls', () => {
    const g = graph();
    addWall(g, P(-1000, 0), P(1000, 0), props(100));
    addWall(g, P(0, -1000), P(0, 1000), props(100));
    expect(g.walls.length).toBe(4);
    expect(g.nodes.length).toBe(5);
    const G = geom(g);
    for (const w of G.walls.values()) validGeom(w);
    const u = unionArea(g);
    expect(u.outer).toBeCloseTo(2000 * 100 + 2000 * 100 - 100 * 100, 0);
  });

  it('3-way at 120°', () => {
    const g = graph();
    const c = P(0, 0);
    for (const ang of [90, 210, 330]) {
      const r = (ang * Math.PI) / 180;
      addWall(g, c, P(Math.round(1000 * Math.cos(r)), Math.round(1000 * Math.sin(r))), props(100));
    }
    expect(g.nodes.length).toBe(4);
    const G = geom(g);
    for (const w of G.walls.values()) validGeom(w);
    const u = unionArea(g);
    expect(u.holes.length).toBe(0);
    // each arm ≈ 1000×100 minus the shared centre triangle
    expect(u.outer).toBeGreaterThan(3 * 100 * 900);
    expect(u.outer).toBeLessThan(3 * 100 * 1000);
  });

  it('acute 30° corner uses a bevel on the outer side, stays finite', () => {
    const g = graph();
    addWall(g, P(0, 0), P(2000, 0), props(100));
    addWall(g, P(0, 0), P(Math.round(2000 * Math.cos(Math.PI / 6)), Math.round(2000 * Math.sin(Math.PI / 6))), props(100));
    const G = geom(g);
    expect(G.junctionFills.length).toBe(1);
    for (const w of G.walls.values()) {
      validGeom(w);
      for (const p of w.polygon) expect(Math.hypot(p.x, p.y)).toBeLessThan(2100);
    }
    unionArea(g);
  });

  it('collinear walls with different thickness make a step', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props(200));
    addWall(g, P(1000, 0), P(2000, 0), props(100));
    const G = geom(g);
    const a = G.walls.get(wallBy(g, P(0, 0), P(1000, 0)).id)!;
    const b = G.walls.get(wallBy(g, P(1000, 0), P(2000, 0)).id)!;
    close(a.leftB, P(1000, 100));
    close(b.leftA, P(1000, 50));
    const u = unionArea(g);
    expect(u.outer).toBeCloseTo(1000 * 200 + 1000 * 100, 0);
  });

  it('very short walls stay valid', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props(200));
    addWall(g, P(1000, 0), P(1000, 30), props(200));
    addWall(g, P(1000, 30), P(2000, 30), props(200));
    const G = geom(g);
    for (const w of G.walls.values()) validGeom(w);
    unionArea(g);
  });

  it('3000×4000 clear room with 100 mm walls → 12.00 m² hole', () => {
    const g = graph();
    // centreline rectangle = clear size + thickness
    const pts = [P(-50, -50), P(3050, -50), P(3050, 4050), P(-50, 4050)];
    for (let i = 0; i < 4; i++) addWall(g, pts[i], pts[(i + 1) % 4], props(100));
    expect(g.walls.length).toBe(4);
    expect(g.nodes.length).toBe(4);
    const u = unionArea(g);
    expect(u.holes.length).toBe(1);
    expect(u.holes[0] / 1e6).toBeCloseTo(12.0, 6);
  });
});

describe('wall graph', () => {
  it('connects to existing nodes, does not duplicate overlapping walls', () => {
    const g = graph();
    addWall(g, P(0, 0), P(3000, 0), props());
    addWall(g, P(1000, 0), P(2000, 0), props()); // fully overlapping → splits, no new wall
    expect(g.walls.length).toBe(3);
    const total = g.walls.reduce((s, w) => {
      const a = g.nodes.find((n) => n.id === w.a)!;
      const b = g.nodes.find((n) => n.id === w.b)!;
      return s + Math.hypot(a.x - b.x, a.y - b.y);
    }, 0);
    expect(total).toBe(3000);
  });

  it('deleting a branch heals the T split', () => {
    const g = graph();
    addWall(g, P(0, 0), P(2000, 0), props());
    const [branch] = addWall(g, P(1000, 0), P(1000, 1000), props());
    expect(g.walls.length).toBe(3);
    deleteWalls(g, [branch]);
    expect(g.walls.length).toBe(1);
    expect(g.nodes.length).toBe(2);
  });

  it('healing keeps opening positions', () => {
    const g = graph();
    const [w0] = addWall(g, P(0, 0), P(2000, 0), props());
    g.openings.push({ id: 'o1', wallId: w0, offset: 1500, width: 800, height: 2000, sill: 0, category: 'door', type: 'single-swing', frame: { width: 50, depth: 100, materialId: 'm' }, leafCount: 1, params: {}, tag: 'D1', layerId: 'l' });
    const [branch] = addWall(g, P(1000, 0), P(1000, 1000), props());
    const o = g.openings[0];
    expect(o.wallId).not.toBe(w0);
    expect(o.offset).toBe(500);
    deleteWalls(g, [branch]);
    expect(g.openings[0].offset).toBe(1500);
  });

  it('dragging a node onto another merges it', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props());
    addWall(g, P(2000, 0), P(2000, 1000), props());
    const n = g.nodes.find((x) => x.x === 1000)!;
    moveNode(g, n.id, P(2000, 0));
    mergeCoincidentNodes(g);
    expect(g.nodes.length).toBe(3);
  });

  it('dragging a node onto a wall makes a T', () => {
    const g = graph();
    addWall(g, P(0, 0), P(2000, 0), props());
    addWall(g, P(1000, 500), P(1000, 1500), props());
    const n = g.nodes.find((x) => x.x === 1000 && x.y === 500)!;
    moveNode(g, n.id, P(1000, 0));
    connectNodeToWalls(g, n.id);
    expect(g.walls.length).toBe(3);
  });

  it('polygons are CCW-agnostic for hit testing', () => {
    const g = graph();
    addWall(g, P(0, 0), P(1000, 0), props(100));
    const w = [...geom(g).walls.values()][0];
    expect(pointInPolygon(P(500, 10), w.polygon)).toBe(true);
    expect(pointInPolygon(P(500, 80), w.polygon)).toBe(false);
    expect(Math.abs(signedArea(w.polygon))).toBeGreaterThan(0);
  });
});
