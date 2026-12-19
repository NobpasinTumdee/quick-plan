import { describe, expect, it } from 'vitest';
import { createFromTemplate } from '../templates';
import { createProject } from '../model/factory';
import { buildScene } from '../scene/buildScene';
import { projectScene, visibleFraction, basisLooking } from './viewEngine';
import { buildElevationDrawing, buildOrtho3Drawing, buildSectionDrawing, buildViewDrawing, sectionView, ortho3View, viewMarkers, markerAt } from './views';
import { defaultViewStyle } from '../model/defaults';
import { at, rect, room, wallProps } from '../templates/builder';
import { addWall } from '../geometry/wallGraph';
import type { Project, ViewDef } from '../model/types';

const tr = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${JSON.stringify(p)}` : k);

/** Bathroom 2.0 × 2.4 m; WC against the far (top) wall; a partition 1 m in front of it; viewer looking +y. */
function bathScene(partition: 'glass' | 'wall' | 'cabinet', opacity?: number): { p: Project; wcId: string } {
  const p = createProject('t');
  const L = p.levels[0];
  const r = rect(0, 0, 2000, 2400);
  room(L, r, wallProps(p, 'brick-half'), 'bath', 'bathroom');
  const wc = at(L, 'wc', 1000, 2400 - 350, 180);
  if (partition === 'glass') at(L, 'glass-partition', 1000, 1000, 0, { w: 1800 });
  if (partition === 'cabinet') at(L, 'shoe-cabinet', 1000, 1000, 0, { w: 1800, d: 400, h: 2000, opacity });
  if (partition === 'wall') {
    addWall(L, { x: 0, y: 1000 }, { x: 2000, y: 1000 }, wallProps(p, 'brick-half'), {});
    L.nodes = [...L.nodes];
  }
  return { p, wcId: wc.id };
}

function elevationFraction(p: Project, id: string): number {
  const scene = buildScene(p);
  // cut just inside the room so its own near wall does not hide the subject
  const b = basisLooking({ x: 1000, y: 500, z: 0 }, { x: 0, y: 1, z: 0 });
  const pv = projectScene(scene, { basis: b, style: defaultViewStyle(), scale: 50, cut: true });
  return visibleFraction(pv, id);
}

describe('projection engine — occlusion', () => {
  it('a glass partition does not hide the WC behind it, a solid wall does', () => {
    const g = bathScene('glass');
    expect(elevationFraction(g.p, g.wcId)).toBeGreaterThan(0.95);
    const w = bathScene('wall');
    expect(elevationFraction(w.p, w.wcId)).toBeLessThan(0.05);
  });

  it("an object's opacity changes what it hides", () => {
    const solid = bathScene('cabinet');
    // the cabinet stands on a plinth/legs: only the WC base below it stays visible
    expect(elevationFraction(solid.p, solid.wcId)).toBeLessThan(0.2);
    const half = bathScene('cabinet', 0.5);
    expect(elevationFraction(half.p, half.wcId)).toBeGreaterThan(0.95);
    // the fill of the half-transparent cabinet is drawn with that opacity
    const scene = buildScene(half.p);
    const pv = projectScene(scene, { basis: basisLooking({ x: 1000, y: 500, z: 0 }, { x: 0, y: 1, z: 0 }), style: defaultViewStyle(), scale: 50, cut: true });
    const cabId = half.p.levels[0].items.find((i) => i.catalogId === 'shoe-cabinet')!.id;
    const fills = pv.prims.filter((q) => q.t === 'polygon' && q.id === cabId && q.fill);
    expect(fills.length).toBeGreaterThan(0);
    for (const f of fills) if (f.t === 'polygon') expect(f.fill!.opacity).toBe(0.5);
  });
});

describe('views on the master-bedroom template', () => {
  const p = createFromTemplate('master-suite', 'm');
  const elevs = p.views.filter((v): v is Extract<ViewDef, { kind: 'elevation' }> => v.kind === 'elevation');

  it('has interior elevations A–D, a section and a wardrobe 3-view', () => {
    expect(elevs.map((v) => v.tag)).toEqual(['A', 'B', 'C', 'D']);
    expect(p.views.some((v) => v.kind === 'section')).toBe(true);
    expect(p.views.some((v) => v.kind === 'ortho3')).toBe(true);
  });

  it('the bed-wall elevation shows the bed, bedside tables and outlets at +0.65 with height dimensions', () => {
    const A = elevs.find((v) => v.tag === 'A')!; // looking +y at the bed wall
    const d = buildElevationDrawing(p, A, { tr });
    const L = p.levels[0];
    const ids = new Set(d.prims.map((q) => q.id));
    const bed = L.items.find((i) => i.catalogId === 'bed')!;
    const tables = L.items.filter((i) => i.catalogId === 'bedside-table');
    expect(ids.has(bed.id)).toBe(true);
    for (const t of tables) expect(ids.has(t.id)).toBe(true);
    const outlets = L.mep.filter((m) => m.kind === 'outlet' && m.z === 650);
    expect(outlets).toHaveLength(2);
    for (const o of outlets) expect(ids.has(o.id)).toBe(true);
    const texts = d.prims.filter((q) => q.t === 'text').map((q) => (q.t === 'text' ? q.text : ''));
    expect(texts.some((t) => t.includes('+0.65'))).toBe(true);
    expect(texts).toContain('0.65'); // height dimension floor → outlet
    expect(texts).toContain('2.60'); // ceiling height in the chain (floor → ceiling)
    expect(texts.some((t) => t.startsWith('±0.00'))).toBe(true);
    // the outlets are not hidden by the bedside tables (they sit above them)
    for (const o of outlets) expect(visibleFraction(d.projected![0], o.id)).toBeGreaterThan(0.9);
  });

  it('section cuts walls with hatch and keeps what lies behind', () => {
    const s = p.views.find((v) => v.kind === 'section') as Extract<ViewDef, { kind: 'section' }>;
    const d = buildSectionDrawing(p, s, { tr });
    const cutWalls = d.prims.filter((q) => q.t === 'polygon' && q.layer === 'A-WALL' && q.fill?.hatch);
    expect(cutWalls.length).toBeGreaterThan(0);
    expect(d.projected![0].cuts.some((c) => c.solid.category === 'wall')).toBe(true);
    const ids = new Set(d.prims.map((q) => q.id));
    const basin = p.levels[0].items.find((i) => i.catalogId === 'basin-counter')!;
    expect(ids.has(basin.id)).toBe(true);
  });

  it('every view kind builds', () => {
    for (const v of p.views) {
      const d = buildViewDrawing(p, v, { tr });
      expect(d.prims.length, v.kind).toBeGreaterThan(0);
      expect(Number.isFinite(d.bounds.minX), v.kind).toBe(true);
    }
  });

  it('wardrobe 3-view: first angle puts Top below and Left to the right; third angle puts Top above and Right to the right', () => {
    const o = p.views.find((v) => v.kind === 'ortho3') as Extract<ViewDef, { kind: 'ortho3' }>;
    const first = buildOrtho3Drawing(p, { ...o, projection: 'first' }, { tr });
    const L1 = first.layout;
    const wr = p.levels[0].items.find((i) => i.catalogId === 'wardrobe')!;
    // front view width = wardrobe width, height = wardrobe height
    expect(L1.front.bounds.maxX - L1.front.bounds.minX).toBeCloseTo(wr.w, 0);
    expect(L1.front.bounds.maxY - L1.front.bounds.minY).toBeCloseTo(wr.h, 0);
    expect(L1.top.bounds.maxY + L1.top.dy).toBeLessThan(L1.front.bounds.minY);
    expect(L1.top.bounds.maxY - L1.top.bounds.minY).toBeCloseTo(L1.side.bounds.maxX - L1.side.bounds.minX, 0);
    expect(Math.abs(L1.top.bounds.maxY - L1.top.bounds.minY - wr.d)).toBeLessThan(40);
    expect(L1.side.which).toBe('left');
    expect(L1.side.bounds.minX + L1.side.dx).toBeGreaterThan(L1.front.bounds.maxX);
    // shared alignment: top under front (same x), side beside front (same y)
    expect(L1.top.bounds.minX).toBeCloseTo(L1.front.bounds.minX, 0);
    expect(L1.side.bounds.minY).toBeCloseTo(L1.front.bounds.minY, 0);
    // 20 mm paper gap at the view scale
    expect(L1.front.bounds.minY - (L1.top.bounds.maxY + L1.top.dy)).toBeCloseTo(20 * o.scale, 0);
    const third = buildOrtho3Drawing(p, { ...o, projection: 'third' }, { tr }).layout;
    expect(third.top.bounds.minY + third.top.dy).toBeGreaterThan(third.front.bounds.maxY);
    expect(third.side.which).toBe('right');
  });

  it('draws markers on the plan and finds the view under a double-click', () => {
    const L = p.levels[0];
    const { hits } = viewMarkers(p, L, 50);
    expect(hits.length).toBeGreaterThanOrEqual(6);
    const s = p.views.find((v) => v.kind === 'section')!;
    const h = hits.find((x) => x.viewId === s.id)!;
    expect(markerAt(p, L, 50, h.p)).toBe(s.id);
  });

  it('a new section view from a line has the next tag', () => {
    const v = sectionView(p.levels[0], { x: 0, y: 0 }, { x: 1000, y: 0 }, '2', tr);
    expect(v.tag).toBe('2');
    expect(ortho3View({ type: 'level', ids: [] }, 0, 'x').projection).toBe('first');
  });
});
