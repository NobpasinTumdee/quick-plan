import type { Id, Level, MepKind, PaperSize, Project, Sheet, Vec2, ViewDef, Viewport } from '../model/types';
import type { Bounds, Prim2D } from '../projection/prim';
import { primsBounds } from '../projection/prim';
import { buildViewDrawing, type Translate } from '../projection/views';
import { buildLegend } from '../mep/symbols';
import { defaultViewStyle } from '../model/defaults';
import { newId } from '../model/ids';

/** Paper sizes in mm, portrait (w × h). */
export const PAPER: Record<PaperSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A2: { w: 420, h: 594 },
  A1: { w: 594, h: 841 },
};
export const SHEET_SCALES = [10, 20, 25, 50, 75, 100, 200];

export function sheetSize(s: Pick<Sheet, 'paper' | 'orientation'>): { w: number; h: number } {
  const p = PAPER[s.paper];
  return s.orientation === 'landscape' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}

/** Margins (mm): binding edge on the left. */
export const MARGIN = { l: 20, r: 10, t: 10, b: 10 };
export const TITLE_BLOCK = { w: 180, h: 42 };

/** Plan views are virtual (one per level) unless the project stores one. */
export const planViewId = (levelId: Id) => `view-plan-${levelId}`;
export function planViewFor(level: Level): Extract<ViewDef, { levelId: Id }> {
  return { id: planViewId(level.id), kind: 'plan' as const, levelId: level.id, name: level.name, scale: 50, style: defaultViewStyle() };
}
export function findView(p: Project, viewId: Id): ViewDef | undefined {
  const v = p.views.find((x) => x.id === viewId);
  if (v) return v;
  const lvl = p.levels.find((l) => planViewId(l.id) === viewId);
  if (lvl) return planViewFor(lvl);
  const r = p.levels.find((l) => `view-rcp-${l.id}` === viewId);
  if (r) return { id: viewId, kind: 'rcp', levelId: r.id, name: r.name, scale: 50, style: defaultViewStyle() };
  return undefined;
}

/** Map prims by an affine "translate + uniform scale" (no mirroring, so arcs and text angles are unchanged). */
export function mapPrims(prims: Prim2D[], f: (p: Vec2) => Vec2, k: number): Prim2D[] {
  return prims.map((q): Prim2D => {
    switch (q.t) {
      case 'line':
        return { ...q, a: f(q.a), b: f(q.b) };
      case 'polyline':
        return { ...q, pts: q.pts.map(f) };
      case 'polygon':
        return { ...q, rings: q.rings.map((r) => r.map(f)) };
      case 'arc':
        return { ...q, c: f(q.c), r: q.r * k };
      case 'circle':
        return { ...q, c: f(q.c), r: q.r * k };
      case 'text':
        return { ...q, p: f(q.p) };
    }
  });
}

export interface ViewportBox {
  id: Id;
  viewId: Id;
  /** paper mm, y down from the top-left corner (UI frame) */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ComposedSheet {
  /** paper mm, y up from the bottom-left corner (drawn with the usual y-up pipeline at scale 1) */
  prims: Prim2D[];
  w: number;
  h: number;
  boxes: ViewportBox[];
  bounds: Bounds;
}

export interface ComposeOptions {
  tr: Translate;
  hiddenLayers?: Set<string>;
  date?: string;
}

const T = (p: Vec2, text: string, size: number, o: Partial<Extract<Prim2D, { t: 'text' }>> = {}): Prim2D => ({ t: 'text', p, text, size, rot: 0, anchor: 'start', baseline: 'bottom', ...o });
const LN = (a: Vec2, b: Vec2, lw = 0.25): Prim2D => ({ t: 'line', a, b, s: { lw } });
const RECT = (x0: number, y0: number, x1: number, y1: number, lw = 0.35): Prim2D => ({
  t: 'polyline',
  pts: [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ],
  closed: true,
  s: { lw },
});

/** Graphic scale bar 0–1–2–3–5 m at 1:scale, bottom-left corner at `o` (paper mm, y up). */
export function scaleBar(o: Vec2, scale: number, label: string): Prim2D[] {
  const out: Prim2D[] = [];
  const steps = scale >= 100 ? [0, 1, 2, 5, 10] : scale <= 20 ? [0, 0.25, 0.5, 1, 2] : [0, 1, 2, 3, 5];
  const h = 1.6;
  for (let i = 0; i + 1 < steps.length; i++) {
    const x0 = o.x + (steps[i] * 1000) / scale;
    const x1 = o.x + (steps[i + 1] * 1000) / scale;
    out.push({ t: 'polygon', rings: [[{ x: x0, y: o.y }, { x: x1, y: o.y }, { x: x1, y: o.y + h }, { x: x0, y: o.y + h }]], s: { lw: 0.18 }, fill: { color: i % 2 === 0 ? 'ink' : 'paper' } });
  }
  for (const s of steps) out.push(T({ x: o.x + (s * 1000) / scale, y: o.y + h + 0.8 }, String(s), 1.8, { anchor: 'middle' }));
  const end = o.x + (steps[steps.length - 1] * 1000) / scale;
  out.push(T({ x: end + 2, y: o.y }, `${label} 1:${scale}`, 1.8));
  return out;
}

export const TITLE_FIELDS = ['project', 'client', 'address', 'designer', 'drawnBy', 'checkedBy', 'date', 'revision'] as const;

function titleBlock(s: Sheet, w: number, p: Project, scales: number[], o: ComposeOptions): Prim2D[] {
  const tr = o.tr;
  const x1 = w - MARGIN.r;
  const x0 = x1 - TITLE_BLOCK.w;
  const y0 = MARGIN.b;
  const y1 = y0 + TITLE_BLOCK.h;
  const tb = s.titleBlock;
  const out: Prim2D[] = [RECT(x0, y0, x1, y1, 0.5)];
  // left column: project + parties; right column: sheet name, number, scale, date
  const split = x0 + 100;
  out.push(LN({ x: split, y: y0 }, { x: split, y: y1 }));
  out.push(T({ x: x0 + 2, y: y1 - 5.5 }, tb.project || p.name, 3.5, { bold: true }));
  const rows: [string, string][] = [
    [tr('sheet.tb.client'), tb.client ?? ''],
    [tr('sheet.tb.address'), tb.address ?? ''],
    [tr('sheet.tb.designer'), tb.designer ?? ''],
    [tr('sheet.tb.drawnBy'), tb.drawnBy ?? ''],
    [tr('sheet.tb.checkedBy'), tb.checkedBy ?? ''],
  ];
  rows.forEach(([k, v], i) => {
    const y = y1 - 11 - i * 5.6;
    out.push(T({ x: x0 + 2, y }, k, 1.8, { color: 'muted' }));
    out.push(T({ x: x0 + 26, y }, v, 2.2));
  });
  out.push(LN({ x: split, y: y1 - 16 }, { x: x1, y: y1 - 16 }));
  out.push(T({ x: split + 2, y: y1 - 6 }, s.name, 3, { bold: true }));
  out.push(T({ x: split + 2, y: y1 - 12.5 }, tr('sheet.tb.sheetName'), 1.6, { color: 'muted' }));
  const cells: [string, string][] = [
    [tr('sheet.tb.number'), s.number],
    [tr('sheet.tb.scale'), scales.length ? [...new Set(scales)].map((k) => `1:${k}`).join(', ') : '—'],
    [tr('sheet.tb.date'), tb.date || o.date || ''],
    [tr('sheet.tb.revision'), tb.revision ?? ''],
  ];
  cells.forEach(([k, v], i) => {
    const cx = split + (i % 2) * 40;
    const cy = y1 - 16 - Math.floor(i / 2) * 13;
    if (i % 2 === 1) out.push(LN({ x: cx, y: cy }, { x: cx, y: cy - 13 }));
    out.push(T({ x: cx + 2, y: cy - 4 }, k, 1.6, { color: 'muted' }));
    out.push(T({ x: cx + 2, y: cy - 10 }, v, i === 0 ? 4 : 2.5, { bold: i === 0 }));
  });
  out.push(LN({ x: split, y: y1 - 29 }, { x: x1, y: y1 - 29 }));
  out.push(T({ x: x0 + 2, y: y0 + 1.5 }, tr('sheet.tb.printNote'), 1.6, { color: 'muted' }));
  return out;
}

export function viewportDrawing(p: Project, vp: Viewport, o: ComposeOptions) {
  const v = findView(p, vp.viewId);
  if (!v) return null;
  const d = buildViewDrawing(p, { ...v, scale: vp.scale } as ViewDef, { tr: o.tr, hiddenLayers: o.hiddenLayers });
  let prims = d.prims;
  let b = d.bounds;
  if (vp.crop) {
    const c = vp.crop;
    b = { minX: c.x, minY: c.y, maxX: c.x + c.w, maxY: c.y + c.h };
    // keep prims that touch the crop window (prims are not clipped; see DECISIONS)
    prims = prims.filter((q) => {
      const qb = primsBounds([q], vp.scale);
      return qb.maxX >= b.minX && qb.minX <= b.maxX && qb.maxY >= b.minY && qb.minY <= b.maxY;
    });
  }
  return { view: v, prims, bounds: b };
}

/** Compose a sheet: viewports, their titles, title block, scale bar and MEP legend. */
export function composeSheet(p: Project, s: Sheet, o: ComposeOptions): ComposedSheet {
  const { w, h } = sheetSize(s);
  const out: Prim2D[] = [RECT(MARGIN.l, MARGIN.b, w - MARGIN.r, h - MARGIN.t, 0.7)];
  const boxes: ViewportBox[] = [];
  const scales: number[] = [];
  const mepKinds = new Set<MepKind>();
  for (const vp of s.viewports) {
    const d = viewportDrawing(p, vp, o);
    if (!d || !Number.isFinite(d.bounds.minX)) continue;
    scales.push(vp.scale);
    const k = 1 / vp.scale;
    const cx = (d.bounds.minX + d.bounds.maxX) / 2;
    const cy = (d.bounds.minY + d.bounds.maxY) / 2;
    const px = vp.x;
    const py = h - vp.y; // UI y-down → paper y-up
    out.push(...mapPrims(d.prims, (q) => ({ x: px + (q.x - cx) * k, y: py + (q.y - cy) * k }), k));
    const bw = (d.bounds.maxX - d.bounds.minX) * k;
    const bh = (d.bounds.maxY - d.bounds.minY) * k;
    boxes.push({ id: vp.id, viewId: vp.viewId, x: px - bw / 2, y: vp.y - bh / 2, w: bw, h: bh });
    // view title under the viewport
    const ty = py - bh / 2 - 6;
    const tx = px - bw / 2;
    out.push(T({ x: tx, y: ty }, d.view.name, 3.5, { bold: true }));
    out.push(LN({ x: tx, y: ty - 1.2 }, { x: tx + Math.max(40, d.view.name.length * 2.6), y: ty - 1.2 }, 0.5));
    out.push(T({ x: tx, y: ty - 5 }, `${o.tr('sheet.scale')} 1:${vp.scale}`, 2.2));
    if (d.view.kind === 'plan' || d.view.kind === 'rcp') {
      const lvl = p.levels.find((l) => l.id === (d.view as { levelId: Id }).levelId);
      for (const m of lvl?.mep ?? []) mepKinds.add(m.kind);
    }
  }
  out.push(...titleBlock(s, w, p, scales, o));
  if (scales.length) out.push(...scaleBar({ x: MARGIN.l + 6, y: MARGIN.b + 6 }, scales[0], o.tr('sheet.scale')));
  if (mepKinds.size) {
    const lx = w - MARGIN.r - 62;
    const lg = buildLegend(mepKinds, (kk) => o.tr(`mepKind.${kk}`), 1, { x: 0, y: 0 }, o.tr('mep.legend'));
    // legend is laid out y-down from its origin; flip into the y-up sheet below the top border
    const top = h - MARGIN.t - 6;
    out.push(...mapPrims(lg.prims, (q) => ({ x: lx + q.x, y: top - q.y }), 1));
  }
  return { prims: out, w, h, boxes, bounds: { minX: 0, minY: 0, maxX: w, maxY: h } };
}

export function newSheet(p: Project, paper: PaperSize = 'A3', orientation: Sheet['orientation'] = 'landscape'): Sheet {
  const n = p.sheets.length + 1;
  return { id: newId('sheet'), number: `A-${100 + n}`, name: '', paper, orientation, viewports: [], titleBlock: { project: p.name } };
}

/** Best standard scale so a drawing of `w`×`h` model mm fits `aw`×`ah` paper mm. */
export function fitScale(w: number, h: number, aw: number, ah: number): number {
  for (const s of SHEET_SCALES) if (w / s <= aw && h / s <= ah) return s;
  return SHEET_SCALES[SHEET_SCALES.length - 1];
}
