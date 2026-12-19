import { useEffect, useMemo, useState } from 'react';
import type { Annotation, Id, Vec2, ViewDef, ViewStyle } from '../core/model/types';
import { useDoc, apply } from '../state/docStore';
import { useUi, fitBounds, type ViewTab } from '../state/uiStore';
import { hiddenLayerCodes } from '../state/selectors';
import { buildViewDrawing, rcpViewFor } from '../core/projection/views';
import type { Prim2D } from '../core/projection/prim';
import { SvgCanvas } from '../render/SvgCanvas';
import { OvLine, TempDim } from '../render/overlay';
import { useT } from '../i18n';
import { viewTr } from '../ui/viewTr';
import { useAppSettings } from '../state/appSettings';
import { registerView } from '../ui/editor/editorRegistry';
import { enableViewTabs } from '../ui/editor/TopBar';
import { newId } from '../core/model/ids';
import { formatLength } from '../core/units/format';
import { activeLevel } from '../state/commands';
import { createExteriorElevations, createInteriorElevations, createIsoOfLevel, createOrtho3OfSelection } from '../tools/views/viewSupport';
import { switchTool } from '../tools/ToolManager';
import styles from './ViewsPage.module.css';

const KINDS: Record<string, ViewDef['kind'][]> = {
  elevations: ['elevation'],
  sections: ['section'],
  ortho3: ['ortho3', 'iso'],
  rcp: ['rcp'],
};

/** Snap a model point to the nearest drawn vertex within `px` screen pixels. */
function snapToPrims(prims: Prim2D[], p: Vec2, zoom: number, px = 10): Vec2 {
  let best: Vec2 = p;
  let bd = px / zoom;
  const test = (q: Vec2) => {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) {
      bd = d;
      best = q;
    }
  };
  for (const q of prims) {
    if (q.t === 'line') {
      test(q.a);
      test(q.b);
    } else if (q.t === 'polygon') for (const r of q.rings) r.forEach(test);
    else if (q.t === 'polyline') q.pts.forEach(test);
  }
  return best;
}

function StyleBar({ view, onChange }: { view: ViewDef; onChange: (f: (v: ViewDef) => void) => void }) {
  const t = useT();
  const st = view.style;
  const setStyle = (patch: Partial<ViewStyle>) => onChange((v) => void Object.assign(v.style, patch));
  return (
    <div className={styles.bar} role="toolbar" aria-label={t('view.options')}>
      <label>
        {t('file.scale')}
        <select className="select" value={view.scale} onChange={(e) => onChange((v) => void (v.scale = Number(e.target.value)))}>
          {[10, 20, 25, 50, 75, 100, 200].map((s) => (
            <option key={s} value={s}>
              1:{s}
            </option>
          ))}
        </select>
      </label>
      {view.kind !== 'rcp' && (
        <>
          <label>
            {t('view.mode')}
            <select className="select" value={st.mode} onChange={(e) => setStyle({ mode: e.target.value as ViewStyle['mode'] })}>
              <option value="line">{t('view.mode.line')}</option>
              <option value="shaded">{t('view.mode.shaded')}</option>
            </select>
          </label>
          <label>
            {t('view.hidden')}
            <select className="select" value={st.hiddenLines} onChange={(e) => setStyle({ hiddenLines: e.target.value as ViewStyle['hiddenLines'] })}>
              <option value="hide">{t('view.hidden.hide')}</option>
              <option value="dashed">{t('view.hidden.dashed')}</option>
              <option value="show">{t('view.hidden.show')}</option>
            </select>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={st.autoAnnotate} onChange={(e) => setStyle({ autoAnnotate: e.target.checked })} /> {t('view.autoAnnotate')}
          </label>
        </>
      )}
      <label className={styles.check}>
        <input type="checkbox" checked={st.showHatch} onChange={(e) => setStyle({ showHatch: e.target.checked })} /> {t('view.hatch')}
      </label>
      {view.kind === 'ortho3' && (
        <>
          <label>
            {t('view.projection')}
            <select className="select" value={view.projection} onChange={(e) => onChange((v) => void ((v as typeof view).projection = e.target.value as 'first' | 'third'))}>
              <option value="first">{t('ortho.firstAngle')}</option>
              <option value="third">{t('ortho.thirdAngle')}</option>
            </select>
          </label>
          <label>
            {t('view.front')}
            <select className="select" value={((Math.round(view.frontAngle) % 360) + 360) % 360} onChange={(e) => onChange((v) => void ((v as typeof view).frontAngle = Number(e.target.value)))}>
              <option value={90}>{t('view.lookN')}</option>
              <option value={0}>{t('view.lookE')}</option>
              <option value={270}>{t('view.lookS')}</option>
              <option value={180}>{t('view.lookW')}</option>
            </select>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={view.projectionLines} onChange={(e) => onChange((v) => void ((v as typeof view).projectionLines = e.target.checked))} /> {t('view.projLines')}
          </label>
        </>
      )}
      {view.kind === 'iso' && (
        <label>
          {t('view.rotate')}
          <select className="select" value={view.angle} onChange={(e) => onChange((v) => void ((v as typeof view).angle = Number(e.target.value)))}>
            {[0, 90, 180, 270].map((a) => (
              <option key={a} value={a}>
                {a}°
              </option>
            ))}
          </select>
        </label>
      )}
      {view.kind === 'section' && (
        <button className="btn btn-ghost" onClick={() => onChange((v) => void ((v as typeof view).look = view.look === 'left' ? 'right' : 'left'))}>
          {t('view.flipLook')}
        </button>
      )}
    </div>
  );
}

export function ViewsPage({ tab }: { tab: ViewTab }) {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  const readOnly = useDoc((s) => s.readOnly);
  const activeId = useUi((s) => s.activeViewId);
  const levelId = useUi((s) => s.levelId);
  const vp = useUi((s) => s.viewport);
  const zoom = useUi((s) => s.camera.zoom);
  const lang = useAppSettings((s) => s.lang);
  const [dimMode, setDimMode] = useState(false);
  const [dimA, setDimA] = useState<Vec2 | null>(null);
  const [cur, setCur] = useState<Vec2 | null>(null);
  const [renaming, setRenaming] = useState<Id | null>(null);
  const level = doc.levels.find((l) => l.id === levelId) ?? doc.levels[0];

  const list = useMemo(() => {
    if (tab === 'rcp') return [doc.views.find((v) => v.kind === 'rcp' && v.levelId === level.id) ?? rcpViewFor(level)];
    return doc.views.filter((v) => KINDS[tab].includes(v.kind));
  }, [doc.views, tab, level]);
  const view = list.find((v) => v.id === activeId) ?? list[0];

  const hidden = useMemo(() => hiddenLayerCodes(doc), [doc]);
  const drawing = useMemo(() => (view ? buildViewDrawing(doc, view, { tr: viewTr, hiddenLayers: hidden }) : null), [doc, view, hidden, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // fit when the shown view changes
  const viewKey = view?.id;
  useEffect(() => {
    if (!drawing || !Number.isFinite(drawing.bounds.minX) || vp.w < 10) return;
    useUi.getState().setCamera(fitBounds(drawing.bounds, vp.w, vp.h));
    setDimA(null);
  }, [viewKey, vp.w > 10]); // eslint-disable-line react-hooks/exhaustive-deps

  const editView = (f: (v: ViewDef) => void) => {
    if (!view) return;
    apply('edit view', (d) => {
      let v = d.views.find((x) => x.id === view.id);
      if (!v) {
        d.views.push(structuredClone(view));
        v = d.views[d.views.length - 1];
      }
      f(v);
    });
  };

  const viewTool =
    dimMode && view && drawing && !readOnly
      ? {
          cursor: 'crosshair',
          move: (p: Vec2) => setCur(snapToPrims(drawing.prims, p, zoom)),
          down: (p: Vec2) => {
            const q = snapToPrims(drawing.prims, p, zoom);
            if (!dimA) {
              setDimA(q);
              return;
            }
            const horizontal = Math.abs(q.x - dimA.x) >= Math.abs(q.y - dimA.y);
            const off = 8 * view.scale;
            const a: Annotation = {
              id: newId('ann'),
              kind: 'dim-linear',
              a: { t: 'free', p: dimA },
              b: { t: 'free', p: q },
              dir: horizontal ? 'horizontal' : 'vertical',
              offset: horizontal ? -off : off,
              viewId: view.id,
            };
            if (!doc.views.some((v) => v.id === view.id)) editView(() => {});
            apply('view dimension', (d) => void d.levels[0].annotations.push(a));
            setDimA(null);
          },
        }
      : null;

  const myDims = view ? doc.levels.flatMap((l) => l.annotations.filter((a) => a.viewId === view.id)) : [];

  return (
    <div className={styles.page}>
      <aside className={styles.list} aria-label={t('view.list')}>
        <div className={styles.listHead}>{t(`view.${tab}` as 'view.elevations')}</div>
        {list.length === 0 && <p className={styles.empty}>{t(`view.empty.${tab}` as 'view.empty.elevations')}</p>}
        {list.map((v) =>
          renaming === v.id ? (
            <input
              key={v.id}
              className="input"
              autoFocus
              defaultValue={v.name}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                if (e.key === 'Escape') setRenaming(null);
              }}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name) apply('rename view', (d) => void (d.views.find((x) => x.id === v.id)!.name = name));
                setRenaming(null);
              }}
            />
          ) : (
            <div key={v.id} className={styles.item} aria-current={v.id === view?.id}>
              <button className={styles.itemName} onClick={() => useUi.getState().set({ activeViewId: v.id })} onDoubleClick={() => tab !== 'rcp' && setRenaming(v.id)} title={v.name}>
                {'tag' in v && v.tag ? <b>{v.tag}</b> : null} {v.name}
              </button>
              {tab !== 'rcp' && !readOnly && (
                <button
                  className="btn btn-ghost btn-icon"
                  aria-label={t('common.delete')}
                  onClick={() =>
                    apply('delete view', (d) => {
                      d.views = d.views.filter((x) => x.id !== v.id);
                      for (const l of d.levels) l.annotations = l.annotations.filter((a) => a.viewId !== v.id);
                    })
                  }
                >
                  ✕
                </button>
              )}
            </div>
          ),
        )}
        {!readOnly && (
          <div className={styles.create}>
            {tab === 'elevations' && (
              <>
                {activeLevel(doc).rooms.map((r) => (
                  <button key={r.id} className="btn btn-ghost" onClick={() => createInteriorElevations(r.id)}>
                    + {t('view.interiorOf', { room: r.name })}
                  </button>
                ))}
                <button className="btn btn-ghost" onClick={createExteriorElevations}>
                  + {t('view.cmd.exterior')}
                </button>
              </>
            )}
            {tab === 'sections' && (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  useUi.getState().set({ viewTab: 'plan' });
                  switchTool('section');
                }}
              >
                + {t('view.cmd.section')}
              </button>
            )}
            {tab === 'ortho3' && (
              <>
                <button className="btn btn-ghost" onClick={() => (useUi.getState().selection.length ? createOrtho3OfSelection() : useUi.getState().toast(t('view.selectItemsFirst'), 'error'))}>
                  + {t('view.cmd.ortho3')}
                </button>
                <button className="btn btn-ghost" onClick={createIsoOfLevel}>
                  + {t('view.cmd.iso')}
                </button>
              </>
            )}
          </div>
        )}
      </aside>
      <div className={styles.canvas}>
        {view && drawing ? (
          <>
            <SvgCanvas
              prims={drawing.prims}
              scale={view.scale}
              interactive={false}
              viewTool={viewTool}
              overlay={
                dimMode && dimA && cur ? (
                  <g pointerEvents="none">
                    <OvLine a={dimA} b={cur} color="var(--accent)" dash="6 3" />
                    <TempDim a={dimA} b={cur} color="var(--accent)" text={formatLength(Math.max(Math.abs(cur.x - dimA.x), Math.abs(cur.y - dimA.y)), doc.settings.displayUnit, undefined, true)} />
                  </g>
                ) : null
              }
            />
            <div className={styles.top}>
              <StyleBar view={view} onChange={editView} />
              {!readOnly && (
                <div className={styles.bar}>
                  <button className="btn btn-ghost" aria-pressed={dimMode} onClick={() => (setDimMode(!dimMode), setDimA(null))} title={t('view.dimHint')}>
                    ↔ {t('tool.dimension')}
                  </button>
                  {myDims.length > 0 && (
                    <button className="btn btn-ghost" onClick={() => apply('clear view dims', (d) => d.levels.forEach((l) => (l.annotations = l.annotations.filter((a) => a.viewId !== view.id))))}>
                      {t('view.clearDims', { n: myDims.length })}
                    </button>
                  )}
                  <button className="btn btn-ghost" onClick={() => drawing && useUi.getState().setCamera(fitBounds(drawing.bounds, vp.w, vp.h))}>
                    {t('view.fit')}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className={styles.emptyCanvas}>{t(`view.empty.${tab}` as 'view.empty.elevations')}</div>
        )}
      </div>
    </div>
  );
}

for (const tab of ['rcp', 'elevations', 'sections', 'ortho3'] as const) registerView(tab, () => <ViewsPage tab={tab} />);
enableViewTabs(['rcp', 'elevations', 'sections', 'ortho3']);
