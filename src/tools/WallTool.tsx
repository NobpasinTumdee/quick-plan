import type { Vec2 } from '../core/model/types';
import type { SnapResult } from '../core/geometry/snap';
import { add, angleOf, dist, fromAngle, sub } from '../core/geometry/vec';
import { offsetPolyline } from '../core/geometry/offset';
import { parseLength, parseNumber } from '../core/units/parse';
import { formatAngle, formatLength } from '../core/units/format';
import { cmdAddWallChain, wallPropsFromPreset } from '../state/commands';
import { useUi } from '../state/uiStore';
import { t } from '../i18n';
import { ctx } from './ctx';
import type { PointerInfo, Tool } from './types';
import { OvLine, OvPoly, SnapMarker, TempDim, TypedInput } from '../render/overlay';

const TYPE_CHARS = /^[0-9.+\-*/()xmc ]$/i;

/** Wall tool: click to chain, type a length (Enter), Tab → angle, A cycles location line, Esc/dblclick finishes. */
export class WallTool implements Tool {
  id = 'wall' as const;
  cursor = 'crosshair';
  points: Vec2[] = [];
  cursorSnap: SnapResult | null = null;
  typed = '';
  typedAngle = '';
  field: 'length' | 'angle' = 'length';

  deactivate() {
    this.finish(false);
  }
  busy() {
    return this.points.length > 0;
  }

  private thickness() {
    return useUi.getState().toolOptions.wallThickness;
  }

  private target(raw: Vec2, e?: { ctrl: boolean }): Vec2 {
    const last = this.points[this.points.length - 1];
    const snap = ctx.snap(raw, { from: last, disabled: e?.ctrl, points: this.points.slice(0, 1) });
    this.cursorSnap = snap;
    let p = snap.p;
    if (last && (this.typed || this.typedAngle)) {
      const lenR = this.typed ? parseLength(this.typed, ctx.doc().settings.displayUnit) : null;
      const angR = this.typedAngle ? parseNumber(this.typedAngle) : null;
      const ang = angR && angR.ok ? angR.mm : angleOf(sub(p, last));
      const L = lenR && lenR.ok ? lenR.mm : dist(p, last);
      p = add(last, fromAngle(ang, L));
      p = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    return p;
  }

  current: Vec2 | null = null;

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = this.target(e.p, e);
    this.place(p, e.detail >= 2);
  }

  private place(p: Vec2, dbl = false) {
    if (this.points.length >= 2 && dist(p, this.points[0]) < ctx.px(6)) {
      this.finish(true);
      return;
    }
    const last = this.points[this.points.length - 1];
    if (!last || dist(last, p) >= 1) this.points.push(p);
    this.typed = '';
    this.typedAngle = '';
    this.field = 'length';
    if (dbl) this.finish(false);
    ctx.tick();
  }

  move(e: PointerInfo) {
    this.current = this.target(e.p, e);
    ctx.tick();
  }

  dblclick() {
    this.finish(false);
  }

  key(e: KeyboardEvent): boolean {
    const ui = useUi.getState();
    if (e.key === 'Escape') {
      if (!this.points.length) return false;
      if (this.typed || this.typedAngle) {
        this.typed = '';
        this.typedAngle = '';
      } else this.finish(false);
      ctx.tick();
      return true;
    }
    if ((e.key === 'a' || e.key === 'A') && !this.typed && !e.ctrlKey) {
      const order = ['center', 'left', 'right'] as const;
      const cur = ui.toolOptions.locationLine;
      ui.setToolOptions({ locationLine: order[(order.indexOf(cur) + 1) % 3] });
      ui.toast(t('wall.locationLine') + ': ' + t(`wall.loc.${useUi.getState().toolOptions.locationLine}`));
      return true;
    }
    if (!this.points.length) return false;
    if (e.key === 'Tab') {
      this.field = this.field === 'length' ? 'angle' : 'length';
      ctx.tick();
      return true;
    }
    if (e.key === 'Enter') {
      if (this.current && (this.typed || this.typedAngle)) {
        const p = this.current;
        this.place(p);
        return true;
      }
      this.finish(false);
      return true;
    }
    if (e.key === 'Backspace') {
      if (this.field === 'length') this.typed = this.typed.slice(0, -1);
      else this.typedAngle = this.typedAngle.slice(0, -1);
      this.refreshCurrent();
      return true;
    }
    if (e.key.length === 1 && TYPE_CHARS.test(e.key) && !e.ctrlKey && !e.metaKey) {
      if (this.field === 'length') this.typed += e.key;
      else this.typedAngle += e.key;
      this.refreshCurrent();
      return true;
    }
    return false;
  }

  private refreshCurrent() {
    const ui = useUi.getState();
    if (ui.cursor) this.current = this.target(ui.cursor);
    ctx.tick();
  }

  finish(closed: boolean) {
    const pts = this.points;
    this.points = [];
    this.typed = '';
    this.typedAngle = '';
    this.field = 'length';
    if (pts.length < 2) {
      ctx.tick();
      return;
    }
    const opts = useUi.getState().toolOptions;
    const th = opts.wallThickness;
    const off = opts.locationLine === 'center' ? 0 : opts.locationLine === 'left' ? -th / 2 : th / 2;
    const centre = offsetPolyline(pts, off, closed).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    const props = wallPropsFromPreset(ctx.doc(), opts.wallPresetId, th);
    props.kind = opts.wallKind;
    cmdAddWallChain(centre, closed, props);
    ctx.tick();
  }

  overlay() {
    const doc = ctx.doc();
    const unit = doc.settings.displayUnit;
    const th = this.thickness();
    const opts = useUi.getState().toolOptions;
    const pts = this.current ? [...this.points, this.current] : this.points;
    const off = opts.locationLine === 'center' ? 0 : opts.locationLine === 'left' ? -th / 2 : th / 2;
    const centre = pts.length >= 2 ? offsetPolyline(pts, off, false) : [];
    const last = this.points[this.points.length - 1];
    const lenR = this.typed ? parseLength(this.typed, unit) : null;
    return (
      <g pointerEvents="none">
        {centre.length >= 2 &&
          centre.slice(0, -1).map((a, i) => {
            const b = centre[i + 1];
            const d = sub(b, a);
            const L = Math.hypot(d.x, d.y) || 1;
            const n = { x: (-d.y / L) * (th / 2), y: (d.x / L) * (th / 2) };
            return (
              <OvPoly
                key={i}
                pts={[add(a, n), add(b, n), sub(b, n), sub(a, n)]}
                color="var(--accent)"
                fill="var(--accent)"
                fillOpacity={0.18}
                w={1.2}
              />
            );
          })}
        {pts.length >= 2 && pts.slice(0, -1).map((a, i) => <OvLine key={'r' + i} a={a} b={pts[i + 1]} color="var(--accent)" w={1} dash="5 3" />)}
        {last && this.current && dist(last, this.current) > 1 && (
          <TempDim a={last} b={this.current} text={formatLength(dist(last, this.current), unit, undefined, true)} offsetPx={-22} />
        )}
        {last && this.current && (
          <TypedInput
            p={this.current}
            label={this.field === 'length' ? t('wall.typeLength') : t('wall.typeAngle')}
            value={this.field === 'length' ? this.typed : this.typedAngle}
            parsed={
              this.field === 'length'
                ? lenR && lenR.ok
                  ? formatLength(lenR.mm, unit, undefined, true)
                  : formatAngle(angleOf(sub(this.current, last)))
                : this.typedAngle
                  ? (() => {
                      const r = parseNumber(this.typedAngle);
                      return r.ok ? formatAngle(r.mm) : '?';
                    })()
                  : formatAngle(angleOf(sub(this.current, last)))
            }
            error={!!(lenR && !lenR.ok)}
          />
        )}
        <SnapMarker snap={this.cursorSnap} />
      </g>
    );
  }
}
