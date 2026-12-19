import type { HatchId, Id, Item, Level, Material, MepKind, MepPoint, Project, Solid, Vec2, Vec3 } from '../model/types';
import { wallGeometryOf } from '../geometry/levelGeometry';
import { openingGeoms } from '../geometry/openings';
import type { WallGeom } from '../geometry/wallJoins';
import { resolveRooms } from '../geometry/rooms';
import { signedArea as polygonArea, union as pcUnion, difference as pcDiff } from '../geometry/polygon';
import { itemTransform } from './solids';
import { itemSolids } from '../../catalog';

/** A planar face of a closed mesh. Points are ordered CCW seen from outside (outward normal `n`). */
export interface Face3 {
  pts: Vec3[];
  holes?: Vec3[][];
  n: Vec3;
  /** false: part of the closed mesh (for section cuts) but never drawn (wall ends hidden inside a junction) */
  draw?: false;
}

export type SceneCategory = 'wall' | 'opening' | 'item' | 'floor' | 'ceiling' | 'mep' | 'structure' | 'stair';

export interface SceneSolid {
  /** entity id (wall / opening / item / room / mep) */
  id: Id;
  part: string;
  category: SceneCategory;
  layer: string;
  levelId: Id;
  materialId: Id;
  render: Material['render'];
  color: string;
  /** effective opacity (material × object) */
  opacity: number;
  cutHatch?: HatchId;
  /** wall kind for cut line weight */
  exterior?: boolean;
  faces: Face3[];
  min: Vec3;
  max: Vec3;
  /** MEP kind (for annotation) */
  mepKind?: MepKind;
}

// ---------------- vector helpers ----------------
const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
function newell(pts: Vec3[]): Vec3 {
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    x += (a.y - b.y) * (a.z + b.z);
    y += (a.z - b.z) * (a.x + b.x);
    z += (a.x - b.x) * (a.y + b.y);
  }
  const L = Math.hypot(x, y, z) || 1;
  return { x: x / L, y: y / L, z: z / L };
}
export function face(pts: Vec3[], holes?: Vec3[][], draw?: false): Face3 {
  const f: Face3 = { pts, n: newell(pts) };
  if (holes?.length) f.holes = holes;
  if (draw === false) f.draw = false;
  return f;
}
function flipFace(f: Face3): Face3 {
  return { ...f, pts: [...f.pts].reverse(), holes: f.holes?.map((h) => [...h].reverse()), n: { x: -f.n.x, y: -f.n.y, z: -f.n.z } };
}
const ccw = (r: Vec2[]): Vec2[] => (polygonArea(r) < 0 ? [...r].reverse() : r);
const cw = (r: Vec2[]): Vec2[] => (polygonArea(r) > 0 ? [...r].reverse() : r);

/**
 * Closed mesh from 2D rings (outer + holes) in an (a, b) plane extruded along t ∈ [t0, t1];
 * `map(a, b, t)` gives world points. `leftHanded` tells whether (a, b, t) is a left-handed frame (faces flipped).
 */
export function extrudeRings(rings: Vec2[][], t0: number, t1: number, map: (a: number, b: number, t: number) => Vec3, leftHanded = false): Face3[] {
  if (t1 < t0) [t0, t1] = [t1, t0];
  const outer = ccw(rings[0]);
  const holes = rings.slice(1).map(cw);
  const faces: Face3[] = [];
  faces.push(
    face(
      outer.map((p) => map(p.x, p.y, t1)),
      holes.map((h) => h.map((p) => map(p.x, p.y, t1))),
    ),
  );
  faces.push(
    face(
      [...outer].reverse().map((p) => map(p.x, p.y, t0)),
      holes.map((h) => [...h].reverse().map((p) => map(p.x, p.y, t0))),
    ),
  );
  for (const r of [outer, ...holes])
    for (let i = 0; i < r.length; i++) {
      const p = r[i],
        q = r[(i + 1) % r.length];
      if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-6) continue;
      faces.push(face([map(p.x, p.y, t0), map(q.x, q.y, t0), map(q.x, q.y, t1), map(p.x, p.y, t1)]));
    }
  return leftHanded ? faces.map(flipFace) : faces;
}

const xy = (z0: number) => (a: number, b: number, t: number) => v3(a, b, t + z0);

function circle(c: Vec2, r: number, n = 16): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) out.push({ x: c.x + r * Math.cos((i / n) * Math.PI * 2), y: c.y + r * Math.sin((i / n) * Math.PI * 2) });
  return out;
}

/** Local mesh of a catalog solid (item-local coordinates). */
export function solidFaces(s: Solid): Face3[] {
  switch (s.kind) {
    case 'box': {
      const r = [
        { x: s.min.x, y: s.min.y },
        { x: s.max.x, y: s.min.y },
        { x: s.max.x, y: s.max.y },
        { x: s.min.x, y: s.max.y },
      ];
      return extrudeRings([r], s.min.z, s.max.z, xy(0));
    }
    case 'cyl': {
      const c = s.center;
      if (s.axis === 'z') return extrudeRings([circle({ x: c.x, y: c.y }, s.r)], c.z, c.z + s.h, xy(0));
      if (s.axis === 'x') return extrudeRings([circle({ x: c.y, y: c.z }, s.r)], c.x, c.x + s.h, (a, b, t) => v3(t, a, b));
      return extrudeRings([circle({ x: c.x, y: c.z }, s.r)], c.y, c.y + s.h, (a, b, t) => v3(a, t, b), true);
    }
    case 'prism': {
      if (s.profile.length < 3) return [];
      if (s.plane === 'xy') return extrudeRings([s.profile], s.from, s.to, xy(0));
      if (s.plane === 'xz') return extrudeRings([s.profile], s.from, s.to, (a, b, t) => v3(a, t, b), true);
      return extrudeRings([s.profile], s.from, s.to, (a, b, t) => v3(t, a, b));
    }
  }
}

function bounds(faces: Face3[]): { min: Vec3; max: Vec3 } {
  const min = v3(Infinity, Infinity, Infinity),
    max = v3(-Infinity, -Infinity, -Infinity);
  for (const f of faces)
    for (const p of f.pts) {
      min.x = Math.min(min.x, p.x);
      min.y = Math.min(min.y, p.y);
      min.z = Math.min(min.z, p.z);
      max.x = Math.max(max.x, p.x);
      max.y = Math.max(max.y, p.y);
      max.z = Math.max(max.z, p.z);
    }
  return { min, max };
}

// ---------------- polygon-clipping glue ----------------
function diff(subject: Vec2[], holes: Vec2[][]): Vec2[][][] {
  if (!holes.length) return [[subject]];
  try {
    return pcDiff([[subject]], holes.map((h) => [h]));
  } catch {
    return [[subject]];
  }
}
export function unionRings(polys: Vec2[][][]): Vec2[][][] {
  if (!polys.length) return [];
  try {
    return pcUnion(polys);
  } catch {
    return polys;
  }
}

// ---------------- builders ----------------
export interface SceneOptions {
  /** limit to these levels */
  levelIds?: Id[];
  hiddenLayers?: Set<string>;
  /** include rooms' floors and ceilings */
  rooms?: boolean;
}

type Contributor = (project: Project, level: Level, ctx: SceneCtx) => SceneSolid[];
const contributors: Contributor[] = [];
/** Later phases add solids (structure, stairs …). */
export function registerSceneContributor(c: Contributor): void {
  contributors.push(c);
}

export interface SceneCtx {
  mat: (id: Id) => Material;
  layerCode: (id: Id) => string;
  z0: number;
}

const FALLBACK: Material = { id: 'mat-none', name: { th: '-', en: '-' }, color: '#cccccc', opacity: 1, render: 'opaque', hatch: 'none', category: 'other' };

export function solidOf(base: Omit<SceneSolid, 'min' | 'max' | 'render' | 'color' | 'opacity' | 'cutHatch'> & { opacity?: number }, m: Material): SceneSolid {
  const b = bounds(base.faces);
  return {
    ...base,
    render: m.render,
    color: m.color,
    opacity: Math.max(0, Math.min(1, m.opacity * (base.opacity ?? 1))),
    cutHatch: m.cutHatch,
    min: b.min,
    max: b.max,
  };
}

/** Wall mesh: faces with opening holes, reveals, top/bottom; ends at junctions are closed but not drawn. */
function wallSolid(project: Project, level: Level, g: WallGeom, ctx: SceneCtx, degree: Map<Id, number>): SceneSolid | null {
  const w = level.walls.find((x) => x.id === g.id)!;
  const z0 = ctx.z0 + w.baseOffset;
  const z1 = ctx.z0 + (w.height === 'level' ? level.height : w.height);
  if (z1 - z0 < 1 || g.length < 1) return null;
  const ops = [...openingGeoms(level).values()].filter((o) => o.wall.id === g.id);
  const preset = project.settings.wallPresets.find((p) => p.id === w.presetId);
  const P = (u: number, v: number) => ({ x: g.a.x + g.dir.x * u + g.n.x * v, y: g.a.y + g.dir.y * u + g.n.y * v });
  const tOf = (p: Vec2) => (p.x - g.a.x) * g.dir.x + (p.y - g.a.y) * g.dir.y;
  const faces: Face3[] = [];
  const holes2 = ops.map((o) => [
    { x: o.t0, y: ctx.z0 + o.o.sill },
    { x: o.t1, y: ctx.z0 + o.o.sill },
    { x: o.t1, y: ctx.z0 + o.o.sill + o.o.height },
    { x: o.t0, y: ctx.z0 + o.o.sill + o.o.height },
  ]);
  // side faces in (t, z) coordinates
  for (const side of [1, -1] as const) {
    const pa = side === 1 ? g.leftA : g.rightA;
    const pb = side === 1 ? g.leftB : g.rightB;
    const ta = tOf(pa),
      tb = tOf(pb);
    const rect = [
      { x: ta, y: z0 },
      { x: tb, y: z0 },
      { x: tb, y: z1 },
      { x: ta, y: z1 },
    ];
    const v = side * g.half;
    for (const poly of diff(rect, holes2)) {
      const map = (r: Vec2[]) => r.map((p) => {
        const q = P(p.x, v);
        return v3(q.x, q.y, p.y);
      });
      // left face (outward +n): seen from outside, t runs backwards → reverse the (t,z) CCW ring
      const outer = side === 1 ? [...ccw(poly[0])].reverse() : ccw(poly[0]);
      const hs = poly.slice(1).map((h) => (side === 1 ? [...cw(h)].reverse() : cw(h)));
      faces.push(face(map(outer), hs.map(map)));
    }
  }
  // reveals
  for (const o of ops) {
    const s = Math.max(z0, ctx.z0 + o.o.sill);
    const h = Math.min(z1, ctx.z0 + o.o.sill + o.o.height);
    const L0 = P(o.t0, g.half),
      R0 = P(o.t0, -g.half),
      L1 = P(o.t1, g.half),
      R1 = P(o.t1, -g.half);
    faces.push(face([v3(R0.x, R0.y, s), v3(L0.x, L0.y, s), v3(L0.x, L0.y, h), v3(R0.x, R0.y, h)])); // jamb at t0, normal +dir
    faces.push(face([v3(L1.x, L1.y, s), v3(R1.x, R1.y, s), v3(R1.x, R1.y, h), v3(L1.x, L1.y, h)])); // jamb at t1, normal −dir
    if (s > z0 + 0.5) faces.push(face([v3(R0.x, R0.y, s), v3(R1.x, R1.y, s), v3(L1.x, L1.y, s), v3(L0.x, L0.y, s)])); // sill, +z
    if (h < z1 - 0.5) faces.push(face([v3(L0.x, L0.y, h), v3(L1.x, L1.y, h), v3(R1.x, R1.y, h), v3(R0.x, R0.y, h)])); // head, −z
  }
  // top & bottom (bottom has gaps under doors)
  const foot = [g.rightA, g.rightB, g.leftB, g.leftA];
  faces.push(face(ccw(foot).map((p) => v3(p.x, p.y, z1))));
  const doorCuts = ops.filter((o) => ctx.z0 + o.o.sill <= z0 + 0.5).map((o) => [P(o.t0, g.half + 1), P(o.t1, g.half + 1), P(o.t1, -g.half - 1), P(o.t0, -g.half - 1)]);
  for (const poly of diff(ccw(foot), doorCuts)) faces.push(face([...ccw(poly[0])].reverse().map((p) => v3(p.x, p.y, z0))));
  // ends
  const endA = (degree.get(w.a) ?? 0) <= 1;
  const endB = (degree.get(w.b) ?? 0) <= 1;
  faces.push(face([v3(g.leftA.x, g.leftA.y, z0), v3(g.rightA.x, g.rightA.y, z0), v3(g.rightA.x, g.rightA.y, z1), v3(g.leftA.x, g.leftA.y, z1)], undefined, endA ? undefined : false));
  faces.push(face([v3(g.rightB.x, g.rightB.y, z0), v3(g.leftB.x, g.leftB.y, z0), v3(g.leftB.x, g.leftB.y, z1), v3(g.rightB.x, g.rightB.y, z1)], undefined, endB ? undefined : false));
  const m = ctx.mat(preset?.materialId ?? 'mat-brick');
  const solid = solidOf(
    { id: w.id, part: 'wall', category: 'wall', layer: ctx.layerCode(w.layerId), levelId: level.id, materialId: m.id, faces, exterior: w.kind === 'exterior' },
    m,
  );
  solid.cutHatch = preset?.cutHatch ?? m.cutHatch ?? 'brick';
  solid.render = 'opaque';
  solid.opacity = 1;
  return solid;
}

/** Frames, leaves and glass of openings. */
function openingSolids(level: Level, ctx: SceneCtx): SceneSolid[] {
  const out: SceneSolid[] = [];
  for (const og of openingGeoms(level).values()) {
    const o = og.o;
    if (o.type === 'void' || o.type === 'arch') continue;
    const g = og.wall;
    const fw = o.frame.width,
      fd = Math.min(o.frame.depth, g.half * 2);
    const s = ctx.z0 + o.sill,
      h = s + o.height;
    const P = (u: number, v: number) => ({ x: g.a.x + g.dir.x * u + g.n.x * v, y: g.a.y + g.dir.y * u + g.n.y * v });
    const boxW = (u0: number, u1: number, v0: number, v1: number, zz0: number, zz1: number): Face3[] =>
      extrudeRings([[P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]], zz0, zz1, xy(0));
    const layer = ctx.layerCode(o.layerId);
    const push = (part: string, faces: Face3[], matId: string) =>
      out.push(solidOf({ id: o.id, part, category: 'opening', layer, levelId: level.id, materialId: matId, faces }, ctx.mat(matId)));
    const fm = o.frame.materialId;
    const isDoor = o.category === 'door';
    push('frame', [...boxW(og.t0, og.t0 + fw, -fd / 2, fd / 2, s, h), ...boxW(og.t1 - fw, og.t1, -fd / 2, fd / 2, s, h), ...boxW(og.t0, og.t1, -fd / 2, fd / 2, h - fw, h), ...(isDoor ? [] : boxW(og.t0, og.t1, -fd / 2, fd / 2, s, s + fw))], fm);
    const glassy = !isDoor || /glass|sliding|folding/.test(o.type);
    const inner0 = og.t0 + fw,
      inner1 = og.t1 - fw;
    const zs = isDoor ? s + 5 : s + fw;
    const n = Math.max(1, o.leafCount);
    const step = (inner1 - inner0) / n;
    for (let i = 0; i < n; i++) {
      const a = inner0 + i * step,
        b = a + step;
      if (glassy) {
        const lf = isDoor ? 50 : 40;
        push('sash', [...boxW(a, a + lf, -20, 20, zs, h - fw), ...boxW(b - lf, b, -20, 20, zs, h - fw), ...boxW(a, b, -20, 20, zs, zs + lf), ...boxW(a, b, -20, 20, h - fw - lf, h - fw)], fm);
        push('glass', boxW(a + lf, b - lf, -3, 3, zs + lf, h - fw - lf), o.glassMaterialId ?? 'mat-glass');
      } else {
        push('leaf', boxW(a, b, -20, 20, zs, h - fw), (o.params.leafMaterialId as string) ?? 'mat-door-wood');
      }
    }
  }
  return out;
}

function itemSolidsScene(project: Project, level: Level, it: Item, ctx: SceneCtx): SceneSolid[] {
  const T = itemTransform({ ...it, z: it.z + ctx.z0 });
  const out: SceneSolid[] = [];
  for (const s of itemSolids(it, project)) {
    let faces = solidFaces(s).map((f) => {
      const g: Face3 = { pts: f.pts.map(T.p3), n: f.n, draw: f.draw };
      if (f.holes) g.holes = f.holes.map((h) => h.map(T.p3));
      return g;
    });
    if (it.mirrored) faces = faces.map((f) => ({ ...f, pts: [...f.pts].reverse(), holes: f.holes?.map((h) => [...h].reverse()) }));
    faces = faces.map((f) => ({ ...f, n: newell(f.pts) }));
    const m = ctx.mat(s.materialId);
    out.push(solidOf({ id: it.id, part: s.part, category: 'item', layer: ctx.layerCode(it.layerId), levelId: level.id, materialId: m.id, faces, opacity: it.opacity ?? 1 }, m));
  }
  return out;
}

const CEILING_MEP = new Set<MepKind>(['light-ceiling', 'downlight', 'cove-light', 'ceiling-fan', 'exhaust-fan', 'smoke', 'wifi', 'cctv']);
const FLOOR_MEP = new Set<MepKind>(['floor-drain', 'waste']);
export const isCeilingMep = (k: MepKind) => CEILING_MEP.has(k);
export const isFloorMep = (k: MepKind) => FLOOR_MEP.has(k);

function mepSolid(level: Level, p: MepPoint, ctx: SceneCtx, ceilingAt: (pt: Vec2) => number): SceneSolid | null {
  if (FLOOR_MEP.has(p.kind)) return null;
  let faces: Face3[];
  if (CEILING_MEP.has(p.kind)) {
    const zc = ctx.z0 + (p.z || ceilingAt(p));
    const r = p.kind === 'downlight' ? 50 : p.kind === 'ceiling-fan' ? 600 : 120;
    faces = extrudeRings([circle(p, r)], zc - (p.kind === 'ceiling-fan' ? 300 : 30), zc, xy(0));
  } else {
    const big = p.kind === 'db' ? 300 : p.kind.startsWith('ac') ? 0 : 86;
    if (big === 0) return null;
    const T = itemTransform({ x: p.x, y: p.y, z: ctx.z0 + p.z - big / 2, rotation: p.rotation, mirrored: false });
    faces = solidFaces({ kind: 'box', part: 'plate', min: { x: -big / 2, y: 0, z: 0 }, max: { x: big / 2, y: 12, z: big }, materialId: 'mat-plastic-white' }).map((f) => {
      const pts = f.pts.map(T.p3);
      return { pts, n: newell(pts) };
    });
  }
  const m = ctx.mat('mat-plastic-white');
  const s = solidOf({ id: p.id, part: p.kind, category: 'mep', layer: ctx.layerCode(p.layerId), levelId: level.id, materialId: m.id, faces }, m);
  s.mepKind = p.kind;
  return s;
}

/** Build every solid of the selected levels in world coordinates (z includes the level elevation). */
export function buildScene(project: Project, opts: SceneOptions = {}): SceneSolid[] {
  const mats = new Map(project.materials.map((m) => [m.id, m]));
  const layers = new Map(project.layers.map((l) => [l.id, l.code]));
  const out: SceneSolid[] = [];
  for (const level of project.levels) {
    if (opts.levelIds && !opts.levelIds.includes(level.id)) continue;
    const ctx: SceneCtx = { mat: (id) => mats.get(id) ?? FALLBACK, layerCode: (id) => layers.get(id) ?? id, z0: level.elevation };
    const geo = wallGeometryOf(level);
    const degree = new Map<Id, number>();
    for (const w of level.walls) {
      degree.set(w.a, (degree.get(w.a) ?? 0) + 1);
      degree.set(w.b, (degree.get(w.b) ?? 0) + 1);
    }
    for (const g of geo.walls.values()) {
      const s = wallSolid(project, level, g, ctx, degree);
      if (s) out.push(s);
    }
    out.push(...openingSolids(level, ctx));
    for (const it of level.items) if (!it.hidden) out.push(...itemSolidsScene(project, level, it, ctx));
    const rooms = resolveRooms(level).filter((r) => r.rings);
    const ceilingAt = (pt: Vec2) => {
      const r = rooms.find((x) => x.rings && pointIn(pt, x.rings[0]));
      return r ? r.room.ceiling.height : level.defaultCeilingHeight;
    };
    for (const p of level.mep) {
      const s = mepSolid(level, p, ctx, ceilingAt);
      if (s) out.push(s);
    }
    if (opts.rooms !== false) {
      // structural slab under the whole footprint (walls ∪ rooms)
      const foot = unionRings([...[...geo.walls.values()].map((g) => [ccw(g.polygon)]), ...rooms.map((r) => [ccw(r.rings![0])])]);
      const slabM = ctx.mat('mat-slab');
      for (const poly of foot)
        out.push(solidOf({ id: `slab:${level.id}`, part: 'slab', category: 'floor', layer: 'A-FLOR', levelId: level.id, materialId: slabM.id, faces: extrudeRings(poly, ctx.z0 - level.slabThickness, ctx.z0, xy(0)) }, slabM));
      for (const s of out)
        if (s.part === 'slab') {
          s.cutHatch = 'concrete';
          s.render = 'opaque';
          s.opacity = 1;
        }
      for (const r of rooms) {
        const c = r.room.ceiling;
        if (c.type === 'exposed') continue;
        const m = ctx.mat(c.materialId);
        const ch = ctx.z0 + c.height;
        out.push(solidOf({ id: r.room.id, part: 'ceiling', category: 'ceiling', layer: 'A-CLNG', levelId: level.id, materialId: m.id, faces: extrudeRings(r.rings!, ch, ch + 12, xy(0)) }, m));
        for (const d of c.drops) if (d.polygon.length >= 3) out.push(solidOf({ id: d.id, part: 'drop', category: 'ceiling', layer: 'A-CLNG', levelId: level.id, materialId: m.id, faces: extrudeRings([d.polygon], ctx.z0 + d.height, ch, xy(0)) }, m));
      }
    }
    for (const c of contributors) out.push(...c(project, level, ctx));
  }
  return opts.hiddenLayers ? out.filter((s) => !opts.hiddenLayers!.has(s.layer)) : out;
}

function pointIn(p: Vec2, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
