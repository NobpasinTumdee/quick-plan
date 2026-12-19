import { useDoc } from '../../state/docStore';
import { useUi } from '../../state/uiStore';
import { useAppSettings } from '../../state/appSettings';
import { useT } from '../../i18n';
import { formatLength } from '../../core/units/format';
import type { SnapSettings } from '../../core/model/types';
import styles from './Editor.module.css';
import type { ReactNode } from 'react';

const SNAP_KEYS: (keyof SnapSettings)[] = ['grid', 'endpoint', 'midpoint', 'face', 'perpendicular', 'angle'];

let statusExtras: (() => ReactNode)[] = [];
export function registerStatusExtra(f: () => ReactNode): void {
  statusExtras = [...statusExtras, f];
}

export function StatusBar() {
  const t = useT();
  const cursor = useUi((s) => s.cursor);
  const zoom = useUi((s) => s.camera.zoom);
  const doc = useDoc((s) => s.doc);
  const apply = useDoc((s) => s.apply);
  const pxPerMm = useAppSettings((s) => s.pxPerMm);
  if (!doc) return null;
  const unit = doc.settings.displayUnit;
  const scale = doc.settings.planScale;
  // physical mm on screen per model mm = zoom / pxPerMm → equivalent scale 1 : pxPerMm/zoom
  const eq = pxPerMm / zoom;
  const pct = ((zoom * scale) / pxPerMm) * 100;
  return (
    <footer className={styles.statusbar}>
      <span className={styles.coords}>
        X {cursor ? formatLength(cursor.x, unit) : '—'} Y {cursor ? formatLength(cursor.y, unit) : '—'} {unit}
      </span>
      <span className={styles.snaps}>
        {t('status.snap')}:
        {SNAP_KEYS.map((k) => (
          <button
            key={k}
            className={styles.snapBtn}
            aria-pressed={!!doc.settings.snap[k]}
            onClick={() => apply({ label: 'snap', run: (d) => void ((d.settings.snap[k] as boolean) = !d.settings.snap[k]) })}
          >
            {t(`snap.${k}`)}
          </button>
        ))}
      </span>
      <span title={t('status.scaleHint')}>
        ≈1:{eq >= 10 ? Math.round(eq) : eq.toFixed(1)} · {Math.round(pct)}%
      </span>
      {statusExtras.map((f, i) => (
        <span key={i}>{f()}</span>
      ))}
    </footer>
  );
}
