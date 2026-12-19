import { registerPickables } from './hitTest';
import { registerMover } from '../state/movers';
import { openingGeoms, nearestWallFor, clampOffset, isCutByPlane } from '../core/geometry/openings';
import { pointInPolygon, distToPolygonEdge } from '../core/geometry/polygon';
import { layerCodeOf } from '../state/selectors';
import { registerTool } from './ToolManager';
import { OpeningTool } from './OpeningTool';
import { registerShortcut } from '../ui/editor/keyboard';
import { useUi } from '../state/uiStore';
import { apply } from '../state/docStore';
import { activeLevel } from '../state/commands';
import { add } from '../core/geometry/vec';

registerTool(new OpeningTool('door', 'door'));
registerTool(new OpeningTool('window', 'window'));
registerTool(new OpeningTool('opening', 'opening'));

registerPickables((project, level) => {
  const out = [];
  for (const g of openingGeoms(level).values()) {
    const outline = g.cutout;
    out.push({
      id: g.o.id,
      z: 30,
      outline,
      hit: (p: { x: number; y: number }, tol: number) => pointInPolygon(p, outline) || distToPolygonEdge(p, outline) <= tol,
      layerCode: layerCodeOf(project, g.o.layerId),
    });
    void isCutByPlane;
  }
  return out;
});

/** Openings move along their wall, or jump to another wall under the cursor. */
registerMover('opening', (level, base, id, delta) => {
  const bo = base.openings.find((o) => o.id === id);
  const o = level.openings.find((x) => x.id === id);
  if (!bo || !o) return;
  const g = openingGeoms(base).get(id);
  if (!g) return;
  const target = add(g.center, delta);
  const hit = nearestWallFor(base, target, 300);
  if (!hit) return;
  o.wallId = hit.wall.id;
  o.offset = Math.round(clampOffset(hit.wall, o.width, hit.offset));
  if (hit.wall.id !== bo.wallId) o.opensTo = hit.side;
});

// X / Shift+X on selected openings (select tool)
registerShortcut({
  match: (e) => (e.key === 'x' || e.key === 'X') && !e.ctrlKey && useUi.getState().tool === 'select' && useUi.getState().selection.length > 0,
  run: (e) => {
    const ids = useUi.getState().selection;
    apply('flip', (d) => {
      for (const o of activeLevel(d).openings) {
        if (!ids.includes(o.id)) continue;
        if (e.shiftKey) o.hinge = o.hinge === 'end' ? 'start' : 'end';
        else o.opensTo = o.opensTo === 'right' ? 'left' : 'right';
      }
    });
  },
});
