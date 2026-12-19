import type { ComponentType } from 'react';
import { useUi, type LeftTab } from '../../state/uiStore';
import { useDoc } from '../../state/docStore';
import { useT } from '../../i18n';
import { ctx } from '../../tools/ctx';
import { resolveRooms } from '../../core/geometry/rooms';
import styles from './Editor.module.css';

const tabPanels = new Map<LeftTab, ComponentType>();
export function registerLeftTab(tab: LeftTab, c: ComponentType): void {
  tabPanels.set(tab, c);
}

let objectSections: ComponentType[] = [];
/** Extra sections under the Objects tree (layers list, etc.). */
export function registerObjectsSection(c: ComponentType): void {
  objectSections = [...objectSections, c];
}

function ObjectsTab() {
  const t = useT();
  const doc = useDoc((s) => s.doc)!;
  const sel = useUi((s) => s.selection);
  const select = useUi((s) => s.select);
  useUi((s) => s.levelId);
  const lvl = ctx.level();
  const rooms = resolveRooms(lvl);
  const row = (id: string, label: string, depth = 1) => (
    <li key={id}>
      <button
        className={styles.treeRow}
        style={{ paddingLeft: 8 + depth * 14 }}
        aria-pressed={sel.includes(id)}
        onClick={(e) => select([id], e.shiftKey)}
      >
        {label}
      </button>
    </li>
  );
  void doc;
  return (
    <div className={styles.leftScroll}>
      <ul className={styles.tree}>
        <li className={styles.treeHead}>▾ {lvl.name}</li>
        {rooms.map((r) => row(r.room.id, `▪ ${r.room.name} · ${(r.area / 1e6).toFixed(2)} m²`))}
        {lvl.walls.length > 0 && <li className={styles.treeSub}>{t('entity.wall')} ({lvl.walls.length})</li>}
        {lvl.walls.slice(0, 200).map((w, i) => row(w.id, `${t('entity.wall')} ${i + 1} · ${w.thickness}`, 2))}
      </ul>
      {objectSections.map((C, i) => (
        <C key={i} />
      ))}
    </div>
  );
}
registerLeftTab('objects', ObjectsTab);

export function LeftPanel() {
  const t = useT();
  const tab = useUi((s) => s.leftTab);
  const set = useUi((s) => s.set);
  const tabs: LeftTab[] = ['objects', 'library', 'checks', 'tables'];
  const P = tabPanels.get(tab);
  return (
    <aside className={styles.left}>
      <div className={styles.leftTabs} role="tablist">
        {tabs.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={styles.leftTab} disabled={!tabPanels.has(k)} onClick={() => set({ leftTab: k })}>
            {t(`left.${k}`)}
          </button>
        ))}
      </div>
      {P ? <P /> : null}
    </aside>
  );
}
