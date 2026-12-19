import type { Opening, OpeningCategory, OpeningType, Vec2 } from '../core/model/types';
import { clampOffset, computeOpening, createOpening, edgeGaps, nearestWallFor, nextTag, type OpeningGeom } from '../core/geometry/openings';
import { parseLength } from '../core/units/parse';
import { formatLength } from '../core/units/format';
import { apply } from '../state/docStore';
import { activeLevel } from '../state/commands';
import { useUi, type ToolId } from '../state/uiStore';
import { t } from '../i18n';
import { ctx } from './ctx';
import type { PointerInfo, Tool } from './types';
import { OvPoly, TempDim, TypedInput } from '../render/overlay';
import { wallGeometryOf } from '../core/geometry/levelGeometry';

const TYPE_CHARS = /^[0-9.+\-*/()xmc ]$/i;

/**
 * Door / window / opening placement. Hover a wall → ghost with temporary dimensions from the opening edges to
 * the wall-face corners. Type a number (or click a dimension label) to set that distance, Tab switches side,
 * Enter/click places. X flips the opening side, Shift+X the hinge.
 */
export class OpeningTool implements Tool {
  cursor = 'crosshair';
  ghost: { wallId: string; offset: number; side: 'left' | 'right' } | null = null;
  hinge: 'start' | 'end' = 'start';
  flipSide = false;
  typed = '';
  field: 'start' | 'end' = 'start';
  locked = false;

  constructor(
    public id: ToolId,
    private category: OpeningCategory,
  ) {}

  deactivate() {
    this.ghost = null;
    this.typed = '';
    this.locked = false;
  }
  busy() {
    return this.locked || !!this.typed;
  }

  private spec(): { type: OpeningType; width: number; height: number; sill: number } {
    const o = useUi.getState().toolOptions;
    if (this.category === 'door') return { type: o.doorType as OpeningType, width: o.doorWidth, height: 2000, sill: 0 };
    if (this.category === 'window') return { type: o.windowType as OpeningType, width: o.windowWidth, height: o.windowHeight, sill: o.windowSill };
    return { type: o.openingType, width: 900, height: 2000, sill: 0 };
  }

  private proto(): Opening | null {
    if (!this.ghost) return null;
    const sp = this.spec();
    const opensTo = (this.ghost.side === 'left') !== this.flipSide ? 'left' : 'right';
    return createOpening(this.category, sp.type, this.ghost.wallId, this.ghost.offset, {
      tag: '',
      width: sp.width,
      height: sp.height,
      sill: sp.sill,
      hinge: this.hinge,
      opensTo,
    });
  }

  private geom(): OpeningGeom | null {
    const o = this.proto();
    if (!o) return null;
    const lvl = ctx.level();
    const w = wallGeometryOf(lvl).walls.get(o.wallId);
    if (!w) return null;
    return computeOpening(w, o, lvl.openings);
  }

  private applyTyped(): void {
    if (!this.ghost || !this.typed) return;
    const r = parseLength(this.typed, ctx.doc().settings.displayUnit);
    if (!r.ok) return;
    const g = this.geom();
    if (!g) return;
    const width = this.spec().width;
    const gaps = edgeGaps(g, this.ghost.side);
    this.ghost.offset = this.field === 'start' ? gaps.faceStart + r.mm + width / 2 : gaps.faceEnd - r.mm - width / 2;
  }

  move(e: PointerInfo) {
    if (this.locked) return;
    const lvl = ctx.level();
    const hit = nearestWallFor(lvl, e.p, ctx.px(25));
    if (!hit) {
      this.ghost = null;
    } else {
      const width = this.spec().width;
      this.ghost = { wallId: hit.wall.id, offset: clampOffset(hit.wall, width, hit.offset), side: hit.side };
      const g0 = this.geom();
      if (!e.ctrl && g0) {
        // snap the nearest edge-to-corner distance to 10 mm steps
        const gaps = edgeGaps(g0, hit.side);
        const near = gaps.start <= gaps.end ? gaps.start : gaps.end;
        const snapped = Math.round(near / 10) * 10;
        this.ghost.offset += gaps.start <= gaps.end ? snapped - near : near - snapped;
      }
      if (this.typed) this.applyTyped();
    }
    ctx.tick();
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    if (!this.ghost) this.move(e);
    this.place();
  }

  private place() {
    const g = this.geom();
    if (!g || g.issue) {
      if (g?.issue) useUi.getState().toast(t('opening.invalid'), 'error');
      return;
    }
    const o = g.o;
    const prefix = this.category === 'door' ? 'D' : this.category === 'window' ? 'W' : 'O';
    apply(t(`tool.${this.category === 'opening' ? 'opening' : this.category}`), (d) => {
      const lvl = activeLevel(d);
      lvl.openings.push({ ...o, offset: Math.round(o.offset), tag: nextTag(d.levels, prefix) });
    });
    this.typed = '';
    this.locked = false;
    ctx.tick();
  }

  key(e: KeyboardEvent): boolean {
    if (e.key === 'x' || e.key === 'X') {
      if (e.shiftKey) this.hinge = this.hinge === 'start' ? 'end' : 'start';
      else this.flipSide = !this.flipSide;
      ctx.tick();
      return true;
    }
    if (!this.ghost) return false;
    if (e.key === 'Escape') {
      if (!this.typed && !this.locked) return false;
      this.typed = '';
      this.locked = false;
      ctx.tick();
      return true;
    }
    if (e.key === 'Tab') {
      this.field = this.field === 'start' ? 'end' : 'start';
      this.applyTyped();
      ctx.tick();
      return true;
    }
    if (e.key === 'Enter') {
      this.applyTyped();
      this.place();
      return true;
    }
    if (e.key === 'Backspace') {
      this.typed = this.typed.slice(0, -1);
      this.applyTyped();
      ctx.tick();
      return true;
    }
    if (e.key.length === 1 && TYPE_CHARS.test(e.key) && e.key !== 'x' && !e.ctrlKey) {
      this.typed += e.key;
      this.locked = true;
      this.applyTyped();
      ctx.tick();
      return true;
    }
    return false;
  }

  overlay() {
    const g = this.geom();
    if (!g || !this.ghost) return null;
    const unit = ctx.doc().settings.displayUnit;
    const side = this.ghost.side;
    const gaps = edgeGaps(g, side);
    const sv = side === 'left' ? g.wall.half : -g.wall.half;
    const bad = !!g.issue;
    const color = bad ? 'var(--danger)' : 'var(--accent)';
    const h = g.wall.half + 2;
    const pts = [g.P(g.t0, -h), g.P(g.t1, -h), g.P(g.t1, h), g.P(g.t0, h)];
    // swing preview (doors)
    const swing: Vec2[] = [];
    if (this.category === 'door') {
      const s = g.o.opensTo === 'right' ? -1 : 1;
      const hingeU = g.o.hinge === 'end' ? g.t1 : g.t0;
      const len = g.t1 - g.t0;
      for (let i = 0; i <= 12; i++) {
        const a = (Math.PI / 2) * (i / 12);
        const dir = g.o.hinge === 'end' ? -1 : 1;
        swing.push(g.P(hingeU + dir * len * Math.cos(a), s * (g.wall.half + len * Math.sin(a))));
      }
    }
    const lockAt = (f: 'start' | 'end') => () => {
      this.locked = true;
      this.field = f;
      this.typed = '';
      ctx.tick();
    };
    return (
      <g>
        <OvPoly pts={pts} color={color} fill={color} fillOpacity={0.3} w={1.5} />
        {swing.length > 0 && <OvPoly pts={[g.P(g.o.hinge === 'end' ? g.t1 : g.t0, (g.o.opensTo === 'right' ? -1 : 1) * g.wall.half), ...swing]} color={color} w={1} closed={false} dash="4 3" />}
        <TempDim
          a={g.P(gaps.faceStart, sv)}
          b={g.P(g.t0, sv)}
          text={formatLength(gaps.start, unit, undefined, true)}
          offsetPx={side === 'left' ? -24 : 24}
          color={this.field === 'start' && this.locked ? 'var(--snap)' : color}
          onClick={lockAt('start')}
        />
        <TempDim
          a={g.P(g.t1, sv)}
          b={g.P(gaps.faceEnd, sv)}
          text={formatLength(gaps.end, unit, undefined, true)}
          offsetPx={side === 'left' ? -24 : 24}
          color={this.field === 'end' && this.locked ? 'var(--snap)' : color}
          onClick={lockAt('end')}
        />
        {(this.locked || this.typed) && (
          <TypedInput
            p={g.center}
            label={this.field === 'start' ? t('opening.distStart') : t('opening.distEnd')}
            value={this.typed}
            parsed={(() => {
              if (!this.typed) return '';
              const r = parseLength(this.typed, unit);
              return r.ok ? formatLength(r.mm, unit, undefined, true) : '?';
            })()}
          />
        )}
      </g>
    );
  }
}
