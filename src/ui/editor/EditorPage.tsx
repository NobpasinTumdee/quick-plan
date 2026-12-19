import { useEffect, useState } from 'react';
import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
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
import { views, registry } from './editorRegistry';
import '../../app/registerAll';

export { registerView, registerEditorOverlay, setProjectLoader, setProjectUnloadHook } from './editorRegistry';

export function EditorPage({ projectId }: { projectId: string }) {
  const t = useT();
  const doc = useDoc((s) => s.doc);
  const tab = useUi((s) => s.viewTab);
  const leftTab = useUi((s) => s.leftTab);
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  useEditorKeys();

  useEffect(() => {
    let alive = true;
    setState('loading');
    registry.loader(projectId).then((ok) => {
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
      registry.unloadHook();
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
      <div className={styles.body} data-wide-left={leftTab === 'tables' || undefined}>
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
      {registry.overlays.map((C, i) => (
        <C key={i} />
      ))}
    </div>
  );
}
