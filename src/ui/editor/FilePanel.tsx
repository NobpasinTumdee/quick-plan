import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { repo, useSaveStatus, type Snapshot } from '../../state/persistence';
import { saveVersion } from '../../state/session';
import { hiddenLayerCodes } from '../../state/selectors';
import { exportPlanPng, exportPlanSvg, importProjectFile, pickProjectFile, saveProjectFile, downloadJson } from '../../io/files';
import { importErrorMessage } from '../importErrors';
import { navigate } from '../../app/router';
import { newId } from '../../core/model/ids';
import { useT, t as tt } from '../../i18n';
import { registerTopBarExtra } from './TopBar';
import { registerStatusExtra } from './StatusBar';
import { registerEditorOverlay } from './editorRegistry';
import { registerCommand } from './commandRegistry';
import { openDxfDialog } from './CadExport';
import { Dialog, PromptDialog, ConfirmDialog } from '../dialogs/Dialog';
import { NewProjectDialog } from '../home/HomePage';
import dstyles from '../dialogs/Dialog.module.css';
import pstyles from './Palette.module.css';
import styles from './Editor.module.css';

type DialogKind = null | 'export' | 'versions' | 'saveVersion' | 'new';
const useFileUi = create<{ dialog: DialogKind; menu: boolean }>(() => ({ dialog: null, menu: false }));
const openDialog = (d: DialogKind) => useFileUi.setState({ dialog: d, menu: false });

async function save(saveAs: boolean) {
  const doc = useDoc.getState().doc;
  if (!doc) return;
  try {
    const r = await saveProjectFile(doc, saveAs);
    if (r !== 'cancelled') useUi.getState().toast(tt(r === 'saved' ? 'file.savedToFile' : 'file.downloaded'), 'success');
  } catch (e) {
    useUi.getState().toast(tt('file.err.generic', { detail: String(e) }), 'error');
  }
}
async function openFile(file?: File | null) {
  const f = file ?? (await pickProjectFile());
  if (!f) return;
  try {
    const id = await importProjectFile(f);
    navigate({ name: 'editor', projectId: id });
  } catch (e) {
    useUi.getState().toast(importErrorMessage(e), 'error');
  }
}

registerCommand({ id: 'file.save', label: 'file.save', shortcut: 'Ctrl+S', keywords: 'qplan export backup', run: () => void save(false) });
registerCommand({ id: 'file.saveAs', label: 'file.saveAs', shortcut: 'Ctrl+Shift+S', run: () => void save(true) });
registerCommand({ id: 'file.open', label: 'file.open', shortcut: 'Ctrl+O', keywords: 'import qplan', run: () => void openFile() });
registerCommand({ id: 'file.export', label: 'file.exportImage', keywords: 'svg png', run: () => openDialog('export') });
registerCommand({ id: 'file.saveVersion', label: 'file.saveVersion', keywords: 'snapshot', run: () => openDialog('saveVersion') });
registerCommand({ id: 'file.versions', label: 'file.versions', keywords: 'snapshot history', run: () => openDialog('versions') });

// ---------- top bar ----------
function FileMenu() {
  const t = useT();
  const open = useFileUi((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && useFileUi.setState({ menu: false });
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const item = (label: string, run: () => void, kbd?: string) => (
    <button
      className={pstyles.menuItem}
      role="menuitem"
      onClick={() => {
        useFileUi.setState({ menu: false });
        run();
      }}
    >
      <span>{label}</span>
      {kbd && <kbd>{kbd}</kbd>}
    </button>
  );
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn btn-ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => useFileUi.setState({ menu: !open })}>
        {t('file.menu')} ▾
      </button>
      {open && (
        <div className={pstyles.menu} role="menu" style={{ position: 'absolute', top: '100%', left: 0 }}>
          <div className={pstyles.menuGroup}>
            {item(t('home.new'), () => openDialog('new'))}
            {item(t('file.open'), () => void openFile(), 'Ctrl+O')}
          </div>
          <div className={pstyles.menuGroup}>
            {item(t('file.save'), () => void save(false), 'Ctrl+S')}
            {item(t('file.saveAs'), () => void save(true), 'Ctrl+Shift+S')}
            {item(t('file.exportImage'), () => openDialog('export'))}
            {item(t('dxf.title'), () => {
              useFileUi.setState({ menu: false });
              openDxfDialog();
            })}
            {item(t('view.sheets') + ' / PDF', () => {
              useFileUi.setState({ menu: false });
              useUi.getState().set({ viewTab: 'sheets' });
            })}
          </div>
          <div className={pstyles.menuGroup}>
            {item(t('file.saveVersion'), () => openDialog('saveVersion'))}
            {item(t('file.versions'), () => openDialog('versions'))}
          </div>
        </div>
      )}
    </div>
  );
}
registerTopBarExtra(() => <FileMenu />);

function SaveIndicator() {
  const t = useT();
  const s = useSaveStatus();
  const ro = useDoc((x) => x.readOnly);
  if (ro) return <span>{t('save.readOnly')}</span>;
  if (s.state === 'saving') return <span>{t('save.saving')}</span>;
  if (s.state === 'error') return <span className={styles.statusError}>{t('save.failed')}</span>;
  if (s.state === 'saved' && s.at) return <span>{t('save.savedAt', { time: new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</span>;
  return null;
}
registerStatusExtra(() => <SaveIndicator />);

// ---------- dialogs ----------
function ExportDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  const levelId = useUi((s) => s.levelId);
  const [fmt, setFmt] = useState<'svg' | 'png'>('svg');
  const [scale, setScale] = useState(doc.settings.planScale);
  const [dpi, setDpi] = useState(150);
  const [transparent, setTransparent] = useState(false);
  const [busy, setBusy] = useState(false);
  const idx = Math.max(0, doc.levels.findIndex((l) => l.id === levelId));
  const go = async () => {
    setBusy(true);
    try {
      const hidden = hiddenLayerCodes(doc);
      if (fmt === 'svg') await exportPlanSvg(doc, idx, scale, hidden);
      else await exportPlanPng(doc, idx, scale, dpi, transparent, hidden);
      onClose();
    } catch (e) {
      useUi.getState().toast(tt('file.err.generic', { detail: String(e) }), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t('file.exportImage')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={busy} onClick={go}>
            {busy ? t('common.loading') : t('file.export')}
          </button>
        </>
      }
    >
      <p className={dstyles.muted}>{t('file.exportPlanOf', { level: doc.levels[idx].name })}</p>
      <div className={dstyles.row}>
        <label>{t('file.format')}</label>
        <select className="select" value={fmt} onChange={(e) => setFmt(e.target.value as 'svg' | 'png')}>
          <option value="svg">SVG ({t('file.vector')})</option>
          <option value="png">PNG</option>
        </select>
      </div>
      <div className={dstyles.row}>
        <label>{t('file.scale')}</label>
        <select className="select" value={scale} onChange={(e) => setScale(Number(e.target.value))}>
          {[20, 25, 50, 75, 100, 200].map((s) => (
            <option key={s} value={s}>
              1:{s}
            </option>
          ))}
        </select>
      </div>
      {fmt === 'png' && (
        <>
          <div className={dstyles.row}>
            <label>{t('file.dpi')}</label>
            <select className="select" value={dpi} onChange={(e) => setDpi(Number(e.target.value))}>
              {[150, 300, 600].map((d) => (
                <option key={d} value={d}>
                  {d} dpi
                </option>
              ))}
            </select>
          </div>
          <label className={dstyles.row}>
            <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> {t('file.transparent')}
          </label>
        </>
      )}
      <p className={dstyles.muted}>{t('file.trueScaleNote')}</p>
    </Dialog>
  );
}

function VersionsDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  const [list, setList] = useState<Snapshot[] | null>(null);
  const [confirm, setConfirm] = useState<Snapshot | null>(null);
  const refresh = () => void repo.snapshots(doc.id).then(setList);
  useEffect(refresh, [doc.id]);
  const asCopy = async (s: Snapshot) => {
    const now = new Date().toISOString();
    const copy = { ...structuredClone(s.doc), id: newId('prj'), name: tt('file.versionCopyName', { name: s.doc.name, label: s.label }), createdAt: now, updatedAt: now };
    await repo.save(copy, { dirtySinceExport: false });
    for (const a of await repo.assetsOf(doc.id)) await repo.putAsset(copy.id, a.id, a.mime, a.blob);
    onClose();
    navigate({ name: 'editor', projectId: copy.id });
  };
  const replace = (s: Snapshot) => {
    // undoable: replace the whole document content through a store command
    useDoc.getState().apply({
      label: 'restore version',
      run: (d) => {
        const src = structuredClone(s.doc);
        for (const k of Object.keys(d) as (keyof typeof d)[]) if (!(k in src)) delete d[k];
        Object.assign(d, src, { id: d.id, name: d.name, updatedAt: new Date().toISOString() });
      },
    });
    useUi.getState().set({ selection: [], levelId: s.doc.levels[0].id });
    useUi.getState().toast(tt('file.restored'), 'success');
    onClose();
  };
  return (
    <Dialog title={t('file.versions')} onClose={onClose} wide>
      <p className={dstyles.muted}>{t('file.versionsNote')}</p>
      {list && list.length === 0 && <p>{t('file.noVersions')}</p>}
      <div className={dstyles.list}>
        {list?.map((s) => (
          <div key={s.key} className={dstyles.listItem}>
            <span>
              <strong>{s.label}</strong> <span className={dstyles.muted}>· {new Date(s.createdAt).toLocaleString()} · {s.auto ? t('file.versionAuto') : t('file.versionManual')}</span>
            </span>
            <button className="btn btn-ghost" onClick={() => asCopy(s)}>
              {t('file.restoreCopy')}
            </button>
            <button className="btn btn-ghost" disabled={useDoc.getState().readOnly} onClick={() => setConfirm(s)}>
              {t('file.restoreReplace')}
            </button>
            <button
              className="btn btn-ghost"
              aria-label={t('common.delete')}
              onClick={async () => {
                await repo.deleteSnapshot(s.key!);
                refresh();
              }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {confirm && <ConfirmDialog title={t('file.restoreReplace')} message={t('file.restoreReplaceBody')} confirmLabel={t('file.restoreReplace')} onConfirm={() => replace(confirm)} onClose={() => setConfirm(null)} />}
    </Dialog>
  );
}

function FileOverlay() {
  const t = useT();
  const dialog = useFileUi((s) => s.dialog);
  const status = useSaveStatus();
  const readOnly = useDoc((s) => s.readOnly);
  const [drag, setDrag] = useState(false);
  const close = () => useFileUi.setState({ dialog: null });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') {
        e.preventDefault();
        void save(e.shiftKey);
      } else if (k === 'o' && !e.shiftKey) {
        e.preventDefault();
        void openFile();
      }
    };
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
        setDrag(true);
      }
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDrag(false);
    };
    const drop = (e: DragEvent) => {
      const f = e.dataTransfer?.files[0];
      setDrag(false);
      if (f && /\.(qplan|json)$/i.test(f.name)) {
        e.preventDefault();
        void openFile(f);
      }
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      {(status.state === 'error' || (readOnly && status.lockedElsewhere)) && (
        <div className={styles.editorBanner} role="alert">
          {status.state === 'error' ? (
            <>
              {t('save.failedBanner')}{' '}
              <button className="btn" onClick={() => void save(false)}>
                {t('file.save')}
              </button>
            </>
          ) : (
            t('save.lockedBanner')
          )}
        </div>
      )}
      {drag && <div className={styles.dropHint}>{t('home.dropHint')}</div>}
      {dialog === 'export' && <ExportDialog onClose={close} />}
      {dialog === 'versions' && <VersionsDialog onClose={close} />}
      {dialog === 'new' && <NewProjectDialog onClose={close} />}
      {dialog === 'saveVersion' && (
        <PromptDialog
          title={t('file.saveVersion')}
          initial={new Date().toLocaleString()}
          okLabel={t('common.save')}
          onOk={async (v) => {
            await saveVersion(v);
            useUi.getState().toast(tt('file.versionSaved'), 'success');
          }}
          onClose={close}
        />
      )}
    </>
  );
}
registerEditorOverlay(FileOverlay);

export { downloadJson };
