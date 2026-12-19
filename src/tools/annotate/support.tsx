import type { Annotation, Id, Vec2 } from '../../core/model/types';
import { registerTool, switchTool } from '../ToolManager';
import { DimensionTool, LeaderTool, MeasureTool, TextTool } from './AnnotateTools';
import { registerPlanLayer } from '../../core/projection/plan';
import { annotationPoints, annotationPrims, planAnnotationPrims } from '../../core/projection/planAnnotations';
import { dimAxis } from '../../core/projection/dimensions';
import { dimFormat } from './format';
import { registerPickables } from '../hitTest';
import { primsBounds } from '../../core/projection/prim';
import { pointInPolygon, rectPoly } from '../../core/geometry/polygon';
import { registerMover } from '../../state/movers';
import { dot, perp } from '../../core/geometry/vec';
import { apply } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import { useUi } from '../../state/uiStore';
import { autoDimensions } from '../../core/annotation/autoDim';
import { registerCommand, runCommand } from '../../ui/editor/commandRegistry';
import { registerShortcut } from '../../ui/editor/keyboard';
import { ctx } from '../ctx';
import { t } from '../../i18n';
import { newId } from '../../core/model/ids';
import { buildPlanDrawing } from '../../core/projection/plan';

registerTool(new DimensionTool());
registerTool(new MeasureTool());
registerTool(new TextTool());
registerTool(new LeaderTool());

registerPlanLayer(90, (project, level, opts) => {
  if (opts.noAnnotations) return [];
  return planAnnotationPrims(level, { style: project.settings.dimStyle, scale: opts.scale, format: dimFormat(project), northAngle: project.settings.northAngle });
});

registerPickables((project, level) => {
  const scale = project.settings.planScale;
  const o = { style: project.settings.dimStyle, scale, format: dimFormat(project), northAngle: project.settings.northAngle };
  return level.annotations
    .filter((a) => !a.viewId)
    .map((a) => {
      const prims = annotationPrims(level, a, o);
      const b = primsBounds(prims, scale);
      const pad = 1.2 * scale;
      const outline = Number.isFinite(b.minX) ? rectPoly(b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad) : rectPoly(0, 0, 1, 1);
      return {
        id: a.id,
        z: 40,
        outline,
        hit: (p: Vec2) => pointInPolygon(p, outline),
        layerCode: a.kind === 'grid-line' ? 'A-GRID' : a.kind.startsWith('dim') ? 'A-DIMS' : 'A-ANNO',
      };
    });
});

const R = Math.round;
/** Dimensions slide perpendicular to their line (offset); other annotations translate. */
registerMover('annotation', (level, base, id, delta) => {
  const b = base.annotations.find((a) => a.id === id);
  const a = level.annotations.find((x) => x.id === id);
  if (!a || !b) return;
  const mv = (p: Vec2): Vec2 => ({ x: R(p.x + delta.x), y: R(p.y + delta.y) });
  switch (a.kind) {
    case 'dim-linear':
    case 'dim-chain': {
      const { pts } = annotationPoints(base, b);
      if (pts.length < 2) return;
      const u = dimAxis(pts[0], pts[pts.length - 1], a.dir);
      a.offset = R((b as typeof a).offset + dot(delta, perp(u)));
      return;
    }
    case 'dim-angular':
      return;
    case 'dim-radius':
      a.center = mv((b as typeof a).center);
      return;
    case 'leader':
      a.points = (b as typeof a).points.map(mv);
      return;
    case 'grid-line':
      a.a = mv((b as typeof a).a);
      a.b = mv((b as typeof a).b);
      return;
    case 'revision-cloud':
      a.polygon = (b as typeof a).polygon.map(mv);
      return;
    default:
      a.p = mv((b as { p: Vec2 }).p);
  }
});

// ---------- commands ----------
export function cmdAutoDimension(): void {
  const doc = ctx.doc();
  const lvl = ctx.level();
  const dims = autoDimensions(lvl, doc.settings.dimStyle, doc.settings.planScale);
  apply('auto-dimension', (d) => {
    const L = activeLevel(d);
    L.annotations = L.annotations.filter((a) => !((a.kind === 'dim-chain' || a.kind === 'dim-linear') && a.auto && !a.viewId));
    L.annotations.push(...dims);
  });
  useUi.getState().toast(t('anno.autoDone', { n: dims.length }), 'success');
}

function planBounds() {
  const doc = ctx.doc();
  const b = buildPlanDrawing(doc, ctx.level(), { scale: doc.settings.planScale, showHatch: false, noAnnotations: true }).bounds;
  return Number.isFinite(b.minX) ? b : { minX: 0, minY: 0, maxX: 5000, maxY: 4000 };
}

function insert(a: Annotation) {
  apply(`add ${a.kind}`, (d) => void activeLevel(d).annotations.push(a));
  useUi.getState().select([a.id]);
}

registerCommand({ id: 'autoDim', label: 'cmd.autoDim', shortcut: 'Ctrl+Shift+D', menu: 'view', run: cmdAutoDimension });
registerCommand({
  id: 'northArrow',
  label: 'cmd.northArrow',
  run: () => {
    const b = planBounds();
    const k = ctx.doc().settings.planScale;
    insert({ id: newId('ann'), kind: 'north-arrow', p: { x: R(b.maxX + 25 * k), y: R(b.maxY - 10 * k) } });
  },
});
registerCommand({
  id: 'scaleBar',
  label: 'cmd.scaleBar',
  run: () => {
    const b = planBounds();
    const k = ctx.doc().settings.planScale;
    insert({ id: newId('ann'), kind: 'scale-bar', p: { x: R(b.minX), y: R(b.minY - 45 * k) } });
  },
});
registerCommand({
  id: 'gridLine',
  label: 'cmd.gridLine',
  run: () => {
    useUi.getState().setToolOptions({ dimMode: 'grid' });
    switchTool('dimension');
  },
});
registerCommand({
  id: 'levelMark',
  label: 'cmd.levelMark',
  run: () => {
    useUi.getState().setToolOptions({ dimMode: 'level' });
    switchTool('dimension');
  },
});
registerShortcut({ match: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd' && useUi.getState().viewTab === 'plan', run: () => runCommand('autoDim') });

export type { Id };
