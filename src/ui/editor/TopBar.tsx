import type { ReactNode } from 'react';
import { useDoc } from '../../state/docStore';
import { useUi, type ViewTab } from '../../state/uiStore';
import { useT } from '../../i18n';
import { navigate } from '../../app/router';
import { LangButton, ThemeButton } from '../ThemeButton';
import styles from './Editor.module.css';

const TABS: ViewTab[] = ['plan', 'rcp', 'elevations', 'sections', 'ortho3', '3d', 'sheets'];

let enabledTabs = new Set<ViewTab>(['plan']);
export function enableViewTabs(tabs: ViewTab[]): void {
  enabledTabs = new Set([...enabledTabs, ...tabs]);
}
let topExtras: (() => ReactNode)[] = [];
export function registerTopBarExtra(f: () => ReactNode): void {
  topExtras = [...topExtras, f];
}

export function TopBar() {
  const t = useT();
  const doc = useDoc((s) => s.doc);
  const canUndo = useDoc((s) => s.past.length > 0);
  const canRedo = useDoc((s) => s.future.length > 0);
  const undo = useDoc((s) => s.undo);
  const redo = useDoc((s) => s.redo);
  const apply = useDoc((s) => s.apply);
  const readOnly = useDoc((s) => s.readOnly);
  const levelId = useUi((s) => s.levelId);
  const tab = useUi((s) => s.viewTab);
  const set = useUi((s) => s.set);
  if (!doc) return null;
  return (
    <header className={styles.topbar}>
      <button className="btn btn-ghost btn-icon" title={t('editor.backToProjects')} aria-label={t('editor.backToProjects')} onClick={() => navigate({ name: 'home' })}>
        ≡
      </button>
      <strong className={styles.brand}>
        <img className={styles.brandLogo} src={`${import.meta.env.BASE_URL}logo-192.png`} alt="" width={24} height={24} />
        {t('app.name')}
      </strong>
      <input
        className={styles.projectName}
        defaultValue={doc.name}
        key={doc.name}
        aria-label={t('editor.projectName')}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (v && v !== doc.name) apply({ label: 'rename', run: (d) => void (d.name = v) });
        }}
      />
      <select
        className="select"
        aria-label={t('editor.level')}
        value={levelId ?? doc.levels[0].id}
        onChange={(e) => set({ levelId: e.target.value, selection: [] })}
      >
        {doc.levels.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <nav className={styles.tabs} aria-label={t('editor.views')}>
        {TABS.map((v, i) => (
          <button
            key={v}
            className={styles.tab}
            aria-pressed={tab === v}
            disabled={!enabledTabs.has(v)}
            title={`${t(`view.${v}`)} (Alt+${i + 1})`}
            onClick={() => set({ viewTab: v })}
          >
            {t(`view.${v}`)}
          </button>
        ))}
      </nav>
      <div className={styles.spacer} />
      {readOnly && <span className={styles.readOnly}>{t('editor.readOnly')}</span>}
      <button className="btn btn-ghost btn-icon" disabled={!canUndo} onClick={undo} title={t('editor.undo') + ' (Ctrl+Z)'} aria-label={t('editor.undo')}>
        ↶
      </button>
      <button className="btn btn-ghost btn-icon" disabled={!canRedo} onClick={redo} title={t('editor.redo') + ' (Ctrl+Shift+Z)'} aria-label={t('editor.redo')}>
        ↷
      </button>
      {topExtras.map((f, i) => (
        <span key={i}>{f()}</span>
      ))}
      <LangButton />
      <ThemeButton />
    </header>
  );
}
