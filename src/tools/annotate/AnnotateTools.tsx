import type { AnchorRef, Annotation, Vec2 } from '../../core/model/types';
import type { PointerInfo, Tool } from '../types';
import { ctx } from '../ctx';
import { useUi } from '../../state/uiStore';
import { apply } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import { findAnchor } from '../../core/annotation/anchors';
import { annotationPrims } from '../../core/projection/planAnnotations';
import { dimAxis } from '../../core/projection/dimensions';
import { renderPrimsSvg, SCREEN_COLORS } from '../../core/io/svgRender';
import { newId } from '../../core/model/ids';
import { add, angleOf, dist, dot, perp, sub } from '../../core/geometry/vec';
import { roomAt } from '../../core/geometry/rooms';
import { formatAngle, formatLength } from '../../core/units/format';
import { OvHandle, OvLine, TempDim } from '../../render/overlay';
import { switchTool } from '../ToolManager';
import { t } from '../../i18n';
import { dimFormat } from './format';

interface Pick {
  ref: AnchorRef;
  p: Vec2;
}

/** Draw a proposed annotation through the real renderer, in screen space. */
function Preview({ a }: { a: Annotation }) {
  const doc = ctx.doc();
  const scale = doc.settings.planScale;
  const prims = annotationPrims(ctx.level(), a, { style: doc.settings.dimStyle, scale, format: dimFormat(doc), northAngle: doc.settings.northAngle });
  const cam = ctx.cam();
  const svg = renderPrimsSvg(prims, {
    lwToUnits: () => 1.2 / cam.zoom,
    dashUnit: 3 / cam.zoom,
    hatchUnit: scale,
    textUnit: scale,
    nonScaling: false,
    colors: { ...SCREEN_COLORS, ink: 'var(--accent)', warn: 'var(--accent)' },
    idPrefix: 'pv',
    fontFamily: 'Sarabun, sans-serif',
    yUp: true,
  });
  return <g pointerEvents="none" transform={`matrix(${cam.zoom} 0 0 ${-cam.zoom} ${cam.panX} ${cam.panY})`} dangerouslySetInnerHTML={{ __html: svg.body }} />;
}

function nextGridLabel(vertical: boolean): string {
  const used = new Set(
    ctx
      .level()
      .annotations.filter((a) => a.kind === 'grid-line')
      .map((a) => (a as { label: string }).label),
  );
  if (vertical) {
    for (let i = 1; i < 100; i++) if (!used.has(String(i))) return String(i);
  }
  for (let i = 0; i < 26; i++) {
    const L = String.fromCharCode(65 + i);
    if (!used.has(L)) return L;
  }
  return '?';
}

export class DimensionTool implements Tool {
  id = 'dimension' as const;
  cursor = 'crosshair';
  picks: Pick[] = [];
  hover: Pick | null = null;
  phase: 'pick' | 'offset' = 'pick';
  cursorP: Vec2 = { x: 0, y: 0 };

  mode() {
    return useUi.getState().toolOptions.dimMode;
  }
  activate() {
    this.reset();
  }
  deactivate() {
    this.reset();
  }
  reset() {
    this.picks = [];
    this.phase = 'pick';
    this.hover = null;
  }
  busy() {
    return this.picks.length > 0;
  }

  private anchorAt(p: Vec2, ctrl: boolean): Pick {
    if (ctrl) return { ref: { t: 'free', p: { x: Math.round(p.x), y: Math.round(p.y) } }, p };
    const a = findAnchor(ctx.level(), p, ctx.px(10));
    if (a.ref.t !== 'free') return a;
    const s = ctx.snap(p);
    return { ref: { t: 'free', p: s.p }, p: s.p };
  }

  /** Annotation that would be created now. */
  proposal(): Annotation | null {
    const m = this.mode();
    const c = this.cursorP;
    const pk = this.picks;
    if (m === 'aligned' || m === 'horizontal' || m === 'vertical') {
      if (pk.length < 1) return null;
      const b = pk[1] ?? this.hover ?? { ref: { t: 'free', p: c } as AnchorRef, p: c };
      let dir = m;
      if (m === 'horizontal' || m === 'vertical') dir = m;
      const u = dimAxis(pk[0].p, b.p, dir);
      const offset = this.phase === 'offset' ? dot(sub(c, pk[0].p), perp(u)) : 0;
      return { id: 'preview', kind: 'dim-linear', a: pk[0].ref, b: b.ref, dir, offset: Math.round(offset) };
    }
    if (m === 'chain') {
      const all = this.phase === 'offset' ? pk : [...pk, this.hover ?? { ref: { t: 'free', p: c } as AnchorRef, p: c }];
      if (all.length < 2) return null;
      const span = sub(all[all.length - 1].p, all[0].p);
      const dir = Math.abs(span.x) >= Math.abs(span.y) ? 'horizontal' : 'vertical';
      const u = dimAxis(all[0].p, all[all.length - 1].p, dir);
      const offset = this.phase === 'offset' ? dot(sub(c, all[0].p), perp(u)) : 0;
      return { id: 'preview', kind: 'dim-chain', anchors: all.map((x) => x.ref), dir, offset: Math.round(offset) };
    }
    if (m === 'angular') {
      if (pk.length < 2) return null;
      const b = pk[2] ?? this.hover ?? { ref: { t: 'free', p: c } as AnchorRef, p: c };
      const radius = this.phase === 'offset' ? dist(c, pk[0].p) : Math.min(dist(pk[1].p, pk[0].p), dist(b.p, pk[0].p)) * 0.5;
      return { id: 'preview', kind: 'dim-angular', center: pk[0].ref, a: pk[1].ref, b: b.ref, radius: Math.round(radius) };
    }
    if (m === 'radius') {
      if (pk.length < 1) return null;
      return { id: 'preview', kind: 'dim-radius', center: pk[0].p, r: Math.round(dist(c, pk[0].p)), angle: angleOf(sub(c, pk[0].p)) };
    }
    if (m === 'grid') {
      if (pk.length < 1) return null;
      const vertical = Math.abs(c.x - pk[0].p.x) < Math.abs(c.y - pk[0].p.y);
      return { id: 'preview', kind: 'grid-line', label: nextGridLabel(vertical), a: pk[0].p, b: c };
    }
    if (m === 'level') {
      const lvl = ctx.level();
      const room = roomAt(lvl, c);
      return { id: 'preview', kind: 'level-mark', p: c, value: lvl.elevation + (room?.room.floorOffset ?? 0) };
    }
    return null;
  }

  commit() {
    const a = this.proposal();
    if (!a) return;
    const real = { ...a, id: newId('ann') } as Annotation;
    apply(`add ${real.kind}`, (d) => void activeLevel(d).annotations.push(real));
    this.reset();
    ctx.tick();
  }

  move(e: PointerInfo) {
    const m = this.mode();
    let p = e.p;
    if (m === 'grid' && this.picks.length === 1) {
      // keep grid lines orthogonal
      const d = sub(p, this.picks[0].p);
      p = Math.abs(d.x) > Math.abs(d.y) ? { x: p.x, y: this.picks[0].p.y } : { x: this.picks[0].p.x, y: p.y };
    }
    this.cursorP = p;
    this.hover = this.phase === 'pick' && m !== 'radius' && m !== 'level' && m !== 'grid' ? this.anchorAt(e.p, e.ctrl) : null;
    if (m === 'grid' || m === 'level' || m === 'radius') this.cursorP = this.picks.length || m === 'level' ? p : ctx.snap(p).p;
    ctx.tick();
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const m = this.mode();
    if (m === 'level') {
      this.cursorP = ctx.snap(e.p).p;
      this.commit();
      return;
    }
    if (this.phase === 'offset') {
      this.cursorP = e.p;
      this.commit();
      return;
    }
    const pick = m === 'radius' || m === 'grid' ? { ref: { t: 'free', p: this.cursorP } as AnchorRef, p: this.cursorP } : this.anchorAt(e.p, e.ctrl);
    if ((m === 'radius' || m === 'grid') && this.picks.length === 1) {
      this.commit();
      return;
    }
    this.picks.push(pick);
    const need = m === 'chain' ? Infinity : m === 'angular' ? 3 : m === 'radius' || m === 'grid' ? 1 : 2;
    if (this.picks.length >= need) this.phase = 'offset';
    if (m === 'chain' && e.detail >= 2 && this.picks.length >= 2) this.phase = 'offset';
    ctx.tick();
  }

  key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.picks.length) {
        this.reset();
        ctx.tick();
        return true;
      }
      return false;
    }
    if (e.key === 'Enter' && this.mode() === 'chain' && this.picks.length >= 2) {
      if (this.phase === 'pick') this.phase = 'offset';
      else this.commit();
      ctx.tick();
      return true;
    }
    return false;
  }

  overlay() {
    const a = this.proposal();
    return (
      <g pointerEvents="none">
        {a && <Preview a={a} />}
        {this.hover && <OvHandle p={this.hover.p} shape={this.hover.ref.t === 'free' ? 'circle' : 'square'} size={this.hover.ref.t === 'free' ? 5 : 9} active />}
        {this.picks.map((p, i) => (
          <OvHandle key={i} p={p.p} shape="circle" size={6} />
        ))}
      </g>
    );
  }

  hint() {
    return t(`dim.hint.${this.mode()}` as never);
  }
}

export class MeasureTool implements Tool {
  id = 'measure' as const;
  cursor = 'crosshair';
  a: Vec2 | null = null;
  b: Vec2 | null = null;
  done = false;
  deactivate() {
    this.a = this.b = null;
  }
  move(e: PointerInfo) {
    if (this.a && !this.done) this.b = ctx.snap(e.p, { from: this.a, disabled: e.ctrl }).p;
    ctx.tick();
  }
  down(e: PointerInfo) {
    const p = ctx.snap(e.p, { from: this.a ?? undefined, disabled: e.ctrl }).p;
    if (!this.a || this.done) {
      this.a = p;
      this.b = p;
      this.done = false;
    } else {
      this.b = p;
      this.done = true;
    }
    ctx.tick();
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.a) {
      this.a = this.b = null;
      ctx.tick();
      return true;
    }
    return false;
  }
  overlay() {
    if (!this.a || !this.b) return null;
    const unit = ctx.doc().settings.displayUnit;
    const d = sub(this.b, this.a);
    return (
      <g pointerEvents="none">
        <OvLine a={this.a} b={this.b} color="var(--accent)" dash="6 3" />
        <TempDim a={this.a} b={this.b} color="var(--accent)" text={`${formatLength(dist(this.a, this.b), unit, undefined, true)} · ${formatAngle(angleOf(d))} · Δx ${formatLength(Math.abs(d.x), unit)} Δy ${formatLength(Math.abs(d.y), unit)}`} />
      </g>
    );
  }
}

function focusInspectorText() {
  setTimeout(() => {
    const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-inspector] textarea, [data-inspector] input[type="text"]');
    el?.focus();
    el?.select();
  }, 50);
}

export class TextTool implements Tool {
  id = 'text' as const;
  cursor = 'text';
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = ctx.snap(e.p, { disabled: e.ctrl }).p;
    const a: Annotation = { id: newId('ann'), kind: 'text', p, text: t('anno.newText'), size: 2.5, rotation: 0 };
    apply('add text', (d) => void activeLevel(d).annotations.push(a));
    switchTool('select');
    useUi.getState().select([a.id]);
    focusInspectorText();
  }
}

export class LeaderTool implements Tool {
  id = 'leader' as const;
  cursor = 'crosshair';
  pts: Vec2[] = [];
  cur: Vec2 | null = null;
  deactivate() {
    this.pts = [];
  }
  busy() {
    return this.pts.length > 0;
  }
  move(e: PointerInfo) {
    this.cur = ctx.snap(e.p, { from: this.pts[this.pts.length - 1], disabled: e.ctrl }).p;
    ctx.tick();
  }
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = ctx.snap(e.p, { from: this.pts[this.pts.length - 1], disabled: e.ctrl }).p;
    this.pts.push(p);
    if (e.detail >= 2 || this.pts.length >= 3) this.finish();
    ctx.tick();
  }
  finish() {
    const pts = this.pts.filter((p, i, arr) => i === 0 || dist(p, arr[i - 1]) > 1);
    this.pts = [];
    if (pts.length < 2) return;
    const a: Annotation = { id: newId('ann'), kind: 'leader', points: pts, text: t('anno.newText') };
    apply('add leader', (d) => void activeLevel(d).annotations.push(a));
    switchTool('select');
    useUi.getState().select([a.id]);
    focusInspectorText();
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Enter' && this.pts.length >= 2) {
      this.finish();
      return true;
    }
    if (e.key === 'Escape' && this.pts.length) {
      this.pts = [];
      ctx.tick();
      return true;
    }
    return false;
  }
  overlay() {
    if (!this.pts.length) return null;
    const all = this.cur ? [...this.pts, this.cur] : this.pts;
    return (
      <g pointerEvents="none">
        {all.slice(1).map((p, i) => (
          <OvLine key={i} a={all[i]} b={p} color="var(--accent)" />
        ))}
      </g>
    );
  }
}

void add;
