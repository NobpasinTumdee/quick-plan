import { useDoc } from '../../state/docStore';
import { useLocalName, useT } from '../../i18n';
import { registerObjectsSection } from './LeftPanel';
import styles from './Editor.module.css';

export function LayersPanel() {
  const t = useT();
  const ln = useLocalName();
  const layers = useDoc((s) => s.doc?.layers ?? []);
  const apply = useDoc((s) => s.apply);
  const toggle = (id: string, key: 'visible' | 'locked' | 'printable') =>
    apply({
      label: 'layer',
      run: (d) => {
        const l = d.layers.find((x) => x.id === id);
        if (l) l[key] = !l[key];
      },
    });
  return (
    <div className={styles.layers}>
      <div className={styles.treeHead}>{t('layers.title')}</div>
      <ul className={styles.tree}>
        {layers.map((l) => (
          <li key={l.id} className={styles.layerRow}>
            <button className={styles.layerBtn} aria-pressed={l.visible} title={t('layers.visible')} aria-label={`${l.code} ${t('layers.visible')}`} onClick={() => toggle(l.id, 'visible')}>
              {l.visible ? '◉' : '○'}
            </button>
            <button className={styles.layerBtn} aria-pressed={l.locked} title={t('layers.locked')} aria-label={`${l.code} ${t('layers.locked')}`} onClick={() => toggle(l.id, 'locked')}>
              {l.locked ? '🔒' : '🔓'}
            </button>
            <span className={styles.layerSwatch} style={{ background: l.color }} aria-hidden="true" />
            <span className={styles.layerName} style={{ opacity: l.visible ? 1 : 0.5 }}>
              <b>{l.code}</b> {ln(l.name)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
registerObjectsSection(LayersPanel);
