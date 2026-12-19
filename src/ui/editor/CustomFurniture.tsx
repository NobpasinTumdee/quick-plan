import { useMemo, useState } from 'react';
import type { CatalogCategory, CustomItemDef, SolidTemplate } from '../../core/model/types';
import { apply, useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { useLocalName, useT, t as tt } from '../../i18n';
import { Dialog } from '../dialogs/Dialog';
import { newCustomItem, validateCustom, templateSolids, packQplib, unpackQplib, mergeLibrary, libraryFromProject} from '../../core/catalog/custom';
import { newId } from '../../core/model/ids';
import { downloadBlob } from '../../io/files';
import { MATERIAL_IDS } from '../../catalog/materials';
import styles from './CustomFurniture.module.css';

const CATS: CatalogCategory[] = ['storage', 'table', 'seating', 'bed', 'decor', 'kitchen', 'appliance', 'sanitary', 'bath-accessory', 'laundry', 'kids', 'outdoor'];

/** Front (x–z) and top (x–y) preview of the boxes, as a tiny SVG. */
function Preview({ def }: { def: CustomItemDef }) {
  const solids = useMemo(() => {
    try {
      return templateSolids(def.solids, { w: def.defaults.w, d: def.defaults.d, h: def.defaults.h, params: {}, materials: {} });
    } catch {
      return [];
    }
  }, [def]);
  const doc = useDoc((s) => s.doc)!;
  const color = (id: string) => doc.materials.find((m) => m.id === id)?.color ?? '#ccc';
  const W = def.defaults.w,
    D = def.defaults.d,
    H = def.defaults.h;
  const pad = Math.max(W, D, H) * 0.08;
  const vbW = W + pad * 3 + W,
    vbH = Math.max(H, D) + pad * 2;
  return (
    <svg className={styles.preview} viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`} role="img" aria-label={tt('custom.preview')}>
      {/* front view: x right, z up */}
      {solids.map((s, i) =>
        s.kind === 'box' ? <rect key={`f${i}`} x={s.min.x + W / 2} y={H - s.max.z} width={s.max.x - s.min.x} height={s.max.z - s.min.z} fill={color(s.materialId)} stroke="#333" strokeWidth={Math.max(W, H) / 250} /> : null,
      )}
      {/* top view, to the right */}
      <g transform={`translate(${W + pad * 2} 0)`}>
        {solids.map((s, i) =>
          s.kind === 'box' ? <rect key={`t${i}`} x={s.min.x + W / 2} y={D / 2 - s.max.y} width={s.max.x - s.min.x} height={s.max.y - s.min.y} fill={color(s.materialId)} fillOpacity={0.6} stroke="#333" strokeWidth={Math.max(W, H) / 250} /> : null,
        )}
      </g>
    </svg>
  );
}

function Editor({ initial, onClose }: { initial: CustomItemDef; onClose: () => void }) {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  const [def, setDef] = useState<CustomItemDef>(structuredClone(initial));
  const err = validateCustom(def);
  const set = (f: (d: CustomItemDef) => void) =>
    setDef((d) => {
      const c = structuredClone(d);
      f(c);
      return c;
    });
  const setSolid = (i: number, f: (s: SolidTemplate) => void) => set((d) => f(d.solids[i]));
  const save = () => {
    apply('save custom furniture', (d) => {
      const i = d.customCatalog.findIndex((x) => x.id === def.id);
      if (i >= 0) d.customCatalog[i] = def;
      else d.customCatalog.push(def);
      // placed copies pick up the new shape (item caches are keyed by item object)
      for (const l of d.levels) l.items = l.items.map((it) => (it.catalogId === def.id ? { ...it } : it));
    });
    onClose();
  };
  const mats = doc.materials.filter((m) => m.category !== 'wall' && m.category !== 'ceiling');
  const exprInput = (i: number, which: 'min' | 'max', k: 0 | 1 | 2) => (
    <input className={`input ${styles.expr}`} value={def.solids[i][which][k]} aria-label={`${which} ${'xyz'[k]}`} onChange={(e) => setSolid(i, (s) => void (s[which][k] = e.target.value))} />
  );
  return (
    <Dialog
      title={t('custom.edit')}
      wide
      onClose={onClose}
      footer={
        <>
          <span className={err ? styles.err : styles.ok}>{err ? `⚠ ${err}` : `✓ ${t('custom.valid')}`}</span>
          <button className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" disabled={!!err} onClick={save}>
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className={styles.grid2}>
        <label>
          <span>{t('custom.nameTh')}</span>
          <input className="input" value={def.name.th} onChange={(e) => set((d) => void (d.name.th = e.target.value))} />
        </label>
        <label>
          <span>{t('custom.nameEn')}</span>
          <input className="input" value={def.name.en} onChange={(e) => set((d) => void (d.name.en = e.target.value))} />
        </label>
        <label>
          <span>{t('custom.category')}</span>
          <select className="select" value={def.category} onChange={(e) => set((d) => void (d.category = e.target.value as CatalogCategory))}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {t(`ccat.${c}` as never)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t('custom.mount')}</span>
          <select className="select" value={def.mount} onChange={(e) => set((d) => void (d.mount = e.target.value as CustomItemDef['mount']))}>
            {(['floor', 'wall', 'ceiling'] as const).map((m) => (
              <option key={m} value={m}>
                {t(`custom.mount.${m}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.grid3}>
        {(['w', 'd', 'h'] as const).map((k) => (
          <label key={k}>
            <span>{t(`custom.dim.${k}`)} (mm)</span>
            <input className="input" type="number" min={10} value={def.defaults[k]} onChange={(e) => set((d) => void (d.defaults[k] = Math.max(10, Number(e.target.value) || 10)))} />
          </label>
        ))}
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={def.snapToWall} onChange={(e) => set((d) => void (d.snapToWall = e.target.checked))} /> {t('custom.snapToWall')}
      </label>
      <h4 className={styles.h}>{t('custom.solids')}</h4>
      <p className={styles.help}>{t('custom.exprHelp')}</p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t('custom.part')}</th>
            <th>{t('custom.material')}</th>
            <th>min x</th>
            <th>min y</th>
            <th>min z</th>
            <th>max x</th>
            <th>max y</th>
            <th>max z</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {def.solids.map((s, i) => (
            <tr key={i}>
              <td>
                <input className={`input ${styles.part}`} value={s.part} onChange={(e) => setSolid(i, (x) => void (x.part = e.target.value.replace(/\s+/g, '-') || 'part'))} />
              </td>
              <td>
                <select className="select" value={s.materialId} onChange={(e) => setSolid(i, (x) => void (x.materialId = e.target.value))}>
                  {mats.map((m) => (
                    <option key={m.id} value={m.id}>
                      {ln(m.name)}
                    </option>
                  ))}
                </select>
              </td>
              <td>{exprInput(i, 'min', 0)}</td>
              <td>{exprInput(i, 'min', 1)}</td>
              <td>{exprInput(i, 'min', 2)}</td>
              <td>{exprInput(i, 'max', 0)}</td>
              <td>{exprInput(i, 'max', 1)}</td>
              <td>{exprInput(i, 'max', 2)}</td>
              <td>
                <button className="btn btn-ghost btn-icon" aria-label={t('common.delete')} disabled={def.solids.length < 2} onClick={() => set((d) => void d.solids.splice(i, 1))}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="btn" onClick={() => set((d) => void d.solids.push({ kind: 'box', part: `part${d.solids.length + 1}`, min: ['-w/2', '-d/2', '0'], max: ['w/2', 'd/2', 'h'], materialId: d.solids[0]?.materialId ?? 'mat-wood-light' }))}>
        ＋ {t('custom.addBox')}
      </button>
      {!err && <Preview def={def} />}
    </Dialog>
  );
}

export function CustomLibraryBar() {
  const t = useT();
  const ln = useLocalName();
  const doc = useDoc((s) => s.doc)!;
  const [editing, setEditing] = useState<CustomItemDef | null>(null);
  const exportLib = () => {
    const lib = libraryFromProject(doc, MATERIAL_IDS);
    const name = doc.name.replace(/[\\/:*?"<>|]+/g, '_') || 'quickplan';
    downloadBlob(new Blob([packQplib(lib, doc.name) as BlobPart], { type: 'application/zip' }), `${name}.qplib`);
  };
  const importLib = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.qplib,.json';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        const lib = unpackQplib(new Uint8Array(await f.arrayBuffer()));
        let n = 0;
        apply('import library', (d) => void (n = mergeLibrary(d, lib)));
        useUi.getState().toast(tt('custom.imported', { n }), 'success');
      } catch (e) {
        useUi.getState().toast(tt('custom.importError', { detail: (e as Error).message }), 'error');
      }
    };
    inp.click();
  };
  return (
    <div className={styles.bar}>
      <div className={styles.barRow}>
        <button className="btn" onClick={() => setEditing(newCustomItem(newId('custom'), { th: tt('custom.newName'), en: 'Custom item' }))}>
          ＋ {t('custom.new')}
        </button>
        <button className="btn btn-ghost" onClick={importLib} title={t('custom.importTip')}>
          ⤒ .qplib
        </button>
        <button className="btn btn-ghost" disabled={!doc.customCatalog.length} onClick={exportLib} title={t('custom.exportTip')}>
          ⤓ .qplib
        </button>
      </div>
      {doc.customCatalog.length > 0 && (
        <ul className={styles.list}>
          {doc.customCatalog.map((c) => (
            <li key={c.id}>
              <span>{ln(c.name)}</span>
              <button className="btn btn-ghost btn-icon" aria-label={t('custom.edit')} onClick={() => setEditing(c)}>
                ✎
              </button>
              <button
                className="btn btn-ghost btn-icon"
                aria-label={t('common.delete')}
                disabled={doc.levels.some((l) => l.items.some((it) => it.catalogId === c.id))}
                title={doc.levels.some((l) => l.items.some((it) => it.catalogId === c.id)) ? t('custom.inUse') : t('common.delete')}
                onClick={() => apply('delete custom furniture', (d) => void (d.customCatalog = d.customCatalog.filter((x) => x.id !== c.id)))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && <Editor initial={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

