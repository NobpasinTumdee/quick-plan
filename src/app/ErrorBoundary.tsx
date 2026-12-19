import { Component, type ReactNode } from 'react';
import { t } from '../i18n';
import { useDoc } from '../state/docStore';
import { downloadJson } from '../io/files';

/** If rendering crashes, offer an emergency JSON download of the in-memory document. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error) {
    console.error('[quickplan] crash', error);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    const doc = useDoc.getState().doc;
    return (
      <div style={{ padding: 40, maxWidth: 640 }}>
        <h1>{t('crash.title')}</h1>
        <p>{t('crash.body')}</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, opacity: 0.7 }}>{String(this.state.error.message)}</pre>
        <div style={{ display: 'flex', gap: 8 }}>
          {doc && (
            <button className="btn btn-primary" onClick={() => downloadJson(doc)}>
              {t('crash.download')}
            </button>
          )}
          <button className="btn" onClick={() => location.reload()}>
            {t('crash.reload')}
          </button>
        </div>
      </div>
    );
  }
}
