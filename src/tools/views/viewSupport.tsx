import type { Id, Vec2, ViewDef } from '../../core/model/types';
import type { PointerInfo, Tool } from '../types';
import { registerTool, switchTool } from '../ToolManager';
import { ctx } from '../ctx';
import { apply } from '../../state/docStore';
import { useDoc } from '../../state/docStore';
import { useUi, type ViewTab } from '../../state/uiStore';
import { activeLevel } from '../../state/commands';
import { t } from '../../i18n';
import { OvLine, OvPoly, TempDim } from '../../render/overlay';
import { registerPlanLayer } from '../../core/projection/plan';
import { exteriorElevationViews, frontAngleForItem, interiorElevationViews, isoView, markerAt, nextSectionTag, ortho3View, sectionView, viewMarkers } from '../../core/projection/views';
import { roomAt } from '../../core/geometry/rooms';
import { formatLength } from '../../core/units/format';
import { add, dist, mul, norm, perp, sub } from '../../core/geometry/vec';
import { registerCommand } from '../../ui/editor/commandRegistry';
import { viewTr } from '../../ui/viewTr';

// markers on the plan
registerPlanLayer(95, (p, level, o) => (o.noAnnotations ? [] : viewMarkers(p, level, o.scale).prims));

export function tabForView(v: ViewDef): ViewTab {
  switch (v.kind) {
    case 'elevation':
      return 'elevations';
    case 'section':
      return 'sections';
    case 'ortho3':
    case 'iso':
      return 'ortho3';
    case 'rcp':
      return 'rcp';
    default:
      return 'plan';
  }
}

export function openView(id: Id): void {
  const v = useDoc.getState().doc?.views.find((x) => x.id === id);
  if (!v) return;
  useUi.getState().set({ viewTab: tabForView(v), activeViewId: id, selection: [] });
}

/** Double-click on a section / elevation marker opens that view. Returns true if a marker was hit. */
export function openMarkerAt(p: Vec2): boolean {
  const doc = useDoc.getState().doc;
  if (!doc) return false;
  const id = markerAt(doc, ctx.level(), doc.settings.planScale, p);
  if (id) openView(id);
  return !!id;
}

class SectionTool implements Tool {
  id = 'section' as const;
  cursor = 'crosshair';
  a: Vec2 | null = null;
  b: Vec2 | null = null;
  flip = false;
  deactivate() {
    this.a = this.b = null;
  }
  busy() {
    return !!this.a;
  }
  move(e: PointerInfo) {
    const p = ctx.snap(e.p, { from: this.a ?? undefined, disabled: e.ctrl }).p;
    if (this.a) this.b = p;
    ctx.tick();
  }
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const p = ctx.snap(e.p, { from: this.a ?? undefined, disabled: e.ctrl }).p;
    if (!this.a) {
      this.a = p;
      this.b = p;
      ctx.tick();
      return;
    }
    if (dist(this.a, p) < 200) return;
    const doc = ctx.doc();
    const v = sectionView(ctx.level(), this.a, p, nextSectionTag(doc), viewTr, this.flip !== e.shift ? 'right' : 'left');
    apply('add section', (d) => void d.views.push(v));
    useUi.getState().toast(t('view.sectionCreated', { tag: v.tag ?? '' }), 'success');
    this.a = this.b = null;
    switchTool('select');
  }
  key(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.a) {
      this.a = this.b = null;
      ctx.tick();
      return true;
    }
    if ((e.key === 'x' || e.key === 'X') && this.a) {
      this.flip = !this.flip;
      ctx.tick();
      return true;
    }
    return false;
  }
  overlay() {
    if (!this.a || !this.b || dist(this.a, this.b) < 1) return null;
    const u = norm(sub(this.b, this.a));
    const look = this.flip ? mul(perp(u), -1) : perp(u);
    const m = add(this.a, mul(sub(this.b, this.a), 0.5));
    const z = useUi.getState().camera.zoom;
    const L = 30 / z;
    const tip = add(m, mul(look, L * 1.6));
    return (
      <g pointerEvents="none">
        <OvLine a={this.a} b={this.b} color="var(--accent)" w={2} dash="10 4 2 4" />
        <OvPoly pts={[add(m, mul(u, L / 2)), tip, add(m, mul(u, -L / 2))]} color="var(--accent)" fill="var(--accent)" />
        <TempDim a={this.a} b={this.b} color="var(--accent)" text={formatLength(dist(this.a, this.b), ctx.doc().settings.displayUnit, undefined, true)} />
      </g>
    );
  }
}

/** Click inside a room: interior elevations A–D; click outside: exterior elevations. */
class ElevationTool implements Tool {
  id = 'elevation' as const;
  cursor = 'crosshair';
  down(e: PointerInfo) {
    if (e.button !== 0) return;
    const r = roomAt(ctx.level(), e.p);
    if (r) createInteriorElevations(r.room.id);
    else createExteriorElevations();
    switchTool('select');
  }
}

registerTool(new SectionTool());
registerTool(new ElevationTool());

export function createInteriorElevations(roomId: Id): void {
  const doc = useDoc.getState().doc!;
  const existing = doc.views.find((v) => v.kind === 'elevation' && v.roomId === roomId);
  if (existing) {
    openView(existing.id);
    return;
  }
  const level = activeLevel(doc);
  const vs = interiorElevationViews(level, roomId, viewTr);
  if (!vs.length) return;
  apply('add elevations', (d) => void d.views.push(...vs));
  useUi.getState().toast(t('view.elevationsCreated'), 'success');
  openView(vs[0].id);
}

export function createExteriorElevations(): void {
  const doc = useDoc.getState().doc!;
  const existing = doc.views.find((v) => v.kind === 'elevation' && !v.interior);
  if (existing) {
    openView(existing.id);
    return;
  }
  const vs = exteriorElevationViews(activeLevel(doc), viewTr);
  if (!vs.length) return;
  apply('add elevations', (d) => void d.views.push(...vs));
  openView(vs[0].id);
}

export function createOrtho3OfSelection(): void {
  const doc = useDoc.getState().doc!;
  const sel = useUi.getState().selection;
  const items = activeLevel(doc).items.filter((i) => sel.includes(i.id));
  if (!items.length) {
    useUi.getState().toast(t('view.selectItemsFirst'), 'error');
    return;
  }
  const name = items.length === 1 ? `${items[0].tag ?? ''} ${t('view.ortho3Of')}`.trim() : t('view.ortho3Selection');
  const v = ortho3View({ type: 'selection', ids: items.map((i) => i.id) }, frontAngleForItem(items[0].rotation), name);
  apply('add 3-view', (d) => void d.views.push(v));
  openView(v.id);
}

export function createIsoOfLevel(): void {
  const doc = useDoc.getState().doc!;
  const sel = useUi.getState().selection;
  const items = activeLevel(doc).items.filter((i) => sel.includes(i.id));
  const v = items.length ? isoView({ type: 'selection', ids: items.map((i) => i.id) }, t('view.isoSelection')) : isoView({ type: 'level', ids: [activeLevel(doc).id] }, t('view.isoLevel', { level: activeLevel(doc).name }));
  apply('add iso', (d) => void d.views.push(v));
  openView(v.id);
}

const hasItemsSelected = () => {
  const doc = useDoc.getState().doc;
  const sel = useUi.getState().selection;
  return !!doc && activeLevel(doc).items.some((i) => sel.includes(i.id));
};
const selectedRoom = () => {
  const doc = useDoc.getState().doc;
  const sel = useUi.getState().selection;
  return doc ? activeLevel(doc).rooms.find((r) => sel.includes(r.id)) : undefined;
};

registerCommand({ id: 'view.ortho3', label: 'view.cmd.ortho3', keywords: '3 view orthographic', menu: 'arrange', enabled: hasItemsSelected, run: createOrtho3OfSelection });
registerCommand({ id: 'view.iso', label: 'view.cmd.iso', keywords: 'isometric', run: createIsoOfLevel });
registerCommand({ id: 'view.interior', label: 'view.cmd.interior', keywords: 'elevation interior A B C D', menu: 'room', enabled: () => !!selectedRoom(), run: () => createInteriorElevations(selectedRoom()!.id) });
registerCommand({ id: 'view.exterior', label: 'view.cmd.exterior', keywords: 'elevation exterior facade', run: createExteriorElevations });
registerCommand({ id: 'view.section', label: 'view.cmd.section', shortcut: 'S', keywords: 'section cut', run: () => switchTool('section') });
