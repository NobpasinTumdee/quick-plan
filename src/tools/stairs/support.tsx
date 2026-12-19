import type { Id, Stair, Vec2 } from '../../core/model/types';
import type { PointerInfo, Tool } from '../types';
import { registerTool, switchTool } from '../ToolManager';
import { registerPickables } from '../hitTest';
import { registerMover } from '../../state/movers';
import { registerPlanLayer } from '../../core/projection/plan';
import { registerSceneContributor, extrudeRings, solidOf, type SceneSolid } from '../../core/scene/buildScene';
import { createStair, stairGeometry, stairPlanPrims } from '../../core/model/stairs';
import { layerCodeOf } from '../../state/selectors';
import { ctx } from '../ctx';
import { useUi } from '../../state/uiStore';
import { apply, useDoc } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import { useT, t as tt } from '../../i18n';
import { registerToolOptions } from '../../ui/editor/ToolOptions';
import { registerInspector, common } from '../../ui/editor/inspectorRegistry';
import { Section } from '../../ui/editor/Section';
import { NumberField } from '../../ui/controls/NumberField';
import { Row, SelectField } from '../../ui/controls/Fields';
import { useEdit } from '../../ui/editor/useEdit';
import { OvPoly, OvLine } from '../../render/overlay';
import { bbox, pointInPolygon, rectPoly } from '../../core/geometry/polygon';
import { formatLength } from '../../core/units/format';

// ---------------- drawing ----------------
registerPlanLayer(65, (project, level, opts) => level.stairs.flatMap((s) => stairPlanPrims(s, level.cutPlaneHeight, opts.scale, tt('stair.up'), layerCodeOf(project, s.layerId))));

registerSceneContributor((project, level, sc) => {
  const out: SceneSolid[] = [];
  for (const s of level.stairs) {
    const g = stairGeometry(s);
    const m = sc.mat(s.materialId);
    const map = (a: number, b: number, t: number) => ({ x: a, y: b, z: sc.z0 + t });
    // each step is a block from the floor to its tread (a solid flight), landings are 150 mm slabs
    for (const st of g.steps) out.push(solidOf({ id: s.id, part: `step${st.index}`, category: 'stair', layer: sc.layerCode(s.layerId), levelId: level.id, materialId: m.id, faces: extrudeRings([st.poly], Math.max(0, st.z - 2 * g.riser - 150), st.z, map) }, m));
    for (const [i, l] of g.landings.entries()) out.push(solidOf({ id: s.id, part: `landing${i}`, category: 'stair', layer: sc.layerCode(s.layerId), levelId: level.id, materialId: m.id, faces: extrudeRings([l.poly], Math.max(0, l.z - 150), l.z, map) }, m));
  }
  void project;
  return out;
});

// ---------------- picking / moving ----------------
registerPickables((project, level) =>
  level.stairs.map((s) => {
    const g = stairGeometry(s);
    const b = bbox(g.outline.flat());
    return {
      id: s.id,
      z: 15,
      outline: rectPoly(b.minX, b.minY, b.maxX, b.maxY),
      hit: (p: Vec2) => g.outline.some((r) => pointInPolygon(p, r)),
      layerCode: layerCodeOf(project, s.layerId),
    };
  }),
);
registerMover('stair', (level, base, id, delta) => {
  const b = base.stairs.find((s) => s.id === id);
  const s = level.stairs.find((x) => x.id === id);
  if (!b || !s) return;
  s.origin = { x: Math.round(b.origin.x + delta.x), y: Math.round(b.origin.y + delta.y) };
});

// ---------------- tool ----------------
/** Click the foot of the first flight, then click in the walking direction. */
class StairTool implements Tool {
  id = 'stair' as const;
  cursor = 'crosshair';
  start: Vec2 | null = null;
  ghost: Stair | null = null;
  activate() {
    this.start = null;
    this.ghost = null;
  }
  deactivate() {
    this.activate();
  }
  busy() {
    return !!this.start;
  }
  private make(p: Vec2, free: boolean): Stair | null {
    if (!this.start) return null;
    let ang = (Math.atan2(p.y - this.start.y, p.x - this.start.x) * 180) / Math.PI;
    if (!free) ang = Math.round(ang / 15) * 15;
    const o = useUi.getState().toolOptions;
    return createStair(o.stairKind, this.start, ((ang % 360) + 360) % 360, ctx.level().height, 900);
  }
  move(e: PointerInfo) {
    useUi.getState().set({ cursor: e.p });
    if (this.start) this.ghost = this.make(ctx.snap(e.p, { from: this.start, disabled: e.ctrl }).p, e.ctrl);
    ctx.tick();
  }
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = ctx.snap(e.p, { from: this.start ?? undefined, disabled: e.ctrl }).p;
    if (!this.start) {
      this.start = p;
      return;
    }
    const s = this.make(p, e.ctrl);
    if (!s) return;
    apply('add stair', (d) => void activeLevel(d).stairs.push(s));
    useUi.getState().select([s.id]);
    this.activate();
    switchTool('select');
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      if (this.start) this.activate();
      else switchTool('select');
      ctx.tick();
      return true;
    }
    return false;
  }
  overlay() {
    const g = this.ghost;
    const c = useUi.getState().cursor;
    if (!this.start) return null;
    if (!g) return c ? <OvLine a={ctx.S(this.start)} b={ctx.S(c)} dash="4 3" /> : null;
    const geo = stairGeometry(g);
    return (
      <g pointerEvents="none">
        {geo.outline.map((r, i) => (
          <OvPoly key={i} pts={r.map((p) => ctx.S(p))} color="var(--accent)" w={1} fill="var(--accent)" fillOpacity={0.08} />
        ))}
        <OvPoly pts={geo.path.map((p) => ctx.S(p))} closed={false} color="var(--accent)" w={1.5} />
      </g>
    );
  }
  hint() {
    return tt('stair.hint');
  }
}
registerTool(new StairTool());

function StairOptions() {
  const t = useT();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  return (
    <>
      <select className="select" value={o.stairKind} onChange={(e) => set({ stairKind: e.target.value as Stair['kind'] })} aria-label={t('stair.kind')}>
        {(['straight', 'L', 'U'] as const).map((k) => (
          <option key={k} value={k}>
            {t(`stair.kind.${k}`)}
          </option>
        ))}
      </select>
      <span className="muted">{t('stair.hint')}</span>
    </>
  );
}
registerToolOptions('stair', StairOptions);

// ---------------- inspector ----------------
function StairInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const list = lvl.stairs.filter((s) => ids.includes(s.id));
  const edit = useEdit();
  if (!list.length) return null;
  const s = list[0];
  const unit = doc.settings.displayUnit;
  const set = (label: string, fn: (s: Stair) => void) => edit.level(label, (l) => l.stairs.forEach((x) => ids.includes(x.id) && fn(x)));
  const riser = s.rise / s.riserCount;
  const blondel = 2 * riser + s.tread;
  return (
    <Section title={`${t('entity.stair')}${list.length > 1 ? ` (${list.length})` : ''}`}>
      <SelectField label={t('stair.kind')} value={s.kind} options={(['straight', 'L', 'U'] as const).map((k) => ({ value: k, label: t(`stair.kind.${k}`) }))} onChange={(v) => set('stair kind', (x) => void (x.kind = v))} />
      <Row>
        <NumberField label={t('stair.width')} unit={unit} value={common(list, (x) => x.width)} min={500} onChange={(v) => set('stair width', (x) => void (x.width = Math.round(v)))} />
        <NumberField label={t('stair.rise')} unit={unit} value={common(list, (x) => x.rise)} min={300} onChange={(v) => set('stair rise', (x) => void (x.rise = Math.round(v)))} />
      </Row>
      <Row>
        <NumberField label={t('stair.risers')} kind="number" value={common(list, (x) => x.riserCount)} min={2} max={40} onChange={(v) => set('stair risers', (x) => void (x.riserCount = Math.max(2, Math.round(v))))} />
        <NumberField label={t('stair.tread')} unit={unit} value={common(list, (x) => x.tread)} min={150} onChange={(v) => set('stair tread', (x) => void (x.tread = Math.round(v)))} />
      </Row>
      {s.kind !== 'straight' && (
        <Row>
          <NumberField label={t('stair.firstFlight')} kind="number" value={s.firstFlight} min={1} max={s.riserCount - 1} onChange={(v) => set('stair flight', (x) => void (x.firstFlight = Math.round(v)))} />
          <SelectField label={t('stair.turn')} value={s.turn} options={[{ value: 'left', label: t('stair.turn.left') }, { value: 'right', label: t('stair.turn.right') }]} onChange={(v) => set('stair turn', (x) => void (x.turn = v))} />
        </Row>
      )}
      <NumberField label={t('item.rotation')} kind="angle" value={common(list, (x) => x.rotation)} onChange={(v) => set('stair rot', (x) => void (x.rotation = v))} />
      <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>
        {t('stair.summary', { riser: formatLength(riser, 'mm'), going: formatLength(s.tread, 'mm'), blondel: Math.round(blondel) })}
      </p>
    </Section>
  );
}
registerInspector('stair', StairInspector);
