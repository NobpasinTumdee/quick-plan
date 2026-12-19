import { useAppSettings } from '../state/appSettings';
import { useT } from '../i18n';

const icons = { system: '◐', light: '☀', dark: '☾' } as const;

export function ThemeButton() {
  const t = useT();
  const theme = useAppSettings((s) => s.theme);
  const cycle = useAppSettings((s) => s.cycleTheme);
  const label = t('theme.toggle', { mode: t(`theme.${theme}`) });
  return (
    <button className="btn btn-ghost btn-icon" onClick={cycle} title={label} aria-label={label}>
      <span aria-hidden="true">{icons[theme]}</span>
    </button>
  );
}

export function LangButton() {
  const t = useT();
  const lang = useAppSettings((s) => s.lang);
  const set = useAppSettings((s) => s.set);
  return (
    <button
      className="btn btn-ghost btn-icon"
      onClick={() => set({ lang: lang === 'th' ? 'en' : 'th' })}
      title={t('common.language')}
      aria-label={t('common.language')}
    >
      {lang === 'th' ? 'EN' : 'ไทย'}
    </button>
  );
}
