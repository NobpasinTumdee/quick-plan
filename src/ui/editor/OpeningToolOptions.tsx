import { useUi } from '../../state/uiStore';
import { useDoc } from '../../state/docStore';
import { useT } from '../../i18n';
import { registerToolOptions } from './ToolOptions';
import { DOOR_TYPES, OPENING_TYPES, WINDOW_TYPES } from '../../core/geometry/openings';
import { NumberField } from '../controls/NumberField';

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const unit = useDoc((s) => s.doc?.settings.displayUnit ?? 'm');
  return (
    <span style={{ width: 150 }}>
      <NumberField label={label} unit={unit} value={value} min={0} onChange={onChange} />
    </span>
  );
}

function DoorOptions() {
  const t = useT();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  return (
    <>
      <select className="select" value={o.doorType} onChange={(e) => set({ doorType: e.target.value })} aria-label={t('opening.type')}>
        {DOOR_TYPES.map((v) => (
          <option key={v} value={v}>
            {t(`otype.${v}`)}
          </option>
        ))}
      </select>
      <Num label={t('opening.width')} value={o.doorWidth} onChange={(v) => set({ doorWidth: v })} />
      <span className="muted">{t('opening.hint')}</span>
    </>
  );
}
function WindowOptions() {
  const t = useT();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  return (
    <>
      <select className="select" value={o.windowType} onChange={(e) => set({ windowType: e.target.value })} aria-label={t('opening.type')}>
        {WINDOW_TYPES.map((v) => (
          <option key={v} value={v}>
            {t(`otype.${v}`)}
          </option>
        ))}
      </select>
      <Num label={t('opening.width')} value={o.windowWidth} onChange={(v) => set({ windowWidth: v })} />
      <Num label={t('opening.sill')} value={o.windowSill} onChange={(v) => set({ windowSill: v })} />
      <Num label={t('opening.head')} value={o.windowSill + o.windowHeight} onChange={(v) => set({ windowHeight: Math.max(200, v - o.windowSill) })} />
      <span className="muted">{t('opening.hint')}</span>
    </>
  );
}
function VoidOptions() {
  const t = useT();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  return (
    <>
      <select className="select" value={o.openingType} onChange={(e) => set({ openingType: e.target.value as 'void' | 'arch' })} aria-label={t('opening.type')}>
        {OPENING_TYPES.map((v) => (
          <option key={v} value={v}>
            {t(`otype.${v}`)}
          </option>
        ))}
      </select>
      <span className="muted">{t('opening.hint')}</span>
    </>
  );
}
registerToolOptions('door', DoorOptions);
registerToolOptions('window', WindowOptions);
registerToolOptions('opening', VoidOptions);
