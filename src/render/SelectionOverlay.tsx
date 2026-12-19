import { useUi } from '../state/uiStore';
import { useDoc } from '../state/docStore';
import { pickablesNow } from '../tools/SelectTool';
import { OvPoly } from './overlay';

/** Highlights hovered and selected entities (screen space). */
export function SelectionOverlay() {
  const sel = useUi((s) => s.selection);
  const hover = useUi((s) => s.hover);
  const highlight = useUi((s) => s.highlight);
  useUi((s) => s.camera);
  useDoc((s) => s.doc);
  const picks = pickablesNow();
  const byId = new Map(picks.map((p) => [p.id, p]));
  return (
    <g pointerEvents="none">
      {hover && !sel.includes(hover) && byId.get(hover) && (
        <OvPoly pts={byId.get(hover)!.outline} color="var(--selection)" w={1} fill="var(--selection)" fillOpacity={0.06} />
      )}
      {sel.map((id) => {
        const p = byId.get(id);
        return p ? <OvPoly key={id} pts={p.outline} color="var(--selection)" w={2} fill="var(--selection)" fillOpacity={0.12} /> : null;
      })}
      {highlight.map((id) => {
        const p = byId.get(id);
        return p ? <OvPoly key={'h' + id} pts={p.outline} color="var(--warning)" w={3} fill="var(--warning)" fillOpacity={0.15} /> : null;
      })}
    </g>
  );
}
