import { useEffect } from 'react';
import { useDoc } from '../../state/docStore';
import { useUi, fitBounds, type ViewTab } from '../../state/uiStore';
import { useAppSettings } from '../../state/appSettings';
import { getTool, hasTool, switchTool } from '../../tools/ToolManager';
import { TOOL_DEFS } from '../../tools/toolDefs';
import { ctx } from '../../tools/ctx';
import { buildPlanDrawing } from '../../core/projection/plan';
import { pickablesNow } from '../../tools/SelectTool';
import { bbox } from '../../core/geometry/polygon';

type Shortcut = { match: (e: KeyboardEvent) => boolean; run: (e: KeyboardEvent) => void };
const extra: Shortcut[] = [];
/** Phases register additional shortcuts (copy/paste, auto-dimension, save…). */
export function registerShortcut(s: Shortcut): void {
  extra.push(s);
}

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function zoomToFit(): void {
  const doc = useDoc.getState().doc;
  if (!doc) return;
  const d = buildPlanDrawing(doc, ctx.level(), { scale: doc.settings.planScale, showHatch: false });
  const b = Number.isFinite(d.bounds.minX) ? d.bounds : { minX: -2000, minY: -2000, maxX: 6000, maxY: 5000 };
  const vp = useUi.getState().viewport;
  useUi.getState().setCamera(fitBounds(b, vp.w, vp.h));
}

export function zoomToSelection(): void {
  const sel = useUi.getState().selection;
  if (!sel.length) return zoomToFit();
  const pts = pickablesNow()
    .filter((p) => sel.includes(p.id))
    .flatMap((p) => p.outline);
  if (!pts.length) return;
  const vp = useUi.getState().viewport;
  useUi.getState().setCamera(fitBounds(bbox(pts), vp.w, vp.h, 120));
}

/** Zoom so that on-screen size equals paper size at the view scale. */
export function zoomToRealSize(): void {
  const doc = useDoc.getState().doc;
  if (!doc) return;
  const ui = useUi.getState();
  const z = useAppSettings.getState().pxPerMm / doc.settings.planScale;
  const c = ui.camera;
  const centre = { x: ui.viewport.w / 2, y: ui.viewport.h / 2 };
  const m = { x: (centre.x - c.panX) / c.zoom, y: -(centre.y - c.panY) / c.zoom };
  ui.setCamera({ zoom: z, panX: centre.x - m.x * z, panY: centre.y + m.y * z });
}

const TABS: ViewTab[] = ['plan', 'rcp', 'elevations', 'sections', 'ortho3', '3d', 'sheets'];

export function useEditorKeys(): void {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      const doc = useDoc.getState();
      if (e.key === 'Alt') ui.set({ altDown: true });
      if (isTyping(e)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (e.key === ' ' && !ui.spaceDown) {
        ui.set({ spaceDown: true });
        e.preventDefault();
        return;
      }
      // undo / redo
      if (ctrl && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) doc.redo();
        else doc.undo();
        return;
      }
      if (ctrl && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        doc.redo();
        return;
      }
      for (const s of extra)
        if (s.match(e)) {
          e.preventDefault();
          s.run(e);
          return;
        }
      // view tabs Alt+1..7
      if (e.altKey && /^[1-7]$/.test(e.key)) {
        e.preventDefault();
        ui.set({ viewTab: TABS[Number(e.key) - 1] });
        return;
      }
      if (ui.viewTab === 'plan') {
        const tool = getTool(ui.tool);
        if (tool.key?.(e)) {
          e.preventDefault();
          return;
        }
      }
      if (ctrl && e.key === "'") {
        e.preventDefault();
        ui.set({ showGrid: !ui.showGrid });
        return;
      }
      if (ctrl && e.key === '0') {
        e.preventDefault();
        zoomToRealSize();
        return;
      }
      if (e.shiftKey && (e.code === 'Digit1' || e.key === '!')) {
        zoomToFit();
        return;
      }
      if (e.shiftKey && (e.code === 'Digit2' || e.key === '@')) {
        zoomToSelection();
        return;
      }
      if (e.key === 'Escape' && ui.tool !== 'select') {
        switchTool('select');
        return;
      }
      if (!ctrl && !e.altKey && ui.viewTab === 'plan') {
        const k = e.key.toLowerCase();
        const def = TOOL_DEFS.find((d) => d.key === k && !!d.shift === e.shiftKey && hasTool(d.id));
        if (def) {
          switchTool(def.id);
          return;
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      const ui = useUi.getState();
      if (e.key === ' ') ui.set({ spaceDown: false });
      if (e.key === 'Alt') {
        ui.set({ altDown: false });
        e.preventDefault();
      }
      getTool(ui.tool).keyUp?.(e);
    };
    const blur = () => useUi.getState().set({ spaceDown: false, altDown: false });
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
}
