import type { Id, MepKind, MepPoint, Vec2 } from '../../core/model/types';
import { registerTool } from '../ToolManager';
import { registerPickables } from '../hitTest';
import { registerMover } from '../../state/movers';
import { registerPlanLayer } from '../../core/projection/plan';
import { registerRcpLayer } from '../../core/projection/views';
import { CEILING_KINDS, MEP_GROUPS, isWallKind, mepSymbol, wirePrims } from '../../core/mep/symbols';
import { layerCodeOf } from '../../state/selectors';
import { MepTool } from './MepTool';
import { placeMep } from './mepSnap';
import { useUi } from '../../state/uiStore';
import { useDoc } from '../../state/docStore';
import { useT, t as tt } from '../../i18n';
import { registerToolOptions } from '../../ui/editor/ToolOptions';
import { registerInspector } from '../../ui/editor/inspectorRegistry';
import { Section } from '../../ui/editor/Section';
import { NumberField } from '../../ui/controls/NumberField';
import { Row, SelectField, TextField, CheckField } from '../../ui/controls/Fields';
import { useEdit } from '../../ui/editor/useEdit';
import { ctx } from '../ctx';
import { common } from '../../ui/editor/inspectorRegistry';
import { MEP_DEFAULT_Z, mepLayerCode } from '../../core/model/mepFactory';
import { layerId } from '../../core/model/defaults';
import { rectPoly } from '../../core/geometry/polygon';

registerTool(new MepTool());

export const mepKindLabel = (k: MepKind) => tt(`mepKind.${k}` as never);

// ---------- drawing ----------
registerPlanLayer(70, (project, level, opts) => [
  ...level.mep.flatMap((m) => mepSymbol(m, opts.scale, layerCodeOf(project, m.layerId))),
  ...wirePrims(level, opts.scale),
]);
registerRcpLayer((project, level, scale) => [
  ...level.mep.filter((m) => CEILING_KINDS.includes(m.kind) || m.kind === 'ac-indoor').flatMap((m) => mepSymbol(m, scale, layerCodeOf(project, m.layerId))),
  // switch → light wiring is part of the lighting layout in the RCP
  ...wirePrims(level, scale),
  ...level.mep.filter((m) => m.kind.startsWith('switch') || m.kind === 'dimmer').flatMap((m) => mepSymbol(m, scale, layerCodeOf(project, m.layerId))),
]);

// ---------- picking / moving ----------
registerPickables((project, level) => {
  const r = 120;
  return level.mep.map((m) => {
    const outline = rectPoly(m.x - r, m.y - r, m.x + r, m.y + r);
    return {
      id: m.id,
      z: 40,
      outline,
      hit: (p: Vec2, tol: number) => Math.abs(p.x - m.x) <= r + tol && Math.abs(p.y - m.y) <= r + tol,
      layerCode: layerCodeOf(project, m.layerId),
    };
  });
});

registerMover('mep', (level, base, id, delta) => {
  const b = base.mep.find((m) => m.id === id);
  const m = level.mep.find((x) => x.id === id);
  if (!b || !m) return;
  const p = { x: b.x + delta.x, y: b.y + delta.y };
  const single = useUi.getState().selection.length === 1;
  const pl = single && isWallKind(m.kind) && b.wallMount ? placeMep(base, m.kind, p, 400) : null;
  if (pl) {
    m.x = pl.x;
    m.y = pl.y;
    m.rotation = pl.rotation;
    m.wallMount = pl.wallMount;
  } else {
    m.x = Math.round(p.x);
    m.y = Math.round(p.y);
  }
});

// ---------- tool options ----------
function MepOptions() {
  const t = useT();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  return (
    <>
      <div role="group" style={{ display: 'flex', gap: 4 }}>
        <button type="button" className="btn" aria-pressed={!o.mepWiring} onClick={() => set({ mepWiring: false })}>
          {t('mep.place')}
        </button>
        <button type="button" className="btn" aria-pressed={o.mepWiring} onClick={() => set({ mepWiring: true })} title="W">
          {t('mep.wiring')}
        </button>
      </div>
      {!o.mepWiring && (
        <select className="select" value={o.mepKind} onChange={(e) => set({ mepKind: e.target.value })} aria-label={t('mep.kind')}>
          {MEP_GROUPS.map((g) => (
            <optgroup key={g.id} label={t(`mepGroup.${g.id}` as never)}>
              {g.kinds.map((k) => (
                <option key={k} value={k}>
                  {mepKindLabel(k)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
      <span className="muted">{t(o.mepWiring ? 'mep.wireHint' : 'mep.hint')}</span>
    </>
  );
}
registerToolOptions('mep', MepOptions);

// ---------- inspector ----------
function MepInspector({ ids }: { ids: Id[] }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const list = lvl.mep.filter((m) => ids.includes(m.id));
  const edit = useEdit();
  if (!list.length) return null;
  const unit = doc.settings.displayUnit;
  const m = list[0];
  const set = (label: string, fn: (m: MepPoint) => void) => edit.level(label, (l) => l.mep.forEach((x) => ids.includes(x.id) && fn(x)));
  const kinds = MEP_GROUPS.flatMap((g) => g.kinds).map((k) => ({ value: k, label: mepKindLabel(k) }));
  const isOutletKind = m.kind === 'outlet' || m.kind === 'outlet-usb';
  return (
    <Section title={list.length === 1 ? mepKindLabel(m.kind) : `${t('entity.mep')} (${list.length})`}>
      <SelectField
        label={t('mep.kind')}
        value={common(list, (x) => x.kind) ?? ('' as MepKind)}
        options={kinds}
        onChange={(v) =>
          set('mep kind', (x) => {
            x.kind = v;
            x.layerId = layerId(mepLayerCode(v));
          })
        }
      />
      <Row>
        <NumberField label={t('mep.z')} unit={unit} value={common(list, (x) => x.z)} min={0} onChange={(v) => set('mep z', (x) => void (x.z = Math.round(v)))} />
        <NumberField label={t('item.rotation')} kind="angle" value={common(list, (x) => x.rotation)} onChange={(v) => set('mep rot', (x) => void (x.rotation = v))} />
      </Row>
      <button type="button" className="btn" onClick={() => set('mep default z', (x) => void (x.z = MEP_DEFAULT_Z[x.kind] ?? x.z))}>
        {t('mep.defaultZ')}
      </button>
      <TextField label={t('mep.circuit')} value={common(list, (x) => x.circuit ?? '') ?? ''} onChange={(v) => set('mep circuit', (x) => void (x.circuit = v || undefined))} />
      {isOutletKind && (
        <Row>
          <SelectField label={t('mep.gang')} value={String(m.params.gang ?? 1) as '1' | '2' | '3'} options={['1', '2', '3'].map((v) => ({ value: v as '1' | '2' | '3', label: v }))} onChange={(v) => set('gang', (x) => void (x.params.gang = Number(v) as 1 | 2 | 3))} />
          <CheckField label="USB" checked={common(list, (x) => !!x.params.usb)} onChange={(v) => set('usb', (x) => void (x.params.usb = v))} />
        </Row>
      )}
      {m.kind === 'ac-indoor' && <NumberField label="BTU" kind="number" value={Number(m.params.btu ?? 12000)} min={0} onChange={(v) => set('btu', (x) => void (x.params.btu = Math.round(v)))} />}
      <NumberField label={t('mep.watt')} kind="number" suffix="W" value={Number(m.params.watt ?? 0)} min={0} onChange={(v) => set('watt', (x) => void (x.params.watt = v || undefined))} />
    </Section>
  );
}
registerInspector('mep', MepInspector);
