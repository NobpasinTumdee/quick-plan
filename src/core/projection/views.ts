import type { DimStyle, Id, Level, Project, Vec2, Vec3, ViewDef, ViewStyle, ViewSubject } from '../model/types';
import { buildScene, type SceneSolid } from '../scene/buildScene';
import { basisLooking, depthOf, projectPt, projectScene, type Basis, type HalfSpace, type ProjectedView } from './viewEngine';
import { drawDimension } from './dimensions';
import { planAnnotationPrims } from './planAnnotations';
import { LW, primsBounds, type Prim2D, type ViewDrawing } from './prim';
import { buildPlanDrawing } from './plan';
import { formatDim, formatLevel } from '../units/format';
import { add, dot, fromAngle, mul, perp, sub } from '../geometry/vec';
import { resolveRooms } from '../geometry/rooms';
import { bbox, pointInRings } from '../geometry/polygon';
import { openingGeoms } from '../geometry/openings';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { defaultViewStyle } from '../model/defaults';
import { newId } from '../model/ids';
import { planWallPrims } from './planWalls';
import { openingCutouts } from './planOpenings';
import { itemFootprint } from '../scene/solids';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface ViewBuildOptions {
  tr: Translate;
  hiddenLayers?: Set<string>;
}

const levelsOf = (p: Project, ids: Id[] | 'all') => (ids === 'all' ? p.levels.map((l) => l.id) : ids);

function fmt(p: Project) {
  return (mm: number) => formatDim(mm, p.settings.displayUnit);
}
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

/** Offset (signed) that puts a dimension line `dist` away from its anchors on the side `toward`. */
function offsetToward(u: Vec2, toward: Vec2, distance: number): number {
  return dot(perp(u), toward) >= 0 ? distance : -distance;
}

function dims(points: Vec2[], dir: 'horizontal' | 'vertical', toward: Vec2, distance: number, style: DimStyle, scale: number, format: (n: number) => string): Prim2D[] {
  const pts = points.filter((p, i) => i === 0 || Math.abs(dir === 'horizontal' ? p.x - points[i - 1].x : p.y - points[i - 1].y) > 1);
  if (pts.length < 2) return [];
  const u = dir === 'horizontal' ? { x: 1, y: 0 } : { x: 0, y: 1 };
  return drawDimension(pts, dir, offsetToward(u, toward, distance), { style, scale, format, layer: 'A-DIMS' });
}

/** Elevation-style level mark: triangle on a short line, value above. */
export function levelMark(p: Vec2, mm: number, scale: number, label?: string): Prim2D[] {
  const s = 2.5 * scale;
  return [
    { t: 'line', a: { x: p.x - s * 3.5, y: p.y }, b: { x: p.x + s * 0.6, y: p.y }, s: { lw: LW.dim }, layer: 'A-ANNO' },
    { t: 'polygon', rings: [[p, { x: p.x - s / 2, y: p.y + s * 0.8 }, { x: p.x + s / 2, y: p.y + s * 0.8 }]], s: { lw: LW.dim }, fill: { color: 'paper' }, layer: 'A-ANNO' },
    { t: 'text', p: { x: p.x + s * 0.8, y: p.y + s * 0.15 }, text: formatLevel(mm) + (label ? ` ${label}` : ''), size: 2.2, rot: 0, anchor: 'start', baseline: 'bottom', layer: 'A-ANNO' },
  ];
}

function viewTitle(p: Vec2, text: string, scale: number, sub2?: string): Prim2D[] {
  const out: Prim2D[] = [{ t: 'text', p, text, size: 3.5, rot: 0, anchor: 'middle', baseline: 'top', bold: true, layer: 'A-ANNO' }];
  if (sub2) out.push({ t: 'text', p: { x: p.x, y: p.y - 5.5 * scale }, text: sub2, size: 2.2, rot: 0, anchor: 'middle', baseline: 'top', layer: 'A-ANNO' });
  return out;
}

// ---------------- elevation & section ----------------
export interface CutSpec {
  basis: Basis;
  cut: boolean;
  far?: number;
  crop?: { x0: number; x1: number };
  levelIds: Id[];
  /** interior elevations: leave out furniture/MEP standing in the half of the room behind the viewer */
  nearCull?: number;
}

export function elevationSpec(p: Project, v: Extract<ViewDef, { kind: 'elevation' }>): CutSpec {
  const d = fromAngle(v.angle);
  const basis = basisLooking(v3(v.origin.x, v.origin.y, 0), v3(d.x, d.y, 0));
  const margin = v.interior ? 300 : 0;
  return {
    basis,
    cut: v.interior,
    far: v.depth > 0 ? v.depth : undefined,
    crop: v.width ? { x0: -v.width / 2 - margin, x1: v.width / 2 + margin } : undefined,
    levelIds: levelsOf(p, v.levelIds),
    nearCull: v.interior && v.depth > 0 ? v.depth / 2 : undefined,
  };
}

export function sectionSpec(p: Project, v: Extract<ViewDef, { kind: 'section' }>): CutSpec {
  const [a, b] = v.line;
  const t = { x: b.x - a.x, y: b.y - a.y };
  const L = Math.hypot(t.x, t.y) || 1;
  const u = { x: t.x / L, y: t.y / L };
  const look = v.look === 'left' ? perp(u) : { x: -perp(u).x, y: -perp(u).y };
  const basis = basisLooking(v3(a.x, a.y, 0), v3(look.x, look.y, 0));
  // basis.u is +u when looking left, −u when looking right
  const s = dot({ x: basis.u.x, y: basis.u.y }, u);
  return { basis, cut: true, far: v.depth === 'infinite' ? undefined : v.depth, crop: s > 0 ? { x0: 0, x1: L } : { x0: -L, x1: 0 }, levelIds: levelsOf(p, v.levelIds) };
}

function runSpec(scene: SceneSolid[], spec: CutSpec, style: ViewStyle, scale: number): ProjectedView {
  const clips: HalfSpace[] = [];
  const b = spec.basis;
  if (spec.crop) {
    const { x0, x1 } = spec.crop;
    clips.push((q) => projectPt(b, q).x - x0, (q) => x1 - projectPt(b, q).x);
  }
  const nc = spec.nearCull;
  const filter =
    nc === undefined
      ? undefined
      : (s: SceneSolid) => {
          if (s.category !== 'item' && s.category !== 'mep') return true;
          const c = v3((s.min.x + s.max.x) / 2, (s.min.y + s.max.y) / 2, (s.min.z + s.max.z) / 2);
          return depthOf(b, c) < -nc;
        };
  return projectScene(scene, { basis: b, clips, cut: spec.cut, far: spec.far, style, scale, cropRect: spec.crop, filter });
}

/** Automatic annotation for elevations and sections: level marks, height chain, widths, MEP heights. */
function autoAnnotate(p: Project, spec: CutSpec, pv: ProjectedView, scale: number, tr: Translate, interior: boolean, roomCeiling?: number): Prim2D[] {
  const out: Prim2D[] = [];
  const k = scale;
  const st = p.settings.dimStyle;
  const format = fmt(p);
  const b = spec.basis;
  const B = pv.bounds;
  if (!Number.isFinite(B.minX)) return out;
  const x0 = spec.crop ? Math.max(B.minX, spec.crop.x0) : B.minX;
  const x1 = spec.crop ? Math.min(B.maxX, spec.crop.x1) : B.maxX;
  const lv = p.levels.filter((l) => spec.levelIds.includes(l.id));
  const heights = new Set<number>();
  const marks: { y: number; label?: string }[] = [];
  for (const l of lv) {
    marks.push({ y: l.elevation, label: lv.length > 1 ? l.name : undefined });
    heights.add(l.elevation);
    const ch = interior ? (roomCeiling ?? l.defaultCeilingHeight) : undefined;
    if (ch !== undefined) {
      marks.push({ y: l.elevation + ch, label: tr('anno.ceiling') });
      heights.add(l.elevation + ch);
    }
  }
  // openings facing the viewer within the view
  const openX: number[] = [];
  for (const l of lv) {
    for (const og of openingGeoms(l).values()) {
      const n = og.wall.n;
      const facing = Math.abs(n.x * b.w.x + n.y * b.w.y) > 0.7;
      if (!facing) continue;
      const c = v3(og.center.x, og.center.y, l.elevation);
      const d = depthOf(b, c);
      if (spec.cut && d > 0) continue;
      if (spec.far !== undefined && d < -spec.far - og.wall.half * 2) continue;
      const pa = projectPt(b, v3(og.P(og.t0, 0).x, og.P(og.t0, 0).y, 0)).x;
      const pb = projectPt(b, v3(og.P(og.t1, 0).x, og.P(og.t1, 0).y, 0)).x;
      if (Math.max(pa, pb) < x0 + 1 || Math.min(pa, pb) > x1 - 1) continue;
      openX.push(pa, pb);
      if (og.o.category === 'window' || og.o.sill > 0) heights.add(l.elevation + og.o.sill);
      heights.add(l.elevation + og.o.sill + og.o.height);
      if (og.o.category === 'window') {
        marks.push({ y: l.elevation + og.o.sill, label: tr('anno.sill') });
        marks.push({ y: l.elevation + og.o.sill + og.o.height, label: tr('anno.head') });
      }
    }
  }
  const right = { x: x1 + 10 * k, y: 0 };
  const hs = [...heights].sort((a, c) => a - c);
  if (hs.length >= 2) out.push(...dims(hs.map((y) => ({ x: x1, y })), 'vertical', { x: 1, y: 0 }, 10 * k, st, k, format));
  const seen = new Set<number>();
  for (const m of marks.sort((a, c) => a.y - c.y)) {
    if (seen.has(Math.round(m.y))) continue;
    seen.add(Math.round(m.y));
    out.push(...levelMark({ x: right.x + 22 * k, y: m.y }, m.y, k, m.label));
  }
  // widths below the floor
  const floorY = Math.min(...lv.map((l) => l.elevation - l.slabThickness));
  const wx0 = interior && spec.crop ? spec.crop.x0 + 300 : x0;
  const wx1 = interior && spec.crop ? spec.crop.x1 - 300 : x1;
  const xs = [wx0, ...openX.filter((x) => x > wx0 + 1 && x < wx1 - 1).sort((a, c) => a - c), wx1];
  if (xs.length > 2) out.push(...dims(xs.map((x) => ({ x, y: floorY })), 'horizontal', { x: 0, y: -1 }, 8 * k, st, k, format));
  out.push(...dims([{ x: wx0, y: floorY }, { x: wx1, y: floorY }], 'horizontal', { x: 0, y: -1 }, (xs.length > 2 ? 15 : 8) * k, st, k, format));
  // MEP height callouts
  const doneZ = new Set<number>();
  for (const f of pv.faces) {
    const s = f.solid;
    if (s.category !== 'mep' || !s.mepKind || doneZ.has(s.id.length)) continue;
    const c = v3((s.min.x + s.max.x) / 2, (s.min.y + s.max.y) / 2, (s.min.z + s.max.z) / 2);
    const lvl = lv.find((l) => l.id === s.levelId);
    const z = Math.round(c.z - (lvl?.elevation ?? 0));
    const q = projectPt(b, c);
    if (q.x < wx0 + 20 || q.x > wx1 - 20) continue;
    const key = Math.round(q.x) * 100000 + z;
    if (doneZ.has(key)) continue;
    doneZ.add(key);
    const name = tr(`mepShort.${s.mepKind}`);
    out.push({ t: 'text', p: { x: q.x, y: s.max.z + 1.5 * k }, text: `${name ? name + ' ' : ''}${formatLevel(z)}`, size: 1.8, rot: 0, anchor: 'middle', baseline: 'bottom', layer: 'E-POWR', halo: true });
  }
  const distinct = new Map<number, Vec2>();
  for (const f of pv.faces) {
    const s = f.solid;
    if (s.category !== 'mep' || s.mepKind?.startsWith('light') || s.mepKind === 'downlight') continue;
    const c = v3((s.min.x + s.max.x) / 2, (s.min.y + s.max.y) / 2, (s.min.z + s.max.z) / 2);
    const q = projectPt(b, c);
    const lvl = lv.find((l) => l.id === s.levelId);
    const z = Math.round(c.z - (lvl?.elevation ?? 0));
    if (q.x < wx0 + 20 || q.x > wx1 - 20 || z <= 0 || z > 2400) continue;
    if (!distinct.has(z)) distinct.set(z, { x: q.x, y: c.z });
  }
  for (const [z, q] of distinct) {
    const base = q.y - z;
    out.push(...dims([{ x: q.x, y: base }, { x: q.x, y: q.y }], 'vertical', { x: -1, y: 0 }, 6 * k, st, k, format));
  }
  return out;
}

function viewAnnotations(p: Project, viewId: Id, scale: number): Prim2D[] {
  const out: Prim2D[] = [];
  for (const l of p.levels) out.push(...planAnnotationPrims(l, { style: p.settings.dimStyle, scale, format: fmt(p), northAngle: 0, viewId }));
  return out;
}

function roomCeilingFor(p: Project, v: Extract<ViewDef, { kind: 'elevation' }>): number | undefined {
  if (!v.roomId) return undefined;
  for (const l of p.levels) {
    const r = l.rooms.find((x) => x.id === v.roomId);
    if (r) return r.ceiling.height;
  }
  return undefined;
}

export interface ViewResult extends ViewDrawing {
  projected?: ProjectedView[];
}

export function buildElevationDrawing(p: Project, v: Extract<ViewDef, { kind: 'elevation' }>, o: ViewBuildOptions): ViewResult {
  const spec = elevationSpec(p, v);
  const scene = buildScene(p, { levelIds: spec.levelIds, hiddenLayers: o.hiddenLayers });
  const pv = runSpec(scene, spec, v.style, v.scale);
  const prims = [...pv.prims];
  if (v.style.autoAnnotate) prims.push(...autoAnnotate(p, spec, pv, v.scale, o.tr, v.interior, roomCeilingFor(p, v)));
  prims.push(...viewAnnotations(p, v.id, v.scale));
  return { prims, bounds: primsBounds(prims, v.scale), projected: [pv] };
}

export function buildSectionDrawing(p: Project, v: Extract<ViewDef, { kind: 'section' }>, o: ViewBuildOptions): ViewResult {
  const spec = sectionSpec(p, v);
  const scene = buildScene(p, { levelIds: spec.levelIds, hiddenLayers: o.hiddenLayers });
  const pv = runSpec(scene, spec, v.style, v.scale);
  const prims = [...pv.prims];
  if (v.style.autoAnnotate) prims.push(...autoAnnotate(p, spec, pv, v.scale, o.tr, true));
  prims.push(...viewAnnotations(p, v.id, v.scale));
  return { prims, bounds: primsBounds(prims, v.scale), projected: [pv] };
}

// ---------------- RCP ----------------
type RcpLayer = (p: Project, level: Level, scale: number) => Prim2D[];
const rcpLayers: RcpLayer[] = [];
/** Phase 7 adds lights / fans / AC to the reflected ceiling plan. */
export function registerRcpLayer(f: RcpLayer): void {
  rcpLayers.push(f);
}

/** Reflected ceiling plan: drawn in the same orientation as the plan (see DECISIONS). */
export function buildRcpDrawing(p: Project, level: Level, v: Extract<ViewDef, { levelId: Id }>, o: ViewBuildOptions): ViewResult {
  const k = v.scale;
  const prims: Prim2D[] = [];
  prims.push(...planWallPrims(p, level, { showHatch: v.style.showHatch, cutouts: openingCutouts(level) }));
  // openings: jamb lines only (no swings)
  for (const og of openingGeoms(level).values()) {
    const c = og.cutout;
    if (c.length === 4) {
      prims.push({ t: 'line', a: c[0], b: c[3], s: { lw: LW.furniture }, layer: 'A-DOOR' });
      prims.push({ t: 'line', a: c[1], b: c[2], s: { lw: LW.furniture }, layer: 'A-DOOR' });
    }
  }
  const mats = new Map(p.materials.map((m) => [m.id, m]));
  for (const r of resolveRooms(level)) {
    if (!r.rings) continue;
    const c = r.room.ceiling;
    for (const d of c.drops) {
      if (d.polygon.length < 3) continue;
      prims.push({ t: 'polygon', rings: [d.polygon], s: { lw: LW.visibleThin }, layer: 'A-CLNG' });
      const bb = bbox(d.polygon);
      prims.push({ t: 'text', p: { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 }, text: `${o.tr('rcp.ch')} ${formatLevel(d.height)}`, size: 2, rot: 0, anchor: 'middle', baseline: 'middle', layer: 'A-CLNG', halo: true });
    }
    const name = mats.get(c.materialId)?.name;
    const lang = o.tr('lang') === 'en' ? 'en' : 'th';
    const tagP = r.room.tagPosition ?? r.center;
    prims.push({ t: 'text', p: tagP, text: r.room.name, size: 2.5, rot: 0, anchor: 'middle', baseline: 'bottom', bold: true, layer: 'A-CLNG' });
    prims.push({ t: 'text', p: { x: tagP.x, y: tagP.y - 1 * k }, text: `${o.tr('rcp.ch')} ${formatLevel(c.height)}`, size: 2.2, rot: 0, anchor: 'middle', baseline: 'top', layer: 'A-CLNG' });
    if (name) prims.push({ t: 'text', p: { x: tagP.x, y: tagP.y - 4.5 * k }, text: name[lang], size: 1.8, rot: 0, anchor: 'middle', baseline: 'top', color: 'muted', layer: 'A-CLNG' });
    if (c.coveLight) {
      const ring = r.rings[0];
      prims.push({ t: 'polyline', pts: ring, closed: true, s: { lw: LW.hatch, dash: 'dashed' }, layer: 'E-LITE' });
    }
  }
  // tall built-ins reaching the ceiling zone (seen from below: dashed)
  for (const it of level.items) {
    if (it.hidden || it.z + it.h < 2000) continue;
    prims.push({ t: 'polygon', rings: [itemFootprint(it)], s: { lw: LW.hidden, dash: 'hidden' }, id: it.id, layer: 'A-FURN' });
  }
  for (const f of rcpLayers) prims.push(...f(p, level, k));
  prims.push(...viewAnnotations(p, v.id, k));
  const visible = o.hiddenLayers ? prims.filter((q) => !q.layer || !o.hiddenLayers!.has(q.layer)) : prims;
  return { prims: visible, bounds: primsBounds(visible.filter((q) => q.t !== 'text'), k) };
}

// ---------------- ortho3 / iso ----------------
export function subjectFilter(p: Project, subject: ViewSubject): (s: SceneSolid) => boolean {
  if (subject.type === 'selection') {
    const ids = new Set(subject.ids);
    for (const l of p.levels) for (const it of l.items) if (it.hostId && ids.has(it.hostId)) ids.add(it.id);
    return (s) => ids.has(s.id);
  }
  if (subject.type === 'room') {
    const ids = new Set<string>();
    for (const l of p.levels)
      for (const r of resolveRooms(l)) {
        if (!subject.ids.includes(r.room.id) || !r.rings) continue;
        for (const it of l.items) if (pointInRings({ x: it.x, y: it.y }, r.rings)) ids.add(it.id);
        for (const m of l.mep) if (pointInRings(m, r.rings)) ids.add(m.id);
      }
    return (s) => ids.has(s.id);
  }
  const lv = new Set(subject.ids.length ? subject.ids : p.levels.map((l) => l.id));
  return (s) => lv.has(s.levelId) && s.category !== 'ceiling';
}

function sceneBox(scene: SceneSolid[]) {
  const min = v3(Infinity, Infinity, Infinity),
    max = v3(-Infinity, -Infinity, -Infinity);
  for (const s of scene) {
    min.x = Math.min(min.x, s.min.x);
    min.y = Math.min(min.y, s.min.y);
    min.z = Math.min(min.z, s.min.z);
    max.x = Math.max(max.x, s.max.x);
    max.y = Math.max(max.y, s.max.y);
    max.z = Math.max(max.z, s.max.z);
  }
  return { min, max };
}

function translatePrims(prims: Prim2D[], d: Vec2): Prim2D[] {
  const T = (q: Vec2) => ({ x: q.x + d.x, y: q.y + d.y });
  return prims.map((q) => {
    switch (q.t) {
      case 'line':
        return { ...q, a: T(q.a), b: T(q.b) };
      case 'polyline':
        return { ...q, pts: q.pts.map(T) };
      case 'polygon':
        return { ...q, rings: q.rings.map((r) => r.map(T)) };
      case 'arc':
      case 'circle':
        return { ...q, c: T(q.c) };
      case 'text':
        return { ...q, p: T(q.p) };
    }
  });
}

/** ISO 128 projection-method symbol (truncated cone), first or third angle, at p (bottom-left), paper size × scale. */
export function projectionSymbol(p: Vec2, method: 'first' | 'third', scale: number): Prim2D[] {
  const k = scale;
  const h = 6 * k;
  const cone: Vec2[] = [
    { x: 0, y: h * 0.25 },
    { x: h * 1.2, y: 0 },
    { x: h * 1.2, y: h },
    { x: 0, y: h * 0.75 },
  ];
  const circlesX = method === 'first' ? -h * 0.8 : h * 2.1;
  const coneX = method === 'first' ? h * 0.6 : 0;
  const s = { lw: LW.visibleThin };
  const out: Prim2D[] = [
    { t: 'polygon', rings: [cone.map((q) => ({ x: p.x + coneX + q.x, y: p.y + q.y }))], s, layer: 'A-ANNO' },
    { t: 'circle', c: { x: p.x + coneX + circlesX + h * 0.5 + (method === 'first' ? h * 0.3 : 0), y: p.y + h / 2 }, r: h / 2, s, layer: 'A-ANNO' },
    { t: 'circle', c: { x: p.x + coneX + circlesX + h * 0.5 + (method === 'first' ? h * 0.3 : 0), y: p.y + h / 2 }, r: h / 4, s, layer: 'A-ANNO' },
  ];
  return out;
}

export interface Ortho3Layout {
  front: { dx: number; dy: number; bounds: { minX: number; minY: number; maxX: number; maxY: number } };
  top: { dx: number; dy: number; bounds: { minX: number; minY: number; maxX: number; maxY: number } };
  side: { dx: number; dy: number; bounds: { minX: number; minY: number; maxX: number; maxY: number }; which: 'left' | 'right' };
}

export function buildOrtho3Drawing(p: Project, v: Extract<ViewDef, { kind: 'ortho3' }>, o: ViewBuildOptions): ViewResult & { layout: Ortho3Layout } {
  const k = v.scale;
  const filter = subjectFilter(p, v.subject);
  const scene = buildScene(p, { hiddenLayers: o.hiddenLayers }).filter(filter);
  const box = sceneBox(scene);
  const c = v3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, Number.isFinite(box.min.z) ? box.min.z : 0);
  const d = fromAngle(v.frontAngle);
  const front = basisLooking(c, v3(d.x, d.y, 0));
  const top = basisLooking(c, v3(0, 0, -1), v3(d.x, d.y, 0));
  const sideWhich = v.projection === 'first' ? 'left' : 'right';
  const sideLook = sideWhich === 'left' ? front.u : v3(-front.u.x, -front.u.y, 0);
  const side = basisLooking(c, sideLook);
  const style = { ...v.style };
  const pf = projectScene(scene, { basis: front, style, scale: k });
  const pt = projectScene(scene, { basis: top, style, scale: k });
  const ps = projectScene(scene, { basis: side, style, scale: k });
  const gap = 20 * k;
  const fb = pf.bounds,
    tb = pt.bounds,
    sb = ps.bounds;
  const prims: Prim2D[] = [];
  if (!Number.isFinite(fb.minX)) return { prims, bounds: fb, layout: { front: { dx: 0, dy: 0, bounds: fb }, top: { dx: 0, dy: 0, bounds: tb }, side: { dx: 0, dy: 0, bounds: sb, which: sideWhich } } };
  const topDy = v.projection === 'first' ? fb.minY - gap - tb.maxY : fb.maxY + gap - tb.minY;
  const sideDx = fb.maxX + gap - sb.minX;
  prims.push(...pf.prims);
  prims.push(...translatePrims(pt.prims, { x: 0, y: topDy }));
  prims.push(...translatePrims(ps.prims, { x: sideDx, y: 0 }));
  const st = p.settings.dimStyle;
  const format = fmt(p);
  const W = fb.maxX - fb.minX,
    H = fb.maxY - fb.minY,
    D = sb.maxX - sb.minX;
  if (style.autoAnnotate) {
    // W and H on the front view, D on the side view
    const belowFront = v.projection === 'first' ? { x: 0, y: 1 } : { x: 0, y: -1 };
    const wy = v.projection === 'first' ? fb.maxY : fb.minY;
    prims.push(...dims([{ x: fb.minX, y: wy }, { x: fb.minX + W, y: wy }], 'horizontal', belowFront, 8 * k, st, k, format));
    prims.push(...dims([{ x: fb.minX, y: fb.minY }, { x: fb.minX, y: fb.minY + H }], 'vertical', { x: -1, y: 0 }, 8 * k, st, k, format));
    prims.push(...dims([{ x: sb.minX + sideDx, y: sb.minY }, { x: sb.minX + sideDx + D, y: sb.minY }], 'horizontal', { x: 0, y: -1 }, 8 * k, st, k, format));
  }
  if (v.projectionLines) {
    const ls = { lw: LW.hatch, dash: 'phantom' as const, color: 'muted' };
    const tyEdge = v.projection === 'first' ? tb.maxY + topDy : tb.minY + topDy;
    const fyEdge = v.projection === 'first' ? fb.minY : fb.maxY;
    for (const x of [fb.minX, fb.maxX]) prims.push({ t: 'line', a: { x, y: fyEdge }, b: { x, y: tyEdge }, s: ls, layer: 'A-ANNO' });
    for (const y of [fb.minY, fb.maxY]) prims.push({ t: 'line', a: { x: fb.maxX, y }, b: { x: sb.minX + sideDx, y }, s: ls, layer: 'A-ANNO' });
  }
  // titles
  const titleGap = 14 * k;
  const frontTitleY = (v.projection === 'first' ? fb.minY - gap / 2 : fb.minY - titleGap) ;
  prims.push(...viewTitle({ x: (fb.minX + fb.maxX) / 2, y: v.projection === 'first' ? tb.minY + topDy - 4 * k : frontTitleY }, o.tr(v.projection === 'first' ? 'ortho.top' : 'ortho.front'), k));
  if (v.projection === 'first') prims.push(...viewTitle({ x: (fb.minX + fb.maxX) / 2, y: fb.minY - 2 * k }, o.tr('ortho.front'), k));
  else prims.push(...viewTitle({ x: (tb.minX + tb.maxX) / 2, y: tb.minY + topDy - 2 * k }, o.tr('ortho.top'), k));
  prims.push(...viewTitle({ x: (sb.minX + sb.maxX) / 2 + sideDx, y: sb.minY - titleGap }, o.tr(sideWhich === 'left' ? 'ortho.left' : 'ortho.right'), k));
  const all = primsBounds(prims.filter((q) => q.t !== 'text'), k);
  prims.push(...projectionSymbol({ x: all.maxX - 22 * k, y: all.minY - 12 * k }, v.projection, k));
  prims.push({ t: 'text', p: { x: all.maxX, y: all.minY - 14 * k }, text: o.tr(v.projection === 'first' ? 'ortho.firstAngle' : 'ortho.thirdAngle'), size: 2, rot: 0, anchor: 'end', baseline: 'top', layer: 'A-ANNO' });
  prims.push(...viewAnnotations(p, v.id, k));
  return {
    prims,
    bounds: primsBounds(prims.filter((q) => q.t !== 'text'), k),
    projected: [pf, pt, ps],
    layout: { front: { dx: 0, dy: 0, bounds: fb }, top: { dx: 0, dy: topDy, bounds: tb }, side: { dx: sideDx, dy: 0, bounds: sb, which: sideWhich } },
  };
}

export function isoBasis(center: Vec3, angle: number): Basis {
  const th = ((225 + angle) * Math.PI) / 180;
  const ph = (35.264 * Math.PI) / 180;
  const e = v3(Math.cos(th) * Math.cos(ph), Math.sin(th) * Math.cos(ph), Math.sin(ph));
  return basisLooking(center, v3(-e.x, -e.y, -e.z));
}

export function buildIsoDrawing(p: Project, v: Extract<ViewDef, { kind: 'iso' }>, o: ViewBuildOptions): ViewResult {
  const filter = subjectFilter(p, v.subject);
  const scene = buildScene(p, { hiddenLayers: o.hiddenLayers }).filter(filter);
  const box = sceneBox(scene);
  const c = v3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, 0);
  const pv = projectScene(scene, { basis: isoBasis(c, v.angle), style: v.style, scale: v.scale });
  return { prims: pv.prims, bounds: pv.bounds, projected: [pv] };
}

/** One entry point for every view kind (plan included). */
export function buildViewDrawing(p: Project, v: ViewDef, o: ViewBuildOptions): ViewResult {
  switch (v.kind) {
    case 'plan': {
      const l = p.levels.find((x) => x.id === v.levelId) ?? p.levels[0];
      return buildPlanDrawing(p, l, { scale: v.scale, showHatch: v.style.showHatch, hiddenLayers: o.hiddenLayers });
    }
    case 'rcp': {
      const l = p.levels.find((x) => x.id === v.levelId) ?? p.levels[0];
      return buildRcpDrawing(p, l, v, o);
    }
    case 'elevation':
      return buildElevationDrawing(p, v, o);
    case 'section':
      return buildSectionDrawing(p, v, o);
    case 'ortho3':
      return buildOrtho3Drawing(p, v, o);
    case 'iso':
      return buildIsoDrawing(p, v, o);
  }
}

// ---------------- view generation ----------------
const LETTERS = ['A', 'B', 'C', 'D'];
/** look directions for A–D: clockwise from "up" (+y) */
const DIRS = [90, 0, -90, 180];

/** Interior elevations A–D of a room (looking at each wall from inside). */
export function interiorElevationViews(level: Level, roomId: Id, tr: Translate): Extract<ViewDef, { kind: 'elevation' }>[] {
  const r = resolveRooms(level).find((x) => x.room.id === roomId);
  if (!r?.rings) return [];
  const bb = bbox(r.rings[0]);
  const scale = 50;
  return DIRS.map((angle, i) => {
    const d = fromAngle(angle);
    const horizontal = Math.abs(d.x) > 0.5;
    const width = horizontal ? bb.maxY - bb.minY : bb.maxX - bb.minX;
    const depth = (horizontal ? bb.maxX - bb.minX : bb.maxY - bb.minY) + 20;
    const cx = (bb.minX + bb.maxX) / 2,
      cy = (bb.minY + bb.maxY) / 2;
    // the cut plane sits just inside the wall behind the viewer
    const origin = {
      x: horizontal ? (d.x > 0 ? bb.minX + 2 : bb.maxX - 2) : cx,
      y: horizontal ? cy : d.y > 0 ? bb.minY + 2 : bb.maxY - 2,
    };
    return {
      id: newId('view'),
      kind: 'elevation' as const,
      levelIds: [level.id],
      name: tr('view.interiorName', { room: r.room.name, letter: LETTERS[i] }),
      tag: LETTERS[i],
      origin,
      angle,
      width: Math.round(width),
      depth: Math.round(depth),
      interior: true,
      roomId,
      scale,
      style: defaultViewStyle(),
    };
  });
}

/** Exterior elevations from the four sides (named by the facade they show). */
export function exteriorElevationViews(level: Level, tr: Translate): Extract<ViewDef, { kind: 'elevation' }>[] {
  const geo = wallGeometryOf(level);
  const pts = [...geo.walls.values()].flatMap((g) => g.polygon);
  if (!pts.length) return [];
  const bb = bbox(pts);
  const cx = (bb.minX + bb.maxX) / 2,
    cy = (bb.minY + bb.maxY) / 2;
  const off = 3000;
  const defs: { tag: string; angle: number; origin: Vec2; width: number }[] = [
    { tag: 'S', angle: 90, origin: { x: cx, y: bb.minY - off }, width: bb.maxX - bb.minX },
    { tag: 'E', angle: 180, origin: { x: bb.maxX + off, y: cy }, width: bb.maxY - bb.minY },
    { tag: 'N', angle: -90, origin: { x: cx, y: bb.maxY + off }, width: bb.maxX - bb.minX },
    { tag: 'W', angle: 0, origin: { x: bb.minX - off, y: cy }, width: bb.maxY - bb.minY },
  ];
  return defs.map((d) => ({
    id: newId('view'),
    kind: 'elevation' as const,
    levelIds: 'all' as const,
    name: tr(`view.ext.${d.tag}`),
    tag: d.tag,
    origin: d.origin,
    angle: d.angle,
    depth: 0,
    interior: false,
    scale: 100,
    style: defaultViewStyle({ hiddenLines: 'hide' }),
  }));
}

export function sectionView(level: Level, a: Vec2, b: Vec2, tag: string, tr: Translate, look: 'left' | 'right' = 'left'): Extract<ViewDef, { kind: 'section' }> {
  return { id: newId('view'), kind: 'section', levelIds: [level.id], name: tr('view.sectionName', { tag }), tag, line: [a, b], look, depth: 'infinite', scale: 50, style: defaultViewStyle() };
}

export function ortho3View(subject: ViewSubject, frontAngle: number, name: string): Extract<ViewDef, { kind: 'ortho3' }> {
  return { id: newId('view'), kind: 'ortho3', name, subject, frontAngle, projection: 'first', projectionLines: false, scale: 20, style: defaultViewStyle() };
}

export function isoView(subject: ViewSubject, name: string): Extract<ViewDef, { kind: 'iso' }> {
  return { id: newId('view'), kind: 'iso', name, subject, angle: 0, scale: 50, style: defaultViewStyle() };
}

export function rcpViewFor(level: Level): Extract<ViewDef, { levelId: Id }> {
  return { id: `view-rcp-${level.id}`, kind: 'rcp' as const, levelId: level.id, name: level.name, scale: 50, style: defaultViewStyle() };
}

/** "Front" of an item: the viewer looks at its front face. */
export function frontAngleForItem(rotation: number): number {
  return rotation + 270;
}

/** Next free section tag (1, 2, 3 …). */
export function nextSectionTag(p: Project): string {
  const used = new Set(p.views.filter((v) => v.kind === 'section').map((v) => (v as { tag?: string }).tag));
  for (let i = 1; ; i++) if (!used.has(String(i))) return String(i);
}

// ---------------- markers in plan ----------------
export interface MarkerHit {
  viewId: Id;
  p: Vec2;
  r: number;
}

/** Section lines, interior-elevation and exterior-elevation markers drawn on the plan (+ hit areas). */
export function viewMarkers(p: Project, level: Level, scale: number): { prims: Prim2D[]; hits: MarkerHit[] } {
  const k = scale;
  const prims: Prim2D[] = [];
  const hits: MarkerHit[] = [];
  const R = 4 * k;
  const bubble = (c: Vec2, text: string, viewId: Id) => {
    prims.push({ t: 'circle', c, r: R, s: { lw: LW.visibleThin }, fill: { color: 'paper' }, layer: 'A-ANNO', id: viewId });
    prims.push({ t: 'text', p: c, text, size: 3, rot: 0, anchor: 'middle', baseline: 'middle', bold: true, layer: 'A-ANNO', id: viewId });
    hits.push({ viewId, p: c, r: R * 1.2 });
  };
  for (const v of p.views) {
    if (v.kind === 'section' && (v.levelIds === 'all' || v.levelIds.includes(level.id))) {
      const [a, b] = v.line;
      const u = { x: b.x - a.x, y: b.y - a.y };
      const L = Math.hypot(u.x, u.y) || 1;
      const t = { x: u.x / L, y: u.y / L };
      const look = v.look === 'left' ? perp(t) : mul(perp(t), -1);
      prims.push({ t: 'line', a, b, s: { lw: LW.hatch, dash: 'center' }, layer: 'A-ANNO', id: v.id });
      const seg = Math.min(L / 3, 8 * k);
      prims.push({ t: 'line', a, b: add(a, mul(t, seg)), s: { lw: LW.cutExterior }, layer: 'A-ANNO', id: v.id });
      prims.push({ t: 'line', a: b, b: sub(b, mul(t, seg)), s: { lw: LW.cutExterior }, layer: 'A-ANNO', id: v.id });
      for (const end of [a, b]) {
        const c = add(end, mul(t, end === a ? -R * 1.3 : R * 1.3));
        const tip = add(c, mul(look, R * 2));
        prims.push({ t: 'polygon', rings: [[add(c, mul(perp(look), R)), tip, add(c, mul(perp(look), -R))]], s: { lw: LW.dim }, fill: { color: 'ink' }, layer: 'A-ANNO', id: v.id });
        bubble(c, v.tag ?? '?', v.id);
      }
    }
  }
  // interior elevation markers grouped by room
  const byRoom = new Map<Id, Extract<ViewDef, { kind: 'elevation' }>[]>();
  for (const v of p.views)
    if (v.kind === 'elevation' && v.interior && v.roomId && level.rooms.some((r) => r.id === v.roomId)) byRoom.set(v.roomId, [...(byRoom.get(v.roomId) ?? []), v]);
  const rooms = resolveRooms(level);
  for (const [roomId, vs] of byRoom) {
    const r = rooms.find((x) => x.room.id === roomId);
    if (!r?.rings) continue;
    const bb = bbox(r.rings[0]);
    const c = { x: (bb.minX + bb.maxX) / 2, y: bb.minY + (bb.maxY - bb.minY) * 0.3 };
    prims.push({ t: 'circle', c, r: R, s: { lw: LW.visibleThin }, fill: { color: 'paper' }, layer: 'A-ANNO' });
    for (const v of vs) {
      const d = fromAngle(v.angle);
      const tip = add(c, mul(d, R * 2));
      const sideA = add(c, mul(perp(d), R * 0.95));
      const sideB = add(c, mul(perp(d), -R * 0.95));
      prims.push({ t: 'polygon', rings: [[sideA, tip, sideB]], s: { lw: LW.dim }, fill: { color: 'ink' }, layer: 'A-ANNO', id: v.id });
      const lp = add(c, mul(d, R * 0.5));
      prims.push({ t: 'text', p: lp, text: v.tag ?? '', size: 2.2, rot: 0, anchor: 'middle', baseline: 'middle', bold: true, layer: 'A-ANNO', id: v.id });
      hits.push({ viewId: v.id, p: add(c, mul(d, R * 1.1)), r: R * 0.9 });
    }
  }
  // exterior elevation markers
  for (const v of p.views) {
    if (v.kind !== 'elevation' || v.interior) continue;
    if (v.levelIds !== 'all' && !v.levelIds.includes(level.id)) continue;
    const d = fromAngle(v.angle);
    const c = v.origin;
    const tip = add(c, mul(d, R * 2));
    prims.push({ t: 'polygon', rings: [[add(c, mul(perp(d), R)), tip, add(c, mul(perp(d), -R))]], s: { lw: LW.dim }, fill: { color: 'ink' }, layer: 'A-ANNO', id: v.id });
    bubble(sub(c, mul(d, R)), v.tag ?? '', v.id);
  }
  return { prims, hits };
}

export function markerAt(p: Project, level: Level, scale: number, pt: Vec2): Id | null {
  const { hits } = viewMarkers(p, level, scale);
  let best: { id: Id; d: number } | null = null;
  for (const h of hits) {
    const d = Math.hypot(h.p.x - pt.x, h.p.y - pt.y);
    if (d <= h.r && (!best || d < best.d)) best = { id: h.viewId, d };
  }
  return best?.id ?? null;
}
