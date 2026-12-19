import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { LangButton, ThemeButton } from '../ThemeButton';
import { projectsRepo } from '../../state/projectsRepo';
import { createProject } from '../../core/model/factory';
import { navigate } from '../../app/router';
import styles from './HomePage.module.css';

export function HomePage() {
  const t = useT();
  const [list, setList] = useState<{ id: string; name: string; updatedAt: string }[]>([]);
  useEffect(() => {
    projectsRepo.list().then(setList);
  }, []);
  const create = async () => {
    const p = createProject(t('home.untitled'), t('level.defaultName', { n: 1 }));
    await projectsRepo.put(p);
    navigate({ name: 'editor', projectId: p.id });
  };
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.logo}>
          <span aria-hidden="true">▣</span> {t('app.name')}
        </div>
        <span className="muted">{t('app.tagline')}</span>
        <div className={styles.spacer} />
        <LangButton />
        <ThemeButton />
      </header>
      <main className={styles.main}>
        <div className={styles.titleRow}>
          <h1>{t('home.title')}</h1>
          <button className="btn btn-primary" onClick={create}>
            {t('home.new')}
          </button>
        </div>
        <div className={styles.banner} role="note">
          {t('home.storageNote')}
        </div>
        {list.length === 0 ? (
          <div className={styles.empty}>
            <h2>{t('home.empty.title')}</h2>
            <p className="muted">{t('home.empty.body')}</p>
          </div>
        ) : (
          <div className={styles.grid}>
            {list.map((p) => (
              <div key={p.id} className={styles.card}>
                <button className={styles.thumb} onClick={() => navigate({ name: 'editor', projectId: p.id })} aria-label={p.name}>
                  ▣
                </button>
                <div className={styles.cardBody}>
                  <span className={styles.cardName}>{p.name}</span>
                  <span className="muted">{t('home.updated', { date: new Date(p.updatedAt).toLocaleString() })}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
