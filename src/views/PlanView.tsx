import { useMemo, type ComponentType } from 'react';
import { useDoc } from '../state/docStore';
import { useUi } from '../state/uiStore';
import { ctx } from '../tools/ctx';
import { buildPlanDrawing } from '../core/projection/plan';
import { hiddenLayerCodes } from '../state/selectors';
import { SvgCanvas } from '../render/SvgCanvas';
import { SelectionOverlay } from '../render/SelectionOverlay';
import { openMarkerAt } from '../tools/views/viewSupport';
import { UnderlayImage } from '../ui/editor/StoreyUnderlay';

let planOverlays: ComponentType[] = [];
/** Screen-space overlays drawn above the plan (collision outlines, Alt distances, lint highlights…). */
export function registerPlanOverlay(c: ComponentType): void {
  planOverlays = [...planOverlays, c];
}

function Overlays() {
  return (
    <>
      <SelectionOverlay />
      {planOverlays.map((C, i) => (
        <C key={i} />
      ))}
    </>
  );
}

export function PlanView() {
  const doc = useDoc((s) => s.doc)!;
  const levelId = useUi((s) => s.levelId);
  const lvl = ctx.level();
  const idx = doc.levels.findIndex((l) => l.id === lvl.id);
  const under = idx > 0 ? doc.levels[idx - 1] : undefined;
  const hidden = useMemo(() => hiddenLayerCodes(doc), [doc.layers]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawing = useMemo(
    () => buildPlanDrawing(doc, lvl, { scale: doc.settings.planScale, showHatch: true, hiddenLayers: hidden, underLevel: under }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lvl, under, doc.materials, doc.settings, doc.layers, doc.customCatalog, hidden, levelId],
  );
  return <SvgCanvas prims={drawing.prims} scale={doc.settings.planScale} overlay={<Overlays />} underlay={<UnderlayImage />} onDoubleClick={(pt) => void openMarkerAt(pt)} />;
}
