import type { MepKind, MepPoint, Vec2 } from '../../core/model/types';
import type { PointerInfo, Tool } from '../types';
import { ctx } from '../ctx';
import { useUi } from '../../state/uiStore';
import { apply, useDoc } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import { createMep } from '../../core/model/mepFactory';
import { bulgeArc, bulgeThrough, isWallKind, mepSymbol, newWire, wireMid } from '../../core/mep/symbols';
import { renderPrimsSvg, SCREEN_COLORS } from '../../core/io/svgRender';
import { OvLine, OvHandle } from '../../render/overlay';
import { switchTool } from '../ToolManager';
import { newId } from '../../core/model/ids';
import { dist } from '../../core/geometry/vec';
import { placeMep } from './mepSnap';
import { t } from '../../i18n';

/**
 * Places MEP points (toolOptions.mepKind). Wall kinds snap to the nearest wall face and face into the
 * room; Ctrl places freely. In wiring mode: click a switch, then a light, to draw an arc; drag an arc's
 * middle handle to bend it, double-click it to delete.
 */
export class MepTool implements Tool {
  id = 'mep' as const;
  cursor = 'crosshair';
  ghost: MepPoint | null = null;
  wireFrom: string | null = null;
  bending: { wireId: string } | null = null;

  activate() {
    this.ghost = null;
    this.wireFrom = null;
  }
  deactivate() {
    this.ghost = null;
    this.wireFrom = null;
    if (this.bending) useDoc.getState().commit();
    this.bending = null;
  }
  busy() {
    return !!this.wireFrom || !!this.bending;
  }
  private wiring() {
    return useUi.getState().toolOptions.mepWiring;
  }
  private kind(): MepKind {
    return useUi.getState().toolOptions.mepKind as MepKind;
  }

  /** visible centre of the symbol: wall symbols stand in front of their wall anchor */
  private symbolCentre(m: MepPoint): Vec2 {
    if (!isWallKind(m.kind)) return m;
    const u = 1.6 * (useDoc.getState().doc?.settings.planScale ?? 50);
    const a = ((m.rotation + 90) * Math.PI) / 180;
    return { x: m.x + Math.cos(a) * u, y: m.y + Math.sin(a) * u };
  }
  private pointAt(p: Vec2): MepPoint | undefined {
    const tol = ctx.px(16);
    return ctx
      .level()
      .mep.map((m) => ({ m, d: Math.min(dist(m, p), dist(this.symbolCentre(m), p)) }))
      .filter((x) => x.d <= tol)
      .sort((a, b) => a.d - b.d)[0]?.m;
  }
  private wireHandleAt(p: Vec2) {
    const lvl = ctx.level();
    const pts = new Map(lvl.mep.map((m) => [m.id, m]));
    for (const w of lvl.wires) {
      const a = pts.get(w.from),
        b = pts.get(w.to);
      if (a && b && dist(wireMid(a, b, w.bulge), p) <= ctx.px(10)) return w;
    }
    return undefined;
  }

  move(e: PointerInfo) {
    useUi.getState().set({ cursor: e.p });
    if (this.bending) {
      const lvl = ctx.level();
      const w = lvl.wires.find((x) => x.id === this.bending!.wireId);
      const a = lvl.mep.find((m) => m.id === w?.from),
        b = lvl.mep.find((m) => m.id === w?.to);
      if (w && a && b) {
        const bulge = Math.round(bulgeThrough(a, b, e.p) * 100) / 100;
        apply('bend wire', (d) => {
          const ww = activeLevel(d).wires.find((x) => x.id === w.id);
          if (ww) ww.bulge = bulge;
        });
      }
      return;
    }
    if (this.wiring()) {
      ctx.tick();
      return;
    }
    const kind = this.kind();
    const pl = placeMep(ctx.level(), kind, isWallKind(kind) ? e.p : ctx.snap(e.p, { disabled: e.ctrl }).p, 400, e.ctrl);
    this.ghost = pl ? { ...createMep(kind, pl), rotation: pl.rotation, wallMount: pl.wallMount } : null;
    ctx.tick();
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    if (this.wiring()) {
      const h = this.wireHandleAt(e.p);
      if (h && !this.wireFrom) {
        useDoc.getState().begin('bend wire');
        this.bending = { wireId: h.id };
        return;
      }
      const pt = this.pointAt(e.p);
      if (!pt) {
        this.wireFrom = null;
        ctx.tick();
        return;
      }
      if (!this.wireFrom) {
        this.wireFrom = pt.id;
      } else if (pt.id !== this.wireFrom) {
        const from = this.wireFrom;
        const exists = ctx.level().wires.some((w) => (w.from === from && w.to === pt.id) || (w.to === from && w.from === pt.id));
        if (!exists) apply('add wire', (d) => void activeLevel(d).wires.push(newWire(newId('wire'), from, pt.id)));
        // keep chaining from the last point (switch → light → light …)
        this.wireFrom = e.shift ? from : pt.id;
      }
      ctx.tick();
      return;
    }
    this.move(e);
    const g = this.ghost;
    if (!g) {
      useUi.getState().toast(t('mep.needWall'), 'info');
      return;
    }
    apply(`add ${g.kind}`, (d) => void activeLevel(d).mep.push({ ...g, params: { ...g.params } }));
    useUi.getState().select([g.id]);
    this.ghost = null;
    if (!e.shift) switchTool('select');
  }

  up() {
    if (this.bending) {
      useDoc.getState().commit();
      this.bending = null;
    }
  }

  dblclick(e: PointerInfo) {
    if (!this.wiring()) return;
    const h = this.wireHandleAt(e.p);
    if (h) apply('delete wire', (d) => void (activeLevel(d).wires = activeLevel(d).wires.filter((w) => w.id !== h.id)));
  }

  key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.wireFrom) {
        this.wireFrom = null;
        ctx.tick();
      } else switchTool('select');
      return true;
    }
    if (e.key === 'w' || e.key === 'W') {
      useUi.getState().setToolOptions({ mepWiring: !this.wiring() });
      this.wireFrom = null;
      return true;
    }
    return false;
  }

  overlay() {
    const lvl = ctx.level();
    const cam = useUi.getState().camera;
    if (this.wiring()) {
      const pts = new Map(lvl.mep.map((m) => [m.id, m]));
      const from = this.wireFrom ? pts.get(this.wireFrom) : undefined;
      const c = useUi.getState().cursor;
      return (
        <g pointerEvents="none">
          {lvl.wires.map((w) => {
            const a = pts.get(w.from),
              b = pts.get(w.to);
            if (!a || !b) return null;
            const arc = bulgeArc(a, b, w.bulge).map((p) => ctx.S(p));
            return (
              <g key={w.id}>
                <polyline points={arc.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
                <OvHandle p={ctx.S(wireMid(a, b, w.bulge))} shape="circle" size={7} />
              </g>
            );
          })}
          {lvl.mep.map((m) => (
            <circle key={m.id} cx={ctx.S(this.symbolCentre(m)).x} cy={ctx.S(this.symbolCentre(m)).y} r={9} fill="none" stroke={m.id === this.wireFrom ? 'var(--selection)' : 'var(--accent)'} strokeWidth={m.id === this.wireFrom ? 2.5 : 1} />
          ))}
          {from && c && <OvLine a={ctx.S(this.symbolCentre(from))} b={ctx.S(c)} color="var(--selection)" dash="5 4" />}
        </g>
      );
    }
    const g = this.ghost;
    if (!g) return null;
    const scale = useDoc.getState().doc?.settings.planScale ?? 50;
    const svg = renderPrimsSvg(mepSymbol(g, scale), {
      lwToUnits: (lw) => Math.max(1, lw * 2.4),
      dashUnit: 3 / cam.zoom,
      hatchUnit: scale,
      textUnit: scale,
      nonScaling: true,
      colors: { ...SCREEN_COLORS, ink: '#2f80ed' },
      idPrefix: 'ghost',
      fontFamily: 'Sarabun, sans-serif',
      yUp: true,
    });
    return <g pointerEvents="none" opacity={0.8} transform={`matrix(${cam.zoom} 0 0 ${-cam.zoom} ${cam.panX} ${cam.panY})`} dangerouslySetInnerHTML={{ __html: svg.body }} />;
  }

  hint() {
    return t(this.wiring() ? 'mep.wireHint' : 'mep.hint');
  }
}
