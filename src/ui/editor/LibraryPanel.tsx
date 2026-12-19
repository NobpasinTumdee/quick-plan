import { useEffect, useMemo, useState } from 'react';
import type { CatalogItemDef, Item } from '../../core/model/types';
import { catalogList, CATEGORY_ORDER, searchCatalog } from '../../catalog';
import { useDoc, apply } from '../../state/docStore';
import { useUi, toModel } from '../../state/uiStore';
import { useLocalName, useT } from '../../i18n';
import { registerLeftTab } from './LeftPanel';
import { CustomLibraryBar } from './CustomFurniture';
import { switchTool } from '../../tools/ToolManager';
import { createItem, computePlacement, nextItemTag } from '../../core/model/itemFactory';
import { itemLocalSymbol, transformPrim } from '../../core/projection/planItems';
import { renderPrimsSvg, SCREEN_COLORS } from '../../core/io/svgRender';
import { primsBounds } from '../../core/projection/prim';
import { activeLevel } from '../../state/commands';
import { ctx } from '../../tools/ctx';
import styles from './Library.module.css';

const DND_TYPE = 'application/x-quickplan-catalog';

const previewCache = new Map<string, string>();
/** Small top-view thumbnail of the item's plan symbol (inline SVG markup). */
function previewSvg(def: CatalogItemDef): string {
  const c = previewCache.get(def.id);
  if (c) return c;
  const it: Item = createItem(def, { x: 0, y: 0 });
  const prims = itemLocalSymbol(it, null).map((p) => transformPrim(p, it));
  const b = primsBounds(prims.filter((p) => p.t !== 'text'), 50);
  const w = Math.max(1, b.maxX - b.minX),
    h = Math.max(1, b.maxY - b.minY);
  const pad = Math.max(w, h) * 0.08;
  const size = Math.max(w, h) + pad * 2;
  const k = 64 / size;
  const svg = renderPrimsSvg(prims, {
    lwToUnits: (lw) => (lw >= 0.18 ? 1.3 : 0.8) / k,
    dashUnit: 2 / k,
    hatchUnit: 1 / k,
    textUnit: 60,
    nonScaling: false,
    colors: SCREEN_COLORS,
    idPrefix: 'lib' + def.id,
    fontFamily: 'Sarabun, sans-serif',
    yUp: true,
  });
  const cx = (b.minX + b.maxX) / 2,
    cy = (b.minY + b.maxY) / 2;
  const out = `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><defs>${svg.defs}</defs><g transform="matrix(${k} 0 0 ${-k} ${32 - cx * k} ${32 + cy * k})">${svg.body}</g></svg>`;
  previewCache.set(def.id, out);
  return out;
}

export function LibraryPanel() {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  const current = useUi((s) => s.toolOptions.catalogId);
  const tool = useUi((s) => s.tool);
  const [q, setQ] = useState('');
  const list = useMemo(() => searchCatalog(catalogList(doc), q), [doc, q]);
  const groups = useMemo(() => {
    const m = new Map<string, CatalogItemDef[]>();
    for (const d of list) m.set(d.category, [...(m.get(d.category) ?? []), d]);
    return [...m.entries()].sort((a, b) => CATEGORY_ORDER.indexOf(a[0] as never) - CATEGORY_ORDER.indexOf(b[0] as never));
  }, [list]);

  const pick = (def: CatalogItemDef) => {
    useUi.getState().setToolOptions({ catalogId: def.id });
    switchTool('furniture');
  };

  return (
    <div className={styles.wrap}>
      <input className={`input ${styles.search}`} type="search" placeholder={t('library.search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('library.search')} />
      <div className={styles.scroll}>
        {groups.map(([cat, defs]) => (
          <section key={cat}>
            <h3 className={styles.cat}>{t(`ccat.${cat}` as never)}</h3>
            <div className={styles.grid}>
              {defs.map((d) => (
                <button
                  key={d.id}
                  className={styles.card}
                  aria-pressed={tool === 'furniture' && current === d.id}
                  title={`${ln(d.name)} · ${d.defaults.w}×${d.defaults.d}×${d.defaults.h}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DND_TYPE, d.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => pick(d)}
                >
                  <span className={styles.thumb} dangerouslySetInnerHTML={{ __html: previewSvg(d) }} />
                  <span className={styles.name}>{ln(d.name)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
        {!list.length && <p className="muted">{t('library.empty')}</p>}
      </div>
      <CustomLibraryBar />
    </div>
  );
}
registerLeftTab('library', LibraryPanel);

/** Drop a library card onto the plan canvas. */
function dropOnCanvas(e: DragEvent) {
  const id = e.dataTransfer?.getData(DND_TYPE);
  if (!id) return;
  const svg = (e.target as Element | null)?.closest?.('[data-canvas-root]')?.querySelector('svg');
  if (!svg) return;
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  const p = toModel(useUi.getState().camera, { x: e.clientX - r.left, y: e.clientY - r.top });
  const doc = useDoc.getState().doc;
  const def = doc ? catalogList(doc).find((d) => d.id === id) : undefined;
  if (!def) return;
  const it = createItem(def, p);
  const pl = computePlacement(ctx.level(), it, def, p, 300, e.ctrlKey);
  Object.assign(it, { x: pl.x, y: pl.y, z: pl.z, rotation: pl.rotation, hostId: pl.hostId });
  apply(`add ${def.id}`, (d) => {
    if (def.tagPrefix) it.tag = nextItemTag(d.levels, def.tagPrefix);
    activeLevel(d).items.push(it);
  });
  switchTool('select');
  useUi.getState().select([it.id]);
}

function useCanvasDrop() {
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes(DND_TYPE) && (e.target as Element | null)?.closest?.('[data-canvas-root]')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    };
    document.addEventListener('dragover', over);
    document.addEventListener('drop', dropOnCanvas);
    return () => {
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', dropOnCanvas);
    };
  }, []);
}

export function CanvasDropTarget() {
  useCanvasDrop();
  return null;
}
