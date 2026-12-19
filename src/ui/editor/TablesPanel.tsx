import { useDeferredValue, useMemo, useState } from 'react';
import type { MepKind, Project } from '../../core/model/types';
import { boqTable, electricalSchedule, furnitureSchedule, openingSchedule, roomSchedule, type Table } from '../../core/boq';
import { toCsv } from '../../core/io/csv';
import { buildLegend } from '../../core/mep/symbols';
import { renderPrimsSvg, SCREEN_COLORS } from '../../core/io/svgRender';
import { primsBounds } from '../../core/projection/prim';
import { apply, useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { useLang, useT, t as tt } from '../../i18n';
import { registerLeftTab } from './LeftPanel';
import { registerCommand } from './commandRegistry';
import { downloadBlob } from '../../io/files';
import { useAppSettings } from '../../state/appSettings';
import { zoomToSelection } from './keyboard';
import { Section } from './Section';
import styles from './TablesPanel.module.css';

type TabId = Table['id'];
const TABS: TabId[] = ['rooms', 'openings', 'furniture', 'electrical', 'boq'];
const kindLabel = (k: MepKind) => tt(`mepKind.${k}` as never);

export function buildTable(doc: Project, id: TabId, lang: 'th' | 'en'): Table {
  switch (id) {
    case 'rooms':
      return roomSchedule(doc, lang);
    case 'openings':
      return openingSchedule(doc, lang);
    case 'furniture':
      return furnitureSchedule(doc, lang);
    case 'electrical':
      return electricalSchedule(doc, lang, kindLabel);
    case 'boq':
      return boqTable(doc, lang);
  }
}

export function tableCsv(tb: Table, lang: 'th' | 'en'): string {
  return toCsv(
    tb.columns.map((c) => c.label[lang]),
    tb.rows,
  );
}

export function exportTableCsv(doc: Project, id: TabId, lang: 'th' | 'en'): void {
  const tb = buildTable(doc, id, lang);
  const safe = doc.name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'quickplan';
  downloadBlob(new Blob([tableCsv(tb, lang)], { type: 'text/csv;charset=utf-8' }), `${safe}-${id}.csv`);
}

function Legend({ doc }: { doc: Project }) {
  const t = useT();
  const kinds = new Set(doc.levels.flatMap((l) => l.mep.map((m) => m.kind)));
  if (!kinds.size) return null;
  const scale = 50;
  const lg = buildLegend(kinds, kindLabel, scale);
  const b = primsBounds(lg.prims, scale);
  // legend is laid out y-down; draw with a y-down style
  const svg = renderPrimsSvg(lg.prims, {
    lwToUnits: (lw) => lw * scale,
    dashUnit: scale,
    hatchUnit: scale,
    textUnit: scale,
    colors: SCREEN_COLORS,
    idPrefix: 'legend',
    fontFamily: 'Sarabun, "Noto Sans Thai", sans-serif',
    yUp: false,
  });
  const pad = 2 * scale;
  return (
    <Section title={t('mep.legend')}>
      <svg className={styles.legend} viewBox={`${b.minX - pad} ${b.minY - pad} ${b.maxX - b.minX + 2 * pad} ${b.maxY - b.minY + 2 * pad}`} style={{ aspectRatio: `${b.maxX - b.minX + 2 * pad} / ${b.maxY - b.minY + 2 * pad}` }}>
        <defs dangerouslySetInnerHTML={{ __html: svg.defs }} />
        <g dangerouslySetInnerHTML={{ __html: svg.body }} />
      </svg>
    </Section>
  );
}

function BoqSettingsBox() {
  const t = useT();
  const b = useDoc((s) => s.doc!.settings.boq);
  const field = (k: keyof typeof b, label: string, step: number) => (
    <label className={styles.setting}>
      <span>{label}</span>
      <input
        className="input"
        type="number"
        step={step}
        value={b[k]}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= 0) apply('boq setting', (d) => void (d.settings.boq[k] = v));
        }}
      />
    </label>
  );
  return (
    <Section title={t('boq.settings')} defaultOpen={false}>
      {field('tileWaste', t('boq.tileWaste'), 0.01)}
      {field('tileWasteDiagonal', t('boq.tileWasteDiag'), 0.01)}
      {field('wallpaperRollW', t('boq.rollW'), 10)}
      {field('wallpaperRollL', t('boq.rollL'), 100)}
      {field('wallpaperEfficiency', t('boq.efficiency'), 0.01)}
      {field('curtainFullness', t('boq.fullness'), 0.1)}
      {field('curtainSideExtension', t('boq.sideExt'), 10)}
    </Section>
  );
}

function TablesTab() {
  const t = useT();
  const lang = useLang();
  const doc = useDoc((s) => s.doc);
  const deferred = useDeferredValue(doc);
  const [tab, setTab] = useState<TabId>('rooms');
  const sel = useUi((s) => s.selection);
  const tb = useMemo(() => (deferred ? buildTable(deferred, tab, lang) : null), [deferred, tab, lang]);
  if (!doc || !tb) return null;
  return (
    <div className={styles.panel}>
      <div className={styles.tabs} role="tablist">
        {TABS.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={styles.tab} onClick={() => setTab(id)}>
            {t(`tables.${id}` as never)}
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <strong>{tb.title[lang]}</strong>
        <button type="button" className="btn" onClick={() => exportTableCsv(doc, tab, lang)}>
          ⤓ CSV
        </button>
      </div>
      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              {tb.columns.map((c) => (
                <th key={c.key} className={c.num ? styles.num : ''}>
                  {c.label[lang]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tb.rows.map((r, i) => {
              const id = tb.ids?.[i];
              return (
                <tr
                  key={i}
                  className={`${id ? styles.clickable : ''} ${id && sel.includes(id) ? styles.selected : ''}`}
                  onClick={() => {
                    if (!id) return;
                    useUi.getState().select([id]);
                    requestAnimationFrame(() => zoomToSelection());
                  }}
                >
                  {r.map((v, j) => (
                    <td key={j} className={tb.columns[j]?.num ? styles.num : ''}>
                      {typeof v === 'number' ? v.toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { maximumFractionDigits: 2 }) : v}
                    </td>
                  ))}
                </tr>
              );
            })}
            {tb.rows.length === 0 && (
              <tr>
                <td colSpan={tb.columns.length} className="muted">
                  {t('tables.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {tab === 'electrical' && <Legend doc={doc} />}
      {tab === 'boq' && (
        <>
          <p className={styles.note}>{t('boq.note')}</p>
          <BoqSettingsBox />
        </>
      )}
    </div>
  );
}
registerLeftTab('tables', TablesTab);

for (const id of TABS)
  registerCommand({
    id: `tables.csv.${id}`,
    label: `tables.csv.${id}` as never,
    keywords: 'csv export excel schedule boq',
    run: () => {
      const doc = useDoc.getState().doc;
      if (doc) exportTableCsv(doc, id, useAppSettings.getState().lang);
    },
  });
