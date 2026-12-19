import { useEffect, useMemo, useRef, useState } from 'react';
import type { Id, PaperSize, Sheet, Vec2 } from '../core/model/types';
import { apply, useDoc } from '../state/docStore';
import { useUi, fitBounds } from '../state/uiStore';
import { useLang, useT, t as tt } from '../i18n';
import { SvgCanvas } from '../render/SvgCanvas';
import { composeSheet, findView, fitScale, newSheet, planViewId, sheetSize, SHEET_SCALES, TITLE_FIELDS, MARGIN, TITLE_BLOCK, viewportDrawing } from '../core/sheets/compose';
import type { Prim2D } from '../core/projection/prim';
import { registerView } from '../ui/editor/editorRegistry';
import { enableViewTabs } from '../ui/editor/TopBar';
import { viewTr } from '../ui/viewTr';
import { exportSheetSvg, exportSheetsPdf, printHiddenLayers } from '../io/print';
import { rcpViewFor } from '../core/projection/views';
import { newId } from '../core/model/ids';
import { Dialog } from '../ui/dialogs/Dialog';
import { OvPoly } from '../render/overlay';
import { toScreen } from '../state/uiStore';
import styles from './ViewsPage.module.css';
import sstyles from './SheetsPage.module.css';

const PAPERS: PaperSize[] = ['A4', 'A3', 'A2', 'A1'];

/** Every view a viewport can show: plan per storey, RCP per storey, then the stored views. */
function viewChoices(doc: NonNullable<ReturnType<typeof useDoc.getState>['doc']>) {
  const out: { id: Id; label: string }[] = [];
  for (const l of doc.levels) {
    out.push({ id: planViewId(l.id), label: `${tt('view.plan')} — ${l.name}` });
    out.push({ id: rcpViewFor(l).id, label: `${tt('view.rcp')} — ${l.name}` });
  }
  for (const v of doc.views) if (v.kind !== 'plan' && v.kind !== 'rcp') out.push({ id: v.id, label: v.name });
  // stored plan views (e.g. the template's named plan) replace the generic entry
  for (const v of doc.views) if (v.kind === 'plan') out.find((o) => o.id === v.id)!.label = `${tt('view.plan')} — ${v.name}`;
  return out;
}

function PdfDialog({ sheets, onClose }: { sheets: Sheet[]; onClose: () => void }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  const [busy, setBusy] = useState(false);
  const [which, setWhich] = useState<'current' | 'all'>('current');
  const cur = useUi((s) => s.activeViewId);
  const go = async () => {
    setBusy(true);
    try {
      const current = sheets.find((s) => s.id === cur) ?? sheets[0];
      const list = which === 'all' ? doc.sheets : [current];
      await exportSheetsPdf(doc, list);
      onClose();
    } catch (e) {
      useUi.getState().toast(tt('file.err.generic', { detail: String(e) }), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t('sheet.exportPdf')}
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
      <p className={sstyles.printNote}>⚠ {t('sheet.printNote')}</p>
      <label className={sstyles.radio}>
        <input type="radio" checked={which === 'current'} onChange={() => setWhich('current')} /> {t('sheet.pdfCurrent')}
      </label>
      <label className={sstyles.radio}>
        <input type="radio" checked={which === 'all'} onChange={() => setWhich('all')} /> {t('sheet.pdfAll', { n: doc.sheets.length })}
      </label>
    </Dialog>
  );
}

export function SheetsPage() {
  const t = useT();
  const lang = useLang();
  const doc = useDoc((s) => s.doc)!;
  const activeId = useUi((s) => s.activeViewId);
  const vp = useUi((s) => s.viewport);
  const sheet = doc.sheets.find((s) => s.id === activeId) ?? doc.sheets[0];
  const [selVp, setSelVp] = useState<Id | null>(null);
  const [pdf, setPdf] = useState(false);
  const drag = useRef<{ id: Id; start: Vec2; x: number; y: number } | null>(null);

  const composed = useMemo(() => (sheet ? composeSheet(doc, sheet, { tr: viewTr, hiddenLayers: printHiddenLayers(doc), date: new Date().toLocaleDateString() }) : null), [doc, sheet, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const prims = useMemo<Prim2D[]>(() => {
    if (!composed) return [];
    const paper: Prim2D = { t: 'polygon', rings: [[{ x: 0, y: 0 }, { x: composed.w, y: 0 }, { x: composed.w, y: composed.h }, { x: 0, y: composed.h }]], fill: { color: '#ffffff' }, s: { lw: 0.1, color: 'muted' } };
    return [paper, ...composed.prims];
  }, [composed]);

  // the camera is shared with the plan: give it back as it was when leaving the sheets
  useEffect(() => {
    const prev = useUi.getState().camera;
    return () => useUi.getState().setCamera(prev);
  }, []);

  const fit = () => composed && vp.w > 10 && useUi.getState().setCamera(fitBounds({ minX: -10, minY: -10, maxX: composed.w + 10, maxY: composed.h + 10 }, vp.w, vp.h, 30, 10));
  useEffect(() => {
    fit();
    setSelVp(null);
  }, [sheet?.id, sheet?.paper, sheet?.orientation, vp.w > 10]); // eslint-disable-line react-hooks/exhaustive-deps

  const editSheet = (label: string, f: (s: Sheet) => void) => sheet && apply(label, (d) => f(d.sheets.find((s) => s.id === sheet.id)!));

  const addSheet = () => {
    const s = newSheet(doc, 'A3', 'landscape');
    s.name = tt('sheet.untitled');
    apply('add sheet', (d) => void d.sheets.push(s));
    useUi.getState().set({ activeViewId: s.id });
  };
  const addViewport = (viewId: Id) => {
    if (!sheet) return;
    const v = findView(doc, viewId);
    if (!v) return;
    const { w, h } = sheetSize(sheet);
    const aw = w - MARGIN.l - MARGIN.r - 20,
      ah = h - MARGIN.t - MARGIN.b - TITLE_BLOCK.h - 20;
    const d = viewportDrawing(doc, { id: 'tmp', viewId, x: 0, y: 0, scale: 50 }, { tr: viewTr });
    const scale = d ? fitScale((d.bounds.maxX - d.bounds.minX) * 1.1, (d.bounds.maxY - d.bounds.minY) * 1.1, aw, ah) : 50;
    const id = newId('vp');
    editSheet('add viewport', (s) => void s.viewports.push({ id, viewId, x: MARGIN.l + aw / 2 + 10, y: MARGIN.t + ah / 2 + 10, scale }));
    setSelVp(id);
  };

  const hitBox = (p: Vec2) => {
    if (!composed) return null;
    const y = composed.h - p.y;
    return [...composed.boxes].reverse().find((b) => p.x >= b.x && p.x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null;
  };
  const viewTool = {
    cursor: drag.current ? 'grabbing' : 'default',
    down: (p: Vec2) => {
      const b = hitBox(p);
      setSelVp(b?.id ?? null);
      if (b && sheet) {
        const v = sheet.viewports.find((x) => x.id === b.id)!;
        drag.current = { id: b.id, start: p, x: v.x, y: v.y };
        useDoc.getState().begin('move viewport');
        return true;
      }
      return false;
    },
    move: (p: Vec2) => {
      const d = drag.current;
      if (!d) return;
      const nx = Math.round(d.x + (p.x - d.start.x));
      const ny = Math.round(d.y - (p.y - d.start.y));
      editSheet('move viewport', (s) => {
        const v = s.viewports.find((x) => x.id === d.id);
        if (v) {
          v.x = nx;
          v.y = ny;
        }
      });
    },
    up: () => {
      if (drag.current) useDoc.getState().commit();
      drag.current = null;
    },
  };

  const selected = sheet?.viewports.find((v) => v.id === selVp);
  const box = composed?.boxes.find((b) => b.id === selVp);
  const cam = useUi((s) => s.camera);
  const overlay =
    box && composed ? (
      <OvPoly
        pts={[
          { x: box.x, y: composed.h - box.y },
          { x: box.x + box.w, y: composed.h - box.y },
          { x: box.x + box.w, y: composed.h - box.y - box.h },
          { x: box.x, y: composed.h - box.y - box.h },
        ].map((q) => toScreen(cam, q))}
        dash="5 4"
      />
    ) : null;
  const choices = viewChoices(doc);

  return (
    <div className={styles.page}>
      <aside className={styles.list}>
        <div className={styles.listHead}>{t('view.sheets')}</div>
        {doc.sheets.map((s) => (
          <button key={s.id} className={styles.item} aria-current={s.id === sheet?.id} onClick={() => useUi.getState().set({ activeViewId: s.id })}>
            <span className={styles.itemName}>
              {s.number} {s.name}
            </span>
          </button>
        ))}
        {doc.sheets.length === 0 && <p className={styles.empty}>{t('sheet.none')}</p>}
        <div className={styles.create}>
          <button className="btn" onClick={addSheet}>
            ＋ {t('sheet.add')}
          </button>
        </div>
        {sheet && (
          <div className={sstyles.props}>
            <label>
              <span>{t('sheet.tb.number')}</span>
              <input className="input" value={sheet.number} onChange={(e) => editSheet('sheet number', (s) => void (s.number = e.target.value))} />
            </label>
            <label>
              <span>{t('sheet.tb.sheetName')}</span>
              <input className="input" value={sheet.name} onChange={(e) => editSheet('sheet name', (s) => void (s.name = e.target.value))} />
            </label>
            <div className={sstyles.row2}>
              <select className="select" value={sheet.paper} aria-label={t('sheet.paper')} onChange={(e) => editSheet('paper', (s) => void (s.paper = e.target.value as PaperSize))}>
                {PAPERS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <select className="select" value={sheet.orientation} aria-label={t('sheet.orientation')} onChange={(e) => editSheet('orientation', (s) => void (s.orientation = e.target.value as Sheet['orientation']))}>
                <option value="landscape">{t('sheet.landscape')}</option>
                <option value="portrait">{t('sheet.portrait')}</option>
              </select>
            </div>
            <details>
              <summary>{t('sheet.titleBlock')}</summary>
              {TITLE_FIELDS.map((k) => (
                <label key={k}>
                  <span>{t(`sheet.tb.${k}`)}</span>
                  <input className="input" value={sheet.titleBlock[k] ?? ''} placeholder={k === 'project' ? doc.name : ''} onChange={(e) => editSheet('title block', (s) => void (s.titleBlock[k] = e.target.value))} />
                </label>
              ))}
            </details>
            <select className="select" value="" onChange={(e) => e.target.value && addViewport(e.target.value)} aria-label={t('sheet.addViewport')}>
              <option value="">＋ {t('sheet.addViewport')}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            {selected && (
              <div className={sstyles.vpBox}>
                <strong>{findView(doc, selected.viewId)?.name ?? '?'}</strong>
                <div className={sstyles.row2}>
                  <select className="select" value={selected.scale} aria-label={t('file.scale')} onChange={(e) => editSheet('viewport scale', (s) => void (s.viewports.find((v) => v.id === selected.id)!.scale = Number(e.target.value)))}>
                    {SHEET_SCALES.map((k) => (
                      <option key={k} value={k}>
                        1:{k}
                      </option>
                    ))}
                  </select>
                  <button className="btn btn-danger" onClick={() => editSheet('delete viewport', (s) => void (s.viewports = s.viewports.filter((v) => v.id !== selected.id)))}>
                    {t('common.delete')}
                  </button>
                </div>
              </div>
            )}
            <div className={sstyles.actions}>
              <button className="btn btn-primary" onClick={() => setPdf(true)}>
                ⤓ PDF
              </button>
              <button className="btn" onClick={() => void exportSheetSvg(doc, sheet)}>
                ⤓ SVG
              </button>
              <button className="btn btn-ghost" onClick={fit}>
                {t('view.fit')}
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  apply('delete sheet', (d) => void (d.sheets = d.sheets.filter((s) => s.id !== sheet.id)));
                  useUi.getState().set({ activeViewId: null });
                }}
              >
                {t('sheet.delete')}
              </button>
            </div>
          </div>
        )}
      </aside>
      <div className={styles.canvas}>
        {sheet && composed ? <SvgCanvas prims={prims} scale={1} paper interactive={false} viewTool={viewTool} overlay={overlay} /> : <div className={styles.emptyCanvas}>{t('sheet.empty')}</div>}
      </div>
      {pdf && <PdfDialog sheets={doc.sheets} onClose={() => setPdf(false)} />}
    </div>
  );
}

registerView('sheets', SheetsPage);
enableViewTabs(['sheets']);
