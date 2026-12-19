import { useT } from '../../i18n';
import { LangButton, ThemeButton } from '../ThemeButton';
import styles from './HomePage.module.css';

export function HomePage() {
  const t = useT();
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
          <button className="btn">{t('home.import')}</button>
          <button className="btn btn-primary">{t('home.new')}</button>
        </div>
        <div className={styles.banner} role="note">
          {t('home.storageNote')}
        </div>
        <div className={styles.empty}>
          <h2>{t('home.empty.title')}</h2>
          <p className="muted">{t('home.empty.body')}</p>
        </div>
      </main>
    </div>
  );
}
