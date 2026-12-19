import type { Id, Item, Level, Vec2 } from '../../core/model/types';
import { registerPickables } from '../hitTest';
import { registerMover } from '../../state/movers';
import { registerHandles, type DragOp, type Handle } from '../handles';
import { registerTool } from '../ToolManager';
import { FurnitureTool } from './FurnitureTool';
import { itemFootprint } from '../../core/scene/solids';
import { pointInPolygon, distToPolygonEdge, bbox } from '../../core/geometry/polygon';
import { layerCodeOf } from '../../state/selectors';
import { getCatalogDef } from '../../catalog';
import { snapItemToWall, itemCollisions, itemWallDistances, smartGuideSnap } from '../../core/geometry/items';
import { registerPlanLayer } from '../../core/projection/plan';
import { planItemPrims } from '../../core/projection/planItems';
import { ctx } from '../ctx';
import { useDoc, apply } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { activeLevel } from '../../state/commands';
import { setGuideProviders } from '../guides';
import { OvPoly, TempDim } from '../../render/overlay';
import { formatLength, formatAngle } from '../../core/units/format';
import { add, angleOf, dot, rotate, sub } from '../../core/geometry/vec';
import type { PointerInfo } from '../types';
import { registerPlanOverlay } from '../../views/PlanView';

registerTool(new FurnitureTool());

// ---------- picking ----------
registerPickables((project, level) =>
  level.items
    .filter((it) => !it.hidden)
    .map((it) => {
      const outline = itemFootprint(it);
      const def = getCatalogDef(it.catalogId, project);
      return {
        id: it.id,
        // rugs sit below everything, wall-hung items above floor items
        z: def?.noCollide && it.h <= 20 ? 5 : 20 + Math.min(9, Math.round(it.z / 300)),
        outline,
        hit: (p: Vec2, tol: number) => pointInPolygon(p, outline) || distToPolygonEdge(p, outline) <= tol,
        layerCode: layerCodeOf(project, it.layerId),
      };
    }),
);

// ---------- plan drawing ----------
registerPlanLayer(60, (project, level, opts) => {
  void opts;
  return planItemPrims(project, level, { cutPlane: level.cutPlaneHeight, layerCode: (id) => layerCodeOf(project, id) });
});

// ---------- moving ----------
const R = Math.round;
/** Items move freely; a single snap-to-wall item re-snaps to walls within 150 mm (Ctrl disables). */
registerMover('item', (level, base, id, delta) => {
  const b = base.items.find((i) => i.id === id);
  const it = level.items.find((i) => i.id === id);
  if (!b || !it) return;
  it.x = R(b.x + delta.x);
  it.y = R(b.y + delta.y);
  const ui = useUi.getState();
  const def = getCatalogDef(it.catalogId);
  if (ui.selection.length === 1 && def?.snapToWall && def.mount !== 'host' && !moveNoSnap) {
    const s = snapItemToWall(base, { x: it.x, y: it.y }, it.w, it.d, 150, it.rotation);
    if (s) {
      it.x = s.x;
      it.y = s.y;
      it.rotation = s.rotation;
    }
  }
  // follow host
  for (const child of level.items) {
    if (child.hostId !== id || ui.selection.includes(child.id)) continue;
    const bc = base.items.find((i) => i.id === child.id);
    if (bc) {
      child.x = R(bc.x + (it.x - b.x));
      child.y = R(bc.y + (it.y - b.y));
    }
  }
});
let moveNoSnap = false;
window.addEventListener('keydown', (e) => (moveNoSnap = e.ctrlKey || e.metaKey), true);
window.addEventListener('keyup', (e) => (moveNoSnap = e.ctrlKey || e.metaKey), true);

// ---------- smart guides & Alt distances ----------
setGuideProviders(
  (base, ids, delta, tol) => {
    const moving = base.items.filter((i) => ids.includes(i.id));
    if (!moving.length || moving.length !== ids.length) return null;
    const others = base.items.filter((i) => !ids.includes(i.id) && !i.hidden).map(itemFootprint);
    // wall faces act as guide targets too (their outline)
    for (const g of ctx.geo().walls.values()) others.push(g.polygon);
    const r = smartGuideSnap(moving.map(itemFootprint), others, delta, tol);
    return { delta: { x: R(r.delta.x), y: R(r.delta.y) }, guides: r.guides };
  },
  (level, ids) => <AltDistances level={level} ids={ids} />,
);

function AltDistances({ level, ids }: { level: Level; ids: Id[] }) {
  const unit = useDoc.getState().doc!.settings.displayUnit;
  const items = level.items.filter((i) => ids.includes(i.id));
  return (
    <g pointerEvents="none">
      {items.flatMap((it) =>
        itemWallDistances(level, it)
          .filter((h) => h.dist < 8000)
          .map((h, i) => <TempDim key={it.id + i} a={h.from} b={h.to} offsetPx={0} color="var(--accent)" text={formatLength(h.dist, unit, undefined, true)} />),
      )}
    </g>
  );
}

/** Alt held with items selected (no drag): distances to walls. Collisions: red outlines. */
function ItemsOverlay() {
  const alt = useUi((s) => s.altDown);
  const sel = useUi((s) => s.selection);
  useUi((s) => s.camera);
  const doc = useDoc((s) => s.doc);
  if (!doc) return null;
  const level = ctx.level();
  const col = collisionsOf(level);
  const bad = new Set(col.flatMap((c) => (c.wall ? [c.a] : [c.a, c.b])));
  return (
    <g pointerEvents="none">
      {[...bad].map((id) => {
        const it = level.items.find((i) => i.id === id);
        return it ? <OvPoly key={id} pts={itemFootprint(it)} color="var(--danger)" w={2} fill="var(--danger)" fillOpacity={0.08} /> : null;
      })}
      {alt && <AltDistances level={level} ids={sel} />}
    </g>
  );
}
registerPlanOverlay(ItemsOverlay);

const colCache = new WeakMap<Item[], { walls: unknown; out: ReturnType<typeof itemCollisions> }>();
export function collisionsOf(level: Level) {
  const c = colCache.get(level.items);
  if (c && c.walls === level.walls) return c.out;
  const out = itemCollisions(level, (it) => !!getCatalogDef(it.catalogId)?.noCollide);
  colCache.set(level.items, { walls: level.walls, out });
  return out;
}

// ---------- handles: 8 resize + rotate ----------
type Corner = { sx: -1 | 0 | 1; sy: -1 | 0 | 1 };
const CORNERS: Corner[] = [
  { sx: -1, sy: -1 },
  { sx: 0, sy: -1 },
  { sx: 1, sy: -1 },
  { sx: 1, sy: 0 },
  { sx: 1, sy: 1 },
  { sx: 0, sy: 1 },
  { sx: -1, sy: 1 },
  { sx: -1, sy: 0 },
];

function localToWorld(it: Item, p: Vec2): Vec2 {
  return add({ x: it.x, y: it.y }, rotate(p, it.rotation));
}

class ResizeDrag implements DragOp {
  base: Item;
  w = 0;
  d = 0;
  constructor(
    private id: Id,
    private c: Corner,
  ) {
    this.base = ctx.level().items.find((i) => i.id === id)!;
    useDoc.getState().begin('resize');
  }
  move(e: PointerInfo) {
    const b = this.base;
    const p = ctx.snap(e.p, { disabled: e.ctrl }).p;
    const local = rotate(sub(p, { x: b.x, y: b.y }), -b.rotation);
    const fromCentre = e.alt;
    let w = b.w,
      d = b.d;
    let cx = 0,
      cy = 0;
    if (this.c.sx) {
      const edge = local.x * this.c.sx;
      w = fromCentre ? Math.max(50, 2 * edge) : Math.max(50, edge + b.w / 2);
      if (!fromCentre) cx = (this.c.sx * (w - b.w)) / 2;
    }
    if (this.c.sy) {
      const edge = local.y * this.c.sy;
      d = fromCentre ? Math.max(20, 2 * edge) : Math.max(20, edge + b.d / 2);
      if (!fromCentre) cy = (this.c.sy * (d - b.d)) / 2;
    }
    if (e.shift && this.c.sx && this.c.sy) {
      const k = Math.max(w / b.w, d / b.d);
      w = b.w * k;
      d = b.d * k;
      if (!fromCentre) {
        cx = (this.c.sx * (w - b.w)) / 2;
        cy = (this.c.sy * (d - b.d)) / 2;
      }
    }
    const centre = localToWorld(b, { x: cx, y: cy });
    this.w = R(w);
    this.d = R(d);
    apply('resize', (doc) => {
      const it = activeLevel(doc).items.find((i) => i.id === this.id);
      if (!it) return;
      it.w = this.w;
      it.d = this.d;
      it.x = R(centre.x);
      it.y = R(centre.y);
    });
    ctx.tick();
  }
  up() {
    useDoc.getState().commit();
  }
  cancel() {
    useDoc.getState().cancel();
  }
  overlay() {
    const it = ctx.level().items.find((i) => i.id === this.id);
    if (!it) return null;
    const unit = ctx.doc().settings.displayUnit;
    const fp = itemFootprint(it);
    return (
      <g pointerEvents="none">
        <TempDim a={fp[3]} b={fp[2]} text={formatLength(it.w, unit, undefined, true)} />
        <TempDim a={fp[2]} b={fp[1]} text={formatLength(it.d, unit, undefined, true)} />
      </g>
    );
  }
}

class RotateDrag implements DragOp {
  base: Item;
  angle = 0;
  constructor(private ids: Id[], private pivot: Vec2, private start: Vec2) {
    this.base = ctx.level().items.find((i) => i.id === ids[0])!;
    useDoc.getState().begin('rotate');
  }
  move(e: PointerInfo) {
    let a = angleOf(sub(e.p, this.pivot)) - angleOf(sub(this.start, this.pivot));
    const step = e.shift ? 15 : 1;
    a = Math.round(a / step) * step;
    // magnet to 90° multiples
    const abs = (this.base.rotation + a + 360) % 90;
    if (!e.shift && (abs < 3 || abs > 87)) a = Math.round((this.base.rotation + a) / 90) * 90 - this.base.rotation;
    this.angle = a;
    const baseLevel = this.baseLevel;
    apply('rotate', (doc) => {
      const lvl = activeLevel(doc);
      for (const id of this.ids) {
        const b = baseLevel.items.find((i) => i.id === id);
        const it = lvl.items.find((i) => i.id === id);
        if (!b || !it) continue;
        const c = rotate({ x: b.x, y: b.y }, a, this.pivot);
        it.x = R(c.x);
        it.y = R(c.y);
        it.rotation = (((b.rotation + a) % 360) + 360) % 360;
      }
    });
    ctx.tick();
  }
  baseLevel = ctx.level();
  up() {
    useDoc.getState().commit();
  }
  cancel() {
    useDoc.getState().cancel();
  }
  overlay() {
    const s = ctx.S(this.pivot);
    return (
      <g pointerEvents="none">
        <circle cx={s.x} cy={s.y} r={3} fill="var(--accent)" />
        <text x={s.x + 8} y={s.y - 8} fontSize={12} fill="var(--accent)">
          {formatAngle(((this.base.rotation + this.angle) % 360 + 360) % 360)}
        </text>
      </g>
    );
  }
}

registerHandles((_project, level, ent, single) => {
  if (ent.kind !== 'item' || !single) return [];
  const it = ent.obj as Item;
  if (it.locked) return [];
  const out: Handle[] = CORNERS.map((c) => ({
    p: localToWorld(it, { x: (c.sx * it.w) / 2, y: (c.sy * it.d) / 2 }),
    shape: 'square' as const,
    cursor: c.sx && c.sy ? 'nwse-resize' : c.sx ? 'ew-resize' : 'ns-resize',
    start: () => new ResizeDrag(it.id, c),
  }));
  const rotP = localToWorld(it, { x: 0, y: it.d / 2 + ctx.px(28) });
  out.push({
    p: rotP,
    shape: 'circle',
    cursor: 'grab',
    start: () => new RotateDrag([it.id], { x: it.x, y: it.y }, rotP),
  });
  void level;
  return out;
});

// ---------- commands ----------
export function rotateSelection(deg: number): void {
  const ids = useUi.getState().selection;
  const level = ctx.level();
  const items = level.items.filter((i) => ids.includes(i.id) && !i.locked);
  if (!items.length) return;
  const bb = bbox(items.flatMap(itemFootprint));
  const pivot = items.length === 1 ? { x: items[0].x, y: items[0].y } : { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
  apply('rotate 90°', (d) => {
    for (const it of activeLevel(d).items) {
      if (!items.some((s) => s.id === it.id)) continue;
      const c = rotate({ x: it.x, y: it.y }, deg, pivot);
      it.x = R(c.x);
      it.y = R(c.y);
      it.rotation = (((it.rotation + deg) % 360) + 360) % 360;
    }
  });
}

/** Mirror horizontally (screen x) or vertically, about the selection centre. */
export function mirrorSelection(axis: 'h' | 'v'): void {
  const ids = useUi.getState().selection;
  const items = ctx.level().items.filter((i) => ids.includes(i.id) && !i.locked);
  if (!items.length) return;
  const bb = bbox(items.flatMap(itemFootprint));
  const cx = (bb.minX + bb.maxX) / 2,
    cy = (bb.minY + bb.maxY) / 2;
  apply('mirror', (d) => {
    for (const it of activeLevel(d).items) {
      if (!items.some((s) => s.id === it.id)) continue;
      if (axis === 'h') {
        it.x = R(2 * cx - it.x);
        it.rotation = (360 - it.rotation) % 360;
      } else {
        it.y = R(2 * cy - it.y);
        it.rotation = (540 - it.rotation) % 360;
      }
      it.mirrored = !it.mirrored;
    }
  });
}

export function isItemSelection(): boolean {
  const ids = useUi.getState().selection;
  return ids.length > 0 && ctx.level().items.some((i) => ids.includes(i.id));
}

void dot;
