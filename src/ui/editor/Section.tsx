import { useState, type ReactNode } from 'react';
import styles from './Editor.module.css';

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <button className={styles.sectionToggle} onClick={() => setOpen(!open)} aria-expanded={open}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> {title}
        </button>
        {right}
      </header>
      {open && <div className={styles.sectionBody}>{children}</div>}
    </section>
  );
}
