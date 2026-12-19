import { useUi } from '../../state/uiStore';
import styles from './Editor.module.css';

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismissToast);
  return (
    <div className={styles.toasts} role="status" aria-live="polite">
      {toasts.map((t) => (
        <button key={t.id} className={`${styles.toast} ${t.kind === 'error' ? styles.toastError : t.kind === 'success' ? styles.toastOk : ''}`} onClick={() => dismiss(t.id)}>
          {t.text}
        </button>
      ))}
    </div>
  );
}
