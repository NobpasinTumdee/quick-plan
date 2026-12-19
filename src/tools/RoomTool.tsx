import type { Vec2 } from '../core/model/types';
import type { SnapResult } from '../core/geometry/snap';
import { cross, dot, sub } from '../core/geometry/vec';
import { parseLength } from '../core/units/parse';
import { formatLength } from '../core/units/format';
import { wallPropsFromPreset } from '../state/commands';
import { useUi } from '../state/uiStore';
import { t } from '../i18n';
import { ctx } from './ctx';
import type { PointerInfo, Tool } from './types';
import { OvPoly, SnapMarker, TempDim, TypedInput } from '../render/overlay';
import type { WallGeom } from '../core/geometry/wallJoins';
import { createRoomFromRect } from './roomOps';

const TYPE_CHARS = /^[0-9.+\-*/()xmc ]$/i;

/**
 * Room tool: drag (or click–click) a rectangle = CLEAR internal size; walls are created outward by their
 * thickness. After the first corner you can type W [Tab] D [Enter].
 */
export class RoomTool implements Tool {
  id = 'room' as const;
  cursor = 'crosshair';
  start: Vec2 | null = null;
  current: Vec2 | null = null;
  snap: SnapResult | null = null;
  dragging = false;
  downAt: Vec2 | null = null;
  typedW = '';
  typedD = '';
  field: 'w' | 'd' = 'w';

  busy() {
    return !!this.start;
  }
  deactivate() {
    this.reset();
  }
  private reset() {
    this.start = null;
    this.current = null;
    this.dragging = false;
    this.typedW = '';
    this.typedD = '';
    this.field = 'w';
    ctx.tick();
  }

  private corner(raw: Vec2, ctrl = false): Vec2 {
    this.snap = ctx.snap(raw, { disabled: ctrl });
    let p = this.snap.p;
    if (this.start && (this.typedW || this.typedD)) {
      const unit = ctx.doc().settings.displayUnit;
      const sx = Math.sign(p.x - this.start.x) || 1;
      const sy = Math.sign(p.y - this.start.y) || 1;
      const w = this.typedW ? parseLength(this.typedW, unit) : null;
      const d = this.typedD ? parseLength(this.typedD, unit) : null;
      p = {
        x: w && w.ok ? this.start.x + sx * Math.round(w.mm) : p.x,
        y: d && d.ok ? this.start.y + sy * Math.round(d.mm) : p.y,
      };
    }
    return p;
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = this.corner(e.p, e.ctrl);
    if (!this.start) {
      this.start = p;
      this.current = p;
      this.downAt = e.s;
      this.dragging = true;
    } else {
      this.current = p;
      this.create();
    }
    ctx.tick();
  }

  move(e: PointerInfo) {
    this.current = this.corner(e.p, e.ctrl);
    ctx.tick();
  }

  up(e: PointerInfo) {
    if (!this.start || !this.dragging) return;
    this.dragging = false;
    const moved = this.downAt ? Math.hypot(e.s.x - this.downAt.x, e.s.y - this.downAt.y) : 0;
    if (moved > 6) {
      this.current = this.corner(e.p, e.ctrl);
      this.create();
    }
  }

  key(e: KeyboardEvent): boolean {
    if (e.key === 'Escape') {
      if (!this.start) return false;
      this.reset();
      return true;
    }
    if (!this.start) return false;
    if (e.key === 'Tab') {
      this.field = this.field === 'w' ? 'd' : 'w';
      ctx.tick();
      return true;
    }
    if (e.key === 'Enter') {
      if (this.typedW && this.typedD) {
        this.current = this.corner(useUi.getState().cursor ?? this.start);
        this.create();
      }
      return true;
    }
    if (e.key === 'Backspace') {
      if (this.field === 'w') this.typedW = this.typedW.slice(0, -1);
      else this.typedD = this.typedD.slice(0, -1);
      this.refresh();
      return true;
    }
    if (e.key.length === 1 && TYPE_CHARS.test(e.key) && !e.ctrlKey && !e.metaKey) {
      if (this.field === 'w') this.typedW += e.key;
      else this.typedD += e.key;
      this.refresh();
      return true;
    }
    return false;
  }

  private refresh() {
    const c = useUi.getState().cursor;
    if (c) this.current = this.corner(c);
    ctx.tick();
  }

  private create() {
    const a = this.start;
    const b = this.current;
    this.reset();
    if (!a || !b) return;
    if (Math.abs(a.x - b.x) < 300 || Math.abs(a.y - b.y) < 300) return;
    const opts = useUi.getState().toolOptions;
    const props = wallPropsFromPreset(ctx.doc(), opts.roomWallPresetId);
    createRoomFromRect(a, b, props);
  }

  overlay() {
    const unit = ctx.doc().settings.displayUnit;
    const a = this.start;
    const b = this.current;
    const th = wallPropsFromPreset(ctx.doc(), useUi.getState().toolOptions.roomWallPresetId).thickness;
    if (!a || !b) return <SnapMarker snap={this.snap} />;
    const x0 = Math.min(a.x, b.x),
      x1 = Math.max(a.x, b.x),
      y0 = Math.min(a.y, b.y),
      y1 = Math.max(a.y, b.y);
    const inner = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    const outer = [
      { x: x0 - th, y: y0 - th },
      { x: x1 + th, y: y0 - th },
      { x: x1 + th, y: y1 + th },
      { x: x0 - th, y: y1 + th },
    ];
    const W = x1 - x0;
    const D = y1 - y0;
    return (
      <g pointerEvents="none">
        <OvPoly pts={outer} color="var(--accent)" w={1} fill="var(--accent)" fillOpacity={0.12} />
        <OvPoly pts={inner} color="var(--accent)" w={1.5} fill="var(--panel)" fillOpacity={0.4} />
        <TempDim a={inner[3]} b={inner[2]} text={formatLength(W, unit, undefined, true)} offsetPx={-18} />
        <TempDim a={inner[1]} b={inner[2]} text={formatLength(D, unit, undefined, true)} offsetPx={18} />
        <TypedInput
          p={b}
          label={this.field === 'w' ? t('room.typeW') : t('room.typeD')}
          value={this.field === 'w' ? this.typedW : this.typedD}
          parsed={`${formatLength(W, unit)} × ${formatLength(D, unit)} ${unit} · ${((W * D) / 1e6).toFixed(2)} m²`}
        />
        <SnapMarker snap={this.snap} />
      </g>
    );
  }
}

/** Find an existing wall whose face lies on the given rectangle side (to share it instead of duplicating). */
export function sharedWallOffset(walls: WallGeom[], p0: Vec2, p1: Vec2, outward: Vec2): number | null {
  const dir = sub(p1, p0);
  const L = Math.hypot(dir.x, dir.y);
  const u = { x: dir.x / L, y: dir.y / L };
  for (const w of walls) {
    if (Math.abs(cross(w.dir, u)) > 1e-3) continue;
    const s = dot(sub(w.a, p0), outward);
    if (Math.abs(s - w.half) > 2) continue;
    // overlap along the side
    const ta = dot(sub(w.a, p0), u);
    const tb = dot(sub(w.b, p0), u);
    const lo = Math.max(Math.min(ta, tb), 0);
    const hi = Math.min(Math.max(ta, tb), L);
    if (hi - lo > L * 0.5 || hi - lo > 300) return w.half;
  }
  return null;
}
