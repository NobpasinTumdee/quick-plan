import { useEffect, useState, type ComponentType } from 'react';
import { useDoc } from '../../state/docStore';
import { useUi, type ViewTab } from '../../state/uiStore';
import { projectsRepo } from '../../state/projectsRepo';
import { useT } from '../../i18n';
import { navigate } from '../../app/router';
import { TopBar } from './TopBar';
import { LeftPanel } from './LeftPanel';
import { Inspector } from './Inspector';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';
import { ToolOptionsBar } from './ToolOptions';
import { PlanView } from '../../views/PlanView';
import { useEditorKeys, zoomToFit } from './keyboard';
import { Toasts } from './Toasts';
import { switchTool } from '../../tools/ToolManager';
import styles from './Editor.module.css';
import '../../app/registerAll';

const views = new Map<ViewTab, ComponentType>();
export function registerView(tab: ViewTab, c: ComponentType): void {
  views.set(tab, c);
}
let overlays: ComponentType[] = [];
/** Global overlays (dialogs, context menu, command palette). */
export function registerEditorOverlay(c: ComponentType): void {
  overlays = [...overlays, c];
}
type Loader = (id: string) => Promise<boolean>;
let loader: Loader = async (id) => {
  const p = await projectsRepo.get(id);
  if (!p) return false;
  useDoc.getState().load(p);
  return true;
};
export function setProjectLoader(l: Loader): void {
  loader = l;
}
let unloadHook: () => void = () => {};
export function setProjectUnloadHook(f: () => void): void {
  unloadHook = f;
}

export function EditorPage({ projectId }: { projectId: string }) {
  const t = useT();
  const doc = useDoc((s) => s.doc);
  const tab = useUi((s) => s.viewTab);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  useEditorKeys();

  useEffect(() => {
    let alive = true;
    setState('loading');
    loader(projectId).then((ok) => {
      if (!alive) return;
      if (ok) {
        const d = useDoc.getState().doc!;
        useUi.getState().set({ levelId: d.levels[0].id, selection: [], viewTab: 'plan', activeViewId: null });
        switchTool('select');
        setState('ok');
        requestAnimationFrame(() => zoomToFit());
      } else setState('missing');
    });
    return () => {
      alive = false;
      unloadHook();
    };
  }, [projectId]);

  if (state === 'loading') return <div className={styles.center}>{t('common.loading')}</div>;
  if (state === 'missing' || !doc)
    return (
      <div className={styles.center}>
        <p>{t('editor.notFound')}</p>
        <button className="btn" onClick={() => navigate({ name: 'home' })}>
          {t('notFound.back')}
        </button>
      </div>
    );

  const View = tab === 'plan' ? PlanView : views.get(tab);
  return (
    <div className={styles.editor}>
      <TopBar />
      <div className={styles.body}>
        <LeftPanel />
        <main className={styles.canvasArea}>
          {View ? <View /> : null}
          {tab === 'plan' && (
            <>
              <ToolOptionsBar />
              <Toolbar />
            </>
          )}
        </main>
        <Inspector />
      </div>
      <StatusBar />
      <Toasts />
      {overlays.map((C, i) => (
        <C key={i} />
      ))}
    </div>
  );
}
