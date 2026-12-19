import { useState } from 'react';
import { create } from 'zustand';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { useT, t as tt } from '../../i18n';
import { Dialog } from '../dialogs/Dialog';
import { registerEditorOverlay } from './editorRegistry';
import { registerCommand } from './commandRegistry';
import { exportDxf, type DxfTarget } from '../../io/print';
import { planViewId, findView } from '../../core/sheets/compose';
import dstyles from '../dialogs/Dialog.module.css';

export const useCadUi = create<{ open: boolean }>(() => ({ open: false }));
export const openDxfDialog = () => useCadUi.setState({ open: true });

registerCommand({ id: 'file.exportDxf', label: 'dxf.title', keywords: 'dxf cad autocad librecad', run: openDxfDialog });

function DxfDialog() {
  const t = useT();
  const open = useCadUi((s) => s.open);
  const doc = useDoc((s) => s.doc);
  const levelId = useUi((s) => s.levelId);
  const viewTab = useUi((s) => s.viewTab);
  const activeViewId = useUi((s) => s.activeViewId);
  const [hatches, setHatches] = useState(true);
  const [target, setTarget] = useState<string>('');
  if (!open || !doc) return null;
  const close = () => useCadUi.setState({ open: false });
  const lvl = doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];
  const options = [
    ...doc.levels.map((l) => ({ id: planViewId(l.id), label: `${t('view.plan')} — ${l.name}` })),
    ...doc.views.filter((v) => v.kind !== 'plan').map((v) => ({ id: v.id, label: v.name })),
  ];
  const fallback = viewTab !== 'plan' && activeViewId && options.some((o) => o.id === activeViewId) ? activeViewId : planViewId(lvl.id);
  const sel = target || fallback;
  const go = () => {
    try {
      const lv = doc.levels.find((l) => planViewId(l.id) === sel);
      const v = findView(doc, sel);
      const tg: DxfTarget = lv ? { kind: 'plan', levelId: lv.id } : { kind: 'view', view: v! };
      exportDxf(doc, tg, hatches);
      close();
    } catch (e) {
      useUi.getState().toast(tt('file.err.generic', { detail: String(e) }), 'error');
    }
  };
  return (
    <Dialog
      title={t('dxf.title')}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" onClick={go}>
            {t('file.export')}
          </button>
        </>
      }
    >
      <div className={dstyles.row}>
        <label>{t('dxf.what')}</label>
        <select className="select" value={sel} onChange={(e) => setTarget(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '6px 0' }}>
        <input type="checkbox" checked={hatches} onChange={(e) => setHatches(e.target.checked)} /> {t('dxf.hatches')}
      </label>
      <p className={dstyles.muted}>{t('dxf.units')}</p>
    </Dialog>
  );
}
registerEditorOverlay(DxfDialog);
