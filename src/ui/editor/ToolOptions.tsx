import type { ComponentType } from 'react';
import { useUi, type ToolId } from '../../state/uiStore';
import { useDoc } from '../../state/docStore';
import { useLocalName, useT } from '../../i18n';
import styles from './Editor.module.css';

const extra = new Map<ToolId, ComponentType>();
export function registerToolOptions(id: ToolId, c: ComponentType): void {
  extra.set(id, c);
}

function WallOptions() {
  const t = useT();
  const ln = useLocalName();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  const presets = useDoc((s) => s.doc?.settings.wallPresets ?? []);
  return (
    <>
      <label>
        {t('wall.type')}{' '}
        <select
          className="select"
          value={o.wallPresetId}
          onChange={(e) => {
            const p = presets.find((x) => x.id === e.target.value)!;
            set({ wallPresetId: p.id, wallThickness: p.thickness, wallKind: p.kind });
          }}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {ln(p.name)} · {p.thickness}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('wall.thickness')}{' '}
        <input
          className="input"
          style={{ width: 64 }}
          type="number"
          value={o.wallThickness}
          min={20}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => set({ wallThickness: Math.max(20, Number(e.target.value) || 100) })}
        />
      </label>
      <label>
        {t('wall.locationLine')} (A){' '}
        <select className="select" value={o.locationLine} onChange={(e) => set({ locationLine: e.target.value as typeof o.locationLine })}>
          <option value="center">{t('wall.loc.center')}</option>
          <option value="left">{t('wall.loc.left')}</option>
          <option value="right">{t('wall.loc.right')}</option>
        </select>
      </label>
      <span className="muted">{t('wall.hint')}</span>
    </>
  );
}

function RoomOptions() {
  const t = useT();
  const ln = useLocalName();
  const o = useUi((s) => s.toolOptions);
  const set = useUi((s) => s.setToolOptions);
  const presets = useDoc((s) => s.doc?.settings.wallPresets ?? []);
  return (
    <>
      <label>
        {t('wall.type')}{' '}
        <select className="select" value={o.roomWallPresetId} onChange={(e) => set({ roomWallPresetId: e.target.value })}>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {ln(p.name)} · {p.thickness}
            </option>
          ))}
        </select>
      </label>
      <span className="muted">{t('room.hint')}</span>
    </>
  );
}

registerToolOptions('wall', WallOptions);
registerToolOptions('room', RoomOptions);

export function ToolOptionsBar() {
  const tool = useUi((s) => s.tool);
  const C = extra.get(tool);
  if (!C) return null;
  return (
    <div className={styles.toolOptions} onPointerDown={(e) => e.stopPropagation()}>
      <C />
    </div>
  );
}
