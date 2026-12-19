import polygonClipping, { type Geom } from 'polygon-clipping';
import type { HatchId, Vec2, Vec3, ViewStyle } from '../model/types';
import type { Face3, SceneSolid } from '../scene/buildScene';
import { unionRings } from '../scene/buildScene';
import { intersection as pcIntersection } from '../geometry/polygon';
import type { Prim2D } from './prim';
import { LW, primsBounds, type Bounds } from './prim';

// ---------------- basis ----------------
/** View basis: u = right, v = up on paper, w = towards the viewer. */
export interface Basis {
  o: Vec3;
  u: Vec3;
  v: Vec3;
  w: Vec3;
}
const dot3 = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm3 = (a: Vec3): Vec3 => {
  const L = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / L, y: a.y / L, z: a.z / L };
};

/** Basis for a viewer looking along `look` (world up stays up; looking straight down needs `upHint`). */
export function basisLooking(o: Vec3, look: Vec3, upHint?: Vec3): Basis {
  const w = norm3({ x: -look.x, y: -look.y, z: -look.z });
  let u: Vec3;
  if (Math.abs(w.z) > 0.999) {
    const up = upHint ?? { x: 0, y: 1, z: 0 };
    u = norm3(cross3(up, w));
  } else u = norm3(cross3({ x: 0, y: 0, z: 1 }, w));
  const v = cross3(w, u);
  return { o, u, v, w };
}

export const projectPt = (b: Basis, p: Vec3): Vec2 => {
  const d = sub3(p, b.o);
  return { x: dot3(d, b.u), y: dot3(d, b.v) };
};
export const depthOf = (b: Basis, p: Vec3): number => dot3(sub3(p, b.o), b.w);

// ---------------- clipping ----------------
/** Half-space kept: f(p) ≥ 0 */
export type HalfSpace = (p: Vec3) => number;

function clipPoly(pts: Vec3[], f: HalfSpace): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    const fa = f(a),
      fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  return out;
}
function clipSeg(a: Vec3, b: Vec3, fs: HalfSpace[]): [Vec3, Vec3] | null {
  let t0 = 0,
    t1 = 1;
  for (const f of fs) {
    const fa = f(a),
      fb = f(b);
    if (fa < 0 && fb < 0) return null;
    if (fa < 0) t0 = Math.max(t0, fa / (fa - fb));
    else if (fb < 0) t1 = Math.min(t1, fa / (fa - fb));
    if (t0 >= t1) return null;
  }
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  return [at(t0), at(t1)];
}

// ---------------- options / output ----------------
export interface ProjectOptions {
  basis: Basis;
  /** extra half-spaces (crop) */
  clips?: HalfSpace[];
  /** section: cut at depth 0 and keep what lies behind it */
  cut?: boolean;
  /** keep depth ≥ −far */
  far?: number;
  style: ViewStyle;
  scale: number;
  filter?: (s: SceneSolid) => boolean;
  /** 2D crop rectangle in view coordinates applied to cut faces */
  cropRect?: { x0: number; x1: number; y0?: number; y1?: number };
}

export interface ProjFace {
  solid: SceneSolid;
  rings: Vec2[][];
  depth: number;
  occludes: boolean;
}

export interface ProjectedView {
  prims: Prim2D[];
  faces: ProjFace[];
  cuts: { solid: SceneSolid; rings: Vec2[][] }[];
  bounds: Bounds;
}

const GLASS_FILL = '#9cc7da';

function shade(hex: string, k: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)))
    .toString(16)
    .padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

const occluderOf = (s: SceneSolid) => s.render === 'opaque' && s.opacity >= 0.99;

function lwFor(s: SceneSolid): number {
  if (s.render === 'glass') return LW.hatch;
  switch (s.category) {
    case 'wall':
    case 'floor':
      return LW.visibleThin;
    case 'mep':
      return LW.hatch;
    case 'opening':
      return LW.furniture;
    default:
      return LW.furniture;
  }
}

const key = (p: Vec3) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)},${Math.round(p.z * 10)}`;

/** Feature edges of a mesh: edge → faces sharing it. */
function edgeMap(faces: Face3[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  faces.forEach((f, i) => {
    for (const r of [f.pts, ...(f.holes ?? [])])
      for (let k = 0; k < r.length; k++) {
        const a = key(r[k]),
          b = key(r[(k + 1) % r.length]);
        if (a === b) continue;
        const id = a < b ? `${a}|${b}` : `${b}|${a}`;
        const l = m.get(id);
        if (l) l.push(i);
        else m.set(id, [i]);
      }
  });
  return m;
}
const edgeCache = new WeakMap<Face3[], Map<string, number[]>>();

// segment occlusion by polygons (2D)
function insideRings(p: Vec2, rings: Vec2[][]): boolean {
  let inside = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
  return inside;
}
function coveredIntervals(a: Vec2, b: Vec2, rings: Vec2[][]): [number, number][] {
  const ts = [0, 1];
  const dx = b.x - a.x,
    dy = b.y - a.y;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i],
        q = ring[(i + 1) % ring.length];
      const ex = q.x - p.x,
        ey = q.y - p.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den;
      const s = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
      if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
    }
  ts.sort((x, y) => x - y);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const t0 = ts[i],
      t1 = ts[i + 1];
    if (t1 - t0 < 1e-6) continue;
    const m = (t0 + t1) / 2;
    // shrink test point slightly towards the inside to avoid edges lying on the polygon border
    if (insideRings({ x: a.x + dx * m, y: a.y + dy * m }, rings)) out.push([t0, t1]);
  }
  return out;
}
function mergeIntervals(iv: [number, number][]): [number, number][] {
  iv.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const i of iv) {
    const last = out[out.length - 1];
    if (last && i[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], i[1]);
    else out.push([...i]);
  }
  return out;
}

// ---------------- section cut ----------------
function cutLoops(faces: Face3[], b: Basis): Vec2[][] {
  const segs: [Vec2, Vec2][] = [];
  for (const f of faces) {
    const dir = cross3(f.n, b.w);
    if (Math.hypot(dir.x, dir.y, dir.z) < 1e-9) continue; // face parallel to the plane
    const pts: { p: Vec2; s: number }[] = [];
    const d2 = projectPt({ ...b, o: { x: 0, y: 0, z: 0 } }, dir);
    for (const r of [f.pts, ...(f.holes ?? [])])
      for (let i = 0; i < r.length; i++) {
        const A = r[i],
          B = r[(i + 1) % r.length];
        const da = depthOf(b, A),
          db = depthOf(b, B);
        if (da >= 0 === db >= 0) continue;
        const t = da / (da - db);
        const P = { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t };
        const p = projectPt(b, P);
        pts.push({ p, s: p.x * d2.x + p.y * d2.y });
      }
    pts.sort((x, y) => x.s - y.s);
    for (let i = 0; i + 1 < pts.length; i += 2) segs.push([pts[i].p, pts[i + 1].p]);
  }
  // chain
  const k2 = (p: Vec2) => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`;
  const adj = new Map<string, { other: Vec2; idx: number }[]>();
  segs.forEach(([a, c], idx) => {
    if (k2(a) === k2(c)) return;
    for (const [p, q] of [
      [a, c],
      [c, a],
    ] as const) {
      const l = adj.get(k2(p)) ?? [];
      l.push({ other: q, idx });
      adj.set(k2(p), l);
    }
  });
  const used = new Set<number>();
  const loops: Vec2[][] = [];
  segs.forEach(([a, c], idx) => {
    if (used.has(idx) || k2(a) === k2(c)) return;
    used.add(idx);
    const loop = [a, c];
    let cur = c;
    for (let guard = 0; guard < 10000; guard++) {
      const next = (adj.get(k2(cur)) ?? []).find((e) => !used.has(e.idx));
      if (!next) break;
      used.add(next.idx);
      if (k2(next.other) === k2(loop[0])) break;
      loop.push(next.other);
      cur = next.other;
    }
    if (loop.length >= 3) loops.push(loop);
  });
  return loops;
}

function evenOdd(loops: Vec2[][]): Vec2[][][] {
  if (!loops.length) return [];
  try {
    const geoms = loops.map((l) => [l.map((p) => [p.x, p.y] as [number, number])]) as Geom[];
    const res = polygonClipping.xor(geoms[0], ...geoms.slice(1));
    return res.map((poly) => poly.map((r) => r.slice(0, -1).map(([x, y]) => ({ x, y }))));
  } catch {
    return loops.map((l) => [l]);
  }
}

// ---------------- main ----------------
interface Work {
  solid: SceneSolid;
  face: Face3;
  fi: number;
  rings: Vec2[][];
  depth: number;
}

export function projectScene(scene: SceneSolid[], o: ProjectOptions): ProjectedView {
  const b = o.basis;
  const clips: HalfSpace[] = [...(o.clips ?? [])];
  if (o.cut) clips.push((p) => -depthOf(b, p) - 0.01);
  if (o.far !== undefined) {
    const far = o.far;
    clips.push((p) => depthOf(b, p) + far);
  }
  const solids = o.filter ? scene.filter(o.filter) : scene;
  const work: Work[] = [];
  for (const s of solids) {
    s.faces.forEach((f, fi) => {
      if (f.draw === false) return;
      if (dot3(f.n, b.w) <= 1e-6) return; // back-facing or edge-on
      let pts = f.pts;
      for (const c of clips) {
        pts = clipPoly(pts, c);
        if (pts.length < 3) return;
      }
      const holes = (f.holes ?? [])
        .map((h) => {
          let q = h;
          for (const c of clips) {
            q = clipPoly(q, c);
            if (q.length < 3) return null;
          }
          return q;
        })
        .filter((h): h is Vec3[] => !!h);
      let dsum = 0;
      for (const p of pts) dsum += depthOf(b, p);
      work.push({ solid: s, face: f, fi, rings: [pts.map((p) => projectPt(b, p)), ...holes.map((h) => h.map((p) => projectPt(b, p)))], depth: dsum / pts.length });
    });
  }
  // painter: far → near; within equal depth, items after walls
  work.sort((a, c) => a.depth - c.depth);

  const prims: Prim2D[] = [];
  const mode = o.style.mode;
  const hidden = o.style.hiddenLines;
  const light = norm3({ x: b.w.x - 0.4 * b.u.x + 0.5 * b.v.x, y: b.w.y - 0.4 * b.u.y + 0.5 * b.v.y, z: b.w.z - 0.4 * b.u.z + 0.5 * b.v.z });
  const strokes: { a: Vec2; b: Vec2; wi: number; lw: number; id: string; layer: string }[] = [];

  const order = new Map<Face3, number>();
  work.forEach((w, i) => order.set(w.face, i));
  work.forEach((wk, wi) => {
    const s = wk.solid;
    const glass = s.render === 'glass' || s.render === 'translucent';
    if (hidden !== 'show' && s.render !== 'wire') {
      let fill: { color: string; opacity?: number };
      if (glass) fill = { color: mode === 'shaded' ? s.color : GLASS_FILL, opacity: Math.min(0.45, Math.max(0.12, s.opacity * 0.35)) };
      else if (mode === 'shaded') fill = { color: shade(s.color, 0.62 + 0.38 * Math.abs(dot3(wk.face.n, light))), opacity: s.opacity };
      else fill = { color: 'paper', opacity: s.opacity };
      prims.push({ t: 'polygon', rings: wk.rings, fill, id: s.id, layer: s.layer });
    }
    // feature edges of this face
    let em = edgeCache.get(s.faces);
    if (!em) {
      em = edgeMap(s.faces);
      edgeCache.set(s.faces, em);
    }
    const lw = lwFor(s);
    for (const r of [wk.face.pts, ...(wk.face.holes ?? [])])
      for (let k = 0; k < r.length; k++) {
        const A = r[k],
          B = r[(k + 1) % r.length];
        const ka = key(A),
          kb = key(B);
        if (ka === kb) continue;
        const sharing = em.get(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`) ?? [];
        const other = sharing.find((i) => i !== wk.fi);
        if (other !== undefined) {
          const of = s.faces[other];
          const smooth = dot3(of.n, wk.face.n) > Math.cos((25 * Math.PI) / 180);
          const front = dot3(of.n, b.w) > 1e-6;
          if (smooth && front && of.draw !== false) continue; // keep silhouettes
          // a shared edge is drawn once, by whichever face is painted last
          if ((order.get(of) ?? -1) > wi) continue;
        }
        const seg = clipSeg(A, B, clips);
        if (!seg) continue;
        const a2 = projectPt(b, seg[0]),
          b2 = projectPt(b, seg[1]);
        if (Math.hypot(a2.x - b2.x, a2.y - b2.y) < 0.5) continue;
        prims.push({ t: 'line', a: a2, b: b2, s: { lw }, id: s.id, layer: s.layer });
        if (hidden === 'dashed') strokes.push({ a: a2, b: b2, wi, lw, id: s.id, layer: s.layer });
      }
  });

  // dashed hidden lines: parts of edges covered by nearer opaque faces
  if (hidden === 'dashed') {
    const occ = work.map((w, i) => ({ i, w, bb: ringsBox(w.rings) })).filter((x) => occluderOf(x.w.solid));
    for (const st of strokes) {
      const sb = { x0: Math.min(st.a.x, st.b.x), x1: Math.max(st.a.x, st.b.x), y0: Math.min(st.a.y, st.b.y), y1: Math.max(st.a.y, st.b.y) };
      const iv: [number, number][] = [];
      for (const oc of occ) {
        if (oc.i <= st.wi || oc.w.solid.id === st.id) continue;
        if (oc.bb.x1 < sb.x0 || oc.bb.x0 > sb.x1 || oc.bb.y1 < sb.y0 || oc.bb.y0 > sb.y1) continue;
        iv.push(...coveredIntervals(st.a, st.b, oc.w.rings));
      }
      for (const [t0, t1] of mergeIntervals(iv)) {
        const p = (t: number) => ({ x: st.a.x + (st.b.x - st.a.x) * t, y: st.a.y + (st.b.y - st.a.y) * t });
        prims.push({ t: 'line', a: p(t0), b: p(t1), s: { lw: LW.hidden, dash: 'hidden' }, id: st.id, layer: st.layer });
      }
    }
  }

  // section cut faces
  const cuts: { solid: SceneSolid; rings: Vec2[][] }[] = [];
  if (o.cut) {
    const crop = o.cropRect;
    const cropPoly = crop
      ? [
          [
            { x: crop.x0, y: crop.y0 ?? -1e7 },
            { x: crop.x1, y: crop.y0 ?? -1e7 },
            { x: crop.x1, y: crop.y1 ?? 1e7 },
            { x: crop.x0, y: crop.y1 ?? 1e7 },
          ],
        ]
      : null;
    const byHatch = new Map<string, Vec2[][][]>();
    for (const s of solids) {
      let dmin = Infinity,
        dmax = -Infinity;
      for (const f of s.faces)
        for (const p of f.pts) {
          const d = depthOf(b, p);
          dmin = Math.min(dmin, d);
          dmax = Math.max(dmax, d);
        }
      if (!(dmin < 0 && dmax > 0)) continue;
      let polys = evenOdd(cutLoops(s.faces, b));
      if (cropPoly) {
        try {
          polys = pcIntersection(polys, [cropPoly]);
        } catch {
          /* keep uncropped */
        }
      }
      if (!polys.length) continue;
      if (s.category === 'wall' || s.category === 'floor' || s.category === 'structure') {
        const k = `${s.cutHatch ?? 'solid'}|${s.category === 'wall' && s.exterior ? 'ext' : 'int'}`;
        byHatch.set(k, [...(byHatch.get(k) ?? []), ...polys]);
      }
      for (const p of polys) cuts.push({ solid: s, rings: p });
    }
    const showHatch = o.style.showHatch;
    for (const [k, polys] of byHatch) {
      const [hatch, ext] = k.split('|');
      for (const p of unionRings(polys))
        prims.push({
          t: 'polygon',
          rings: p,
          s: { lw: ext === 'ext' ? LW.cutExterior : LW.cutInterior },
          fill: showHatch && hatch !== 'solid' ? { color: 'paper', hatch: hatch as HatchId } : { color: 'poche' },
          layer: 'A-WALL',
        });
    }
    for (const c of cuts) {
      const s = c.solid;
      if (s.category === 'wall' || s.category === 'floor' || s.category === 'structure') continue;
      const glass = s.render === 'glass' || s.render === 'translucent';
      prims.push({
        t: 'polygon',
        rings: c.rings,
        s: { lw: glass ? LW.hatch : s.category === 'ceiling' ? LW.visibleThin : LW.visibleThin },
        fill: glass ? { color: GLASS_FILL, opacity: 0.35 } : s.category === 'ceiling' ? { color: 'poche' } : { color: 'paper' },
        id: s.id,
        layer: s.layer,
      });
    }
  }

  const bounds = primsBounds(prims, o.scale);
  return { prims, faces: work.map((w) => ({ solid: w.solid, rings: w.rings, depth: w.depth, occludes: occluderOf(w.solid) })), cuts, bounds };
}

function ringsBox(rings: Vec2[][]) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const r of rings)
    for (const p of r) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
  return { x0, x1, y0, y1 };
}

/**
 * Fraction (0..1) of an entity's projected area that is not covered by nearer opaque faces.
 * Used by tests and by the auto-annotation to skip hidden objects.
 */
export function visibleFraction(view: ProjectedView, entityId: string): number {
  const idx = view.faces.map((f, i) => ({ f, i })).filter((x) => x.f.solid.id === entityId);
  if (!idx.length) return 0;
  const toG = (rings: Vec2[][]) => rings.map((r) => r.map((p) => [p.x, p.y] as [number, number]));
  try {
    const mine = polygonClipping.union(...(idx.map((x) => toG(x.f.rings)) as [Geom, ...Geom[]]));
    const area = (mp: ReturnType<typeof polygonClipping.union>) =>
      mp.reduce((s, poly) => s + poly.reduce((t, r, k) => t + (k === 0 ? 1 : -1) * Math.abs(ringArea(r)), 0), 0);
    const total = area(mine);
    if (total <= 0) return 0;
    const first = Math.min(...idx.map((x) => x.i));
    const occl = view.faces.filter((f, i) => i > first && f.occludes && f.solid.id !== entityId).map((f) => toG(f.rings) as Geom);
    if (!occl.length) return 1;
    const rest = polygonClipping.difference(mine, ...occl);
    return area(rest) / total;
  } catch {
    return 1;
  }
}
function ringArea(r: [number, number][]): number {
  let s = 0;
  for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return s / 2;
}
