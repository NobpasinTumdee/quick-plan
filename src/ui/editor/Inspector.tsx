import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { findEntity, type EntityKind } from '../../core/model/entities';
import { ctx } from '../../tools/ctx';
import { useT } from '../../i18n';
import { inspectorFor } from './inspectorRegistry';
import { LevelInspector } from './LevelInspector';
import styles from './Editor.module.css';
import './WallInspector';

export function Inspector() {
  const t = useT();
  const doc = useDoc((s) => s.doc);
  const sel = useUi((s) => s.selection);
  useUi((s) => s.levelId);
  if (!doc) return null;
  const lvl = ctx.level();
  const kinds = new Map<EntityKind, string[]>();
  for (const id of sel) {
    const e = findEntity(lvl, id);
    if (!e) continue;
    kinds.set(e.kind, [...(kinds.get(e.kind) ?? []), id]);
  }
  let body;
  if (!kinds.size) body = <LevelInspector />;
  else if (kinds.size === 1) {
    const [kind, ids] = [...kinds.entries()][0];
    const P = inspectorFor(kind);
    body = P ? <P ids={ids} /> : <p className="muted">{t('inspector.noProps')}</p>;
  } else {
    body = (
      <div className={styles.sectionBody}>
        <p>{t('inspector.mixed', { n: sel.length })}</p>
        {[...kinds.entries()].map(([k, ids]) => (
          <button key={k} className="btn btn-ghost" onClick={() => useUi.getState().select(ids)}>
            {t(`entity.${k}`)} × {ids.length}
          </button>
        ))}
      </div>
    );
  }
  return (
    <aside className={styles.inspector} aria-label={t('inspector.title')} data-inspector>
      <div className={styles.panelTitle}>{t('inspector.title')}</div>
      <div className={styles.inspectorBody}>{body}</div>
    </aside>
  );
}
