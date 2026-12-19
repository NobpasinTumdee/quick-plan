import type { Id, Level, Vec2 } from '../core/model/types';
import { dist, dot, mul, sub } from '../core/geometry/vec';
import { findEntity, type EntityRef } from '../core/model/entities';
import { formatLength } from '../core/units/format';
import { useDoc, findLevel } from '../state/docStore';
import { useUi } from '../state/uiStore';
import { apply } from '../state/docStore';
import { activeLevel, finishNodeDrag } from '../state/commands';
import { translateEntities, canMove } from '../state/movers';
import { deleteEntities } from '../state/deleters';
import { hiddenLayerCodes, lockedLayerCodes } from '../state/selectors';
import { wallsAtNode, moveNode } from '../core/geometry/wallGraph';
import { ctx } from './ctx';
import { allPickables, boxSelect, hitTest } from './hitTest';
import { handlesFor, registerHandles, type DragOp } from './handles';
import type { PointerInfo, Tool } from './types';
import { OvPoly, OvHandle, SnapMarker, TempDim } from '../render/overlay';
import { t } from '../i18n';
import { smartGuides, altDistances, type GuideLine } from './guides';

export function pickablesNow() {
  const doc = ctx.doc();
  return allPickables(doc, ctx.level(), hiddenLayerCodes(doc), lockedLayerCodes(doc));
}

// ---------- wall handles ----------
registerHandles((_project, level, ent, single) => {
  if (ent.kind !== 'wall' || !single || ent.obj.locked) return [];
  const w = ent.obj;
  const a = level.nodes.find((n) => n.id === w.a);
  const b = level.nodes.find((n) => n.id === w.b);
  if (!a || !b) return [];
  return [
    { p: a, shape: 'square', cursor: 'move', start: () => new NodeDrag(a.id) },
    { p: b, shape: 'square', cursor: 'move', start: () => new NodeDrag(b.id) },
    { p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, shape: 'circle', cursor: 'grab', start: (e) => new WallParallelDrag(w.id, e.p) },
  ];
});

class NodeDrag implements DragOp {
  constructor(private nodeId: Id) {
    useDoc.getState().begin('move node');
  }
  move(e: PointerInfo) {
    const lvl = ctx.level();
    const own = wallsAtNode(lvl, this.nodeId);
    const others = own.map((w) => (w.a === this.nodeId ? w.b : w.a));
    const anchor = others.length === 1 ? lvl.nodes.find((n) => n.id === others[0]) : undefined;
    const s = ctx.snap(e.p, { disabled: e.ctrl, excludeNodeIds: [this.nodeId], excludeWallIds: own.map((w) => w.id), from: anchor });
    apply('move node', (d) => moveNode(activeLevel(d), this.nodeId, s.p));
    ctx.tick();
  }
  up() {
    apply('move node', (d) => finishNodeDrag(activeLevel(d), [this.nodeId]));
    useDoc.getState().commit();
  }
  cancel() {
    useDoc.getState().cancel();
  }
  overlay() {
    const lvl = ctx.level();
    const n = lvl.nodes.find((x) => x.id === this.nodeId);
    if (!n) return null;
    const unit = ctx.doc().settings.displayUnit;
    return (
      <g pointerEvents="none">
        {wallsAtNode(lvl, this.nodeId).map((w) => {
          const o = lvl.nodes.find((x) => x.id === (w.a === this.nodeId ? w.b : w.a));
          return o ? <TempDim key={w.id} a={o} b={n} text={formatLength(dist(o, n), unit, undefined, true)} /> : null;
        })}
        <SnapMarker snap={useUi.getState().snap} />
      </g>
    );
  }
}

class WallParallelDrag implements DragOp {
  base: Level;
  normal: Vec2;
  moved = 0;
  constructor(private wallId: Id, private start: Vec2) {
    this.base = ctx.level();
    const g = ctx.geo().walls.get(wallId)!;
    this.normal = g.n;
    useDoc.getState().begin('move wall');
  }
  move(e: PointerInfo) {
    const s = ctx.snap(e.p, { disabled: e.ctrl, excludeWallIds: [this.wallId] });
    const off = Math.round(dot(sub(s.p, this.start), this.normal));
    this.moved = off;
    const delta = mul(this.normal, off);
    apply('move wall', (d) => translateEntities(activeLevel(d), this.base, [this.wallId], delta));
    ctx.tick();
  }
  up() {
    const w = ctx.level().walls.find((x) => x.id === this.wallId);
    if (w) apply('move wall', (d) => finishNodeDrag(activeLevel(d), [w.a, w.b]));
    useDoc.getState().commit();
  }
  cancel() {
    useDoc.getState().cancel();
  }
  overlay() {
    const g = ctx.geo().walls.get(this.wallId);
    if (!g) return null;
    const unit = ctx.doc().settings.displayUnit;
    const m = { x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 };
    const from = sub(m, mul(this.normal, this.moved));
    return this.moved ? <TempDim a={from} b={m} text={formatLength(Math.abs(this.moved), unit, undefined, true)} /> : null;
  }
}

/** Move the current selection; snaps the grabbed point; Shift constrains to an axis. */
export class MoveSelectionDrag implements DragOp {
  base: Level;
  guides: GuideLine[] = [];
  delta: Vec2 = { x: 0, y: 0 };
  constructor(private ids: Id[], private start: Vec2) {
    this.base = ctx.level();
    useDoc.getState().begin('move');
  }
  move(e: PointerInfo) {
    const movable = this.ids.filter((id) => canMove(this.base, id));
    if (!movable.length) return;
    const ownWalls = movable.filter((id) => this.base.walls.some((w) => w.id === id));
    const ownNodes = this.base.walls.filter((w) => ownWalls.includes(w.id)).flatMap((w) => [w.a, w.b]);
    const s = ctx.snap(e.p, { disabled: e.ctrl, excludeWallIds: ownWalls, excludeNodeIds: ownNodes });
    let delta = sub(s.p, ctx.snap(this.start, { disabled: true }).p);
    if (e.shift) delta = Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
    // smart guides for non-wall entities
    const sg = e.ctrl ? null : smartGuides(this.base, movable, delta, ctx.px(6));
    if (sg) {
      delta = sg.delta;
      this.guides = sg.guides;
    } else this.guides = [];
    this.delta = delta;
    apply('move', (d) => translateEntities(activeLevel(d), this.base, movable, delta));
    ctx.tick();
  }
  up() {
    const lvl = ctx.level();
    const nodeIds = lvl.walls.filter((w) => this.ids.includes(w.id)).flatMap((w) => [w.a, w.b]);
    if (nodeIds.length) apply('move', (d) => finishNodeDrag(activeLevel(d), nodeIds));
    useDoc.getState().commit();
    this.guides = [];
  }
  cancel() {
    useDoc.getState().cancel();
  }
  overlay() {
    return (
      <g pointerEvents="none">
        {this.guides.map((g, i) => (
          <OvPoly key={i} pts={[g.a, g.b]} closed={false} color="var(--guide)" w={1} />
        ))}
        {useUi.getState().altDown && altDistances(ctx.level(), this.ids)}
      </g>
    );
  }
}

class BoxSelect implements DragOp {
  cur: Vec2;
  constructor(private start: Vec2, private additive: boolean) {
    this.cur = start;
  }
  move(e: PointerInfo) {
    this.cur = e.p;
    ctx.tick();
  }
  up() {
    const crossing = this.cur.x < this.start.x;
    const ids = boxSelect(pickablesNow(), this.start, this.cur, crossing);
    useUi.getState().select(ids, this.additive);
    ctx.tick();
  }
  cancel() {}
  overlay() {
    const crossing = this.cur.x < this.start.x;
    const pts = [this.start, { x: this.cur.x, y: this.start.y }, this.cur, { x: this.start.x, y: this.cur.y }];
    return (
      <OvPoly
        pts={pts}
        color={crossing ? 'var(--success)' : 'var(--selection)'}
        fill={crossing ? 'var(--success)' : 'var(--selection)'}
        fillOpacity={0.08}
        w={1}
        dash={crossing ? '5 3' : undefined}
      />
    );
  }
}

export class SelectTool implements Tool {
  id = 'select' as const;
  cursor = 'default';
  op: DragOp | null = null;
  pending: { e: PointerInfo; hitId: Id | null; additive: boolean; onSelected: boolean } | null = null;

  busy() {
    return !!this.op;
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const doc = ctx.doc();
    const lvl = ctx.level();
    const ui = useUi.getState();
    // handles of the selection
    const ents = ui.selection.map((id) => findEntity(lvl, id)).filter((x): x is EntityRef => !!x);
    const hs = handlesFor(doc, lvl, ents);
    const tol = ctx.px(7);
    const h = hs.find((x) => dist(x.p, e.p) <= tol);
    if (h) {
      this.op = h.start(e);
      return;
    }
    const hit = hitTest(pickablesNow(), e.p, ctx.px(4));
    const onSelected = !!hit && ui.selection.includes(hit.id);
    this.pending = { e, hitId: hit?.id ?? null, additive: e.shift, onSelected };
  }

  move(e: PointerInfo) {
    if (this.op) {
      this.op.move(e);
      return;
    }
    if (this.pending) {
      const d = Math.hypot(e.s.x - this.pending.e.s.x, e.s.y - this.pending.e.s.y);
      if (d < 4) return;
      const { hitId, additive, onSelected } = this.pending;
      const lvl = ctx.level();
      const isRoom = hitId ? findEntity(lvl, hitId)?.kind === 'room' : false;
      if (hitId && !isRoom) {
        if (!onSelected) useUi.getState().select([hitId], additive);
        const ids = useUi.getState().selection;
        this.op = new MoveSelectionDrag(ids, this.pending.e.p);
      } else {
        this.op = new BoxSelect(this.pending.e.p, additive);
      }
      this.pending = null;
      this.op.move(e);
      return;
    }
    // hover
    const hit = hitTest(pickablesNow(), e.p, ctx.px(4));
    const id = hit?.id ?? null;
    if (useUi.getState().hover !== id) useUi.getState().set({ hover: id });
  }

  up(e: PointerInfo) {
    if (this.op) {
      this.op.up(e);
      this.op = null;
      ctx.tick();
      return;
    }
    if (this.pending) {
      const { hitId, additive } = this.pending;
      if (hitId) useUi.getState().select([hitId], additive);
      else if (!additive) useUi.getState().clearSelection();
      this.pending = null;
    }
  }

  key(e: KeyboardEvent): boolean {
    const ui = useUi.getState();
    if (this.op?.key?.(e)) return true;
    if (e.key === 'Escape') {
      if (this.op) {
        this.op.cancel();
        this.op = null;
        ctx.tick();
        return true;
      }
      if (ui.selection.length) {
        ui.clearSelection();
        return true;
      }
      return false;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ui.selection.length) {
      const ids = ui.selection;
      apply(t('cmd.delete'), (d) => deleteEntities(activeLevel(d), ids));
      ui.clearSelection();
      return true;
    }
    if (e.key.startsWith('Arrow') && ui.selection.length && !e.ctrlKey) {
      const doc = ctx.doc();
      const step = e.shiftKey ? doc.settings.nudgeBig : doc.settings.nudge;
      const delta = {
        x: e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
        y: e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0,
      };
      const ids = ui.selection;
      const base = findLevel(doc, ui.levelId ?? doc.levels[0].id);
      apply('nudge', (d) => {
        const lvl = activeLevel(d);
        translateEntities(lvl, base, ids.filter((id) => canMove(base, id)), delta);
        finishNodeDrag(lvl, lvl.walls.filter((w) => ids.includes(w.id)).flatMap((w) => [w.a, w.b]));
      });
      return true;
    }
    return false;
  }

  overlay() {
    const doc = useDoc.getState().doc;
    if (!doc) return null;
    const lvl = ctx.level();
    const ui = useUi.getState();
    const ents = ui.selection.map((id) => findEntity(lvl, id)).filter((x): x is EntityRef => !!x);
    const hs = this.op ? [] : handlesFor(doc, lvl, ents);
    return (
      <g>
        {this.op?.overlay?.()}
        {hs.map((h, i) => (
          <OvHandle key={i} p={h.p} shape={h.shape} />
        ))}
      </g>
    );
  }
}

